// MCP 调试模块的 service：把「MCP 服务器」当成可探查的契约面——
//
//   · 配置：沿用各家客户端通用的 mcpServers 形状（stdio: command/args/env；
//     远程: type=streamable-http / sse + url + headers），存在本机 store 里；
//   · 连接：按服务器懒连接并缓存，配置变了自动重连；进程退出统一断开；
//   · 探查：tools / prompts / resources / resourceTemplates + serverInfo/capabilities，
//     这就是 MCP 版的「Swagger 文档」；
//   · 触发：callTool / getPrompt / readResource，让面板能像 harness 一样真的跑一次；
//   · 流：每一次请求往返都记一条 flow（方法、参数、耗时、结果摘要），面板据此看「工作台流信息」。
//
// 设计边界：本模块不实现 MCP 协议，只做客户端调试台；协议细节全交给官方 SDK。
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { store } from '../../core/store.js';
import { badInput, notFound } from '../../core/errors/index.js';
import { registerCleanup } from '../../core/lifecycle.js';

export type McpTransportKind = 'stdio' | 'streamable-http' | 'sse';

export interface McpServerDef {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
  type?: string;
  url?: string;
  headers?: Record<string, string>;
}

export type McpServers = Record<string, McpServerDef>;

export interface McpFlowEntry {
  id: number;
  at: string;
  server: string;
  transport: McpTransportKind;
  method: string;
  params: unknown;
  ok: boolean;
  durationMs: number;
  error?: string;
  resultSummary?: unknown;
  /**
   * 成功往返的**原始返回**：面板点开一条流要能看到「到底返回了什么」，
   * 光有 resultSummary（「3 项」）回答不了这个问题。
   *
   * 体积上限见 RESULT_CAP_BYTES：MCP 返回可能是整页文件内容，200 条流全量
   * 驻留内存 + 每次 GET 全量序列化会拖垮面板。超限时换成截断说明对象。
   */
  result?: unknown;
}

interface Live {
  client: Client;
  transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;
  kind: McpTransportKind;
  hash: string;
}

const FLOW_LIMIT = 200;
const INSPECT_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 120_000;
/**
 * 单条流的原始返回上限（按 JSON 序列化后的字节数估）。
 *
 * 64KB 足够装下常规工具返回（几屏文本 / 一页 JSON）；超过它的基本是
 * 「读文件」「拉全量列表」这类，留在内存里对排查没有额外价值——
 * 换成一个可读的截断说明，用户至少知道「返回很大，去 CLI --json 看」。
 */
const RESULT_CAP_BYTES = 64 * 1024;

const live = new Map<string, Live>();
const flows: McpFlowEntry[] = [];
let flowSeq = 0;

// ─── 配置 ──────────────────────────────────────────────────────────────

export async function getMcpConfig(): Promise<{ mcpServers: McpServers }> {
  const s = await store.load();
  const cfg = (s.mcpConfig as { mcpServers?: McpServers } | undefined) || {};
  return { mcpServers: cfg.mcpServers || {} };
}

export async function saveMcpConfig(next: { mcpServers: McpServers }): Promise<{ mcpServers: McpServers }> {
  const clean = validateServers(next?.mcpServers);
  await store.mutate((s) => {
    s.mcpConfig = { mcpServers: clean };
  }, undefined, 'mcp');
  // 配置变了：旧连接全部作废（下次自动按新配置重连）
  await disconnectAll();
  return { mcpServers: clean };
}

export async function upsertServer(name: string, def: McpServerDef): Promise<{ mcpServers: McpServers }> {
  const cfg = await getMcpConfig();
  cfg.mcpServers[name] = def;
  return saveMcpConfig(cfg);
}

export async function removeServer(name: string): Promise<{ mcpServers: McpServers }> {
  const cfg = await getMcpConfig();
  if (!cfg.mcpServers[name]) throw notFound(`MCP 服务器不存在: ${name}`);
  delete cfg.mcpServers[name];
  return saveMcpConfig(cfg);
}

function validateServers(input: unknown): McpServers {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw badInput('mcpServers 必须是对象：{ "<名字>": { command/args } 或 { type/url } }');
  }
  const out: McpServers = {};
  for (const [name, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!name.trim()) throw badInput('MCP 服务器名不能为空');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw badInput(`MCP 服务器 ${name} 的配置必须是对象`);
    }
    const def = raw as McpServerDef;
    const kind = transportOf(def);
    if (kind === 'stdio' && !def.command) {
      throw badInput(`MCP 服务器 ${name}：stdio 传输缺少 command`);
    }
    if (kind !== 'stdio' && !def.url) {
      throw badInput(`MCP 服务器 ${name}：${kind} 传输缺少 url`);
    }
    out[name] = def;
  }
  return out;
}

// ─── 连接 ──────────────────────────────────────────────────────────────

function transportOf(def: McpServerDef): McpTransportKind {
  const t = String(def.type || '').toLowerCase();
  if (t === 'streamable-http' || t === 'http' || t === 'streamablehttp') return 'streamable-http';
  if (t === 'sse') return 'sse';
  if (t === 'stdio') return 'stdio';
  return def.url ? 'streamable-http' : 'stdio';
}

function configHash(def: McpServerDef): string {
  return createHash('sha1').update(JSON.stringify(def)).digest('hex');
}

async function requireServer(name: string): Promise<McpServerDef> {
  const cfg = await getMcpConfig();
  const def = cfg.mcpServers[name];
  if (!def) {
    const names = Object.keys(cfg.mcpServers);
    throw notFound(
      `MCP 服务器不存在: ${name}${names.length ? `（已配置: ${names.join(', ')}）` : '（还没有配置任何服务器）'}`,
    );
  }
  return def;
}

/** 连接（或复用缓存连接）。配置变化时先断开旧连接。 */
export async function connect(name: string): Promise<Live> {
  const def = await requireServer(name);
  const hash = configHash(def);
  const cached = live.get(name);
  if (cached && cached.hash === hash) return cached;
  if (cached) await disconnect(name);

  const kind = transportOf(def);
  let transport: Live['transport'];
  if (kind === 'stdio') {
    transport = new StdioClientTransport({
      command: def.command!,
      args: def.args ?? [],
      env: def.env ? { ...(process.env as Record<string, string>), ...def.env } : undefined,
      cwd: def.cwd,
      stderr: 'pipe',
    });
  } else {
    const url = new URL(def.url!);
    const opts = def.headers ? { requestInit: { headers: def.headers } } : undefined;
    transport =
      kind === 'sse' ? new SSEClientTransport(url, opts) : new StreamableHTTPClientTransport(url, opts);
  }

  const client = new Client({ name: 'nx-rh-mcp-debug', version: '0.19.0' }, { capabilities: {} });
  await client.connect(transport);
  const entry: Live = { client, transport, kind, hash };
  live.set(name, entry);
  return entry;
}

export async function disconnect(name: string): Promise<{ name: string; disconnected: boolean }> {
  const entry = live.get(name);
  if (!entry) return { name, disconnected: false };
  live.delete(name);
  try {
    await entry.client.close();
  } catch {
    /* 已断开 / 子进程已退出 */
  }
  try {
    await entry.transport.close();
  } catch {
    /* 同上 */
  }
  return { name, disconnected: true };
}

export async function disconnectAll(): Promise<void> {
  for (const name of [...live.keys()]) await disconnect(name);
}

// CLI 一条命令结束后主动断开（否则 stdio 子进程会挂住事件循环，进程退不出去）。
registerCleanup(() => disconnectAll());

// 进程退出时别留下孤儿子进程（stdio 传输会 spawn）。
process.once('exit', () => {
  for (const entry of live.values()) {
    try {
      void entry.transport.close();
    } catch {
      /* 尽力而为 */
    }
  }
});

// ─── 查询（MCP 版 Swagger） ────────────────────────────────────────────

export interface McpServerSummary {
  name: string;
  transport: McpTransportKind;
  connected: boolean;
  target: string;
  config: McpServerDef;
}

export async function listServers(): Promise<McpServerSummary[]> {
  const cfg = await getMcpConfig();
  return Object.entries(cfg.mcpServers).map(([name, def]) => {
    const transport = transportOf(def);
    return {
      name,
      transport,
      connected: live.has(name),
      target: transport === 'stdio' ? [def.command, ...(def.args ?? [])].join(' ') : def.url || '',
      config: def,
    };
  });
}

/** 统一包裹一次 MCP 往返：记 flow（成功/失败/耗时），失败抛给上层。 */
async function trace<T>(
  server: string,
  kind: McpTransportKind,
  method: string,
  params: unknown,
  fn: (c: Client) => Promise<T>,
  timeoutMs = INSPECT_TIMEOUT_MS,
): Promise<T> {
  const started = Date.now();
  const entry: McpFlowEntry = {
    id: ++flowSeq,
    at: new Date().toISOString(),
    server,
    transport: kind,
    method,
    params,
    ok: false,
    durationMs: 0,
  };
  try {
    const { client } = await connect(server);
    const result = await withTimeout(fn(client), timeoutMs, `${method} 超时（>${timeoutMs / 1000}s）`);
    entry.ok = true;
    entry.durationMs = Date.now() - started;
    entry.resultSummary = summarize(result, method);
    entry.result = capResult(result);
    return result;
  } catch (err) {
    entry.durationMs = Date.now() - started;
    entry.error = String((err as Error)?.message || err);
    throw err;
  } finally {
    flows.push(entry);
    if (flows.length > FLOW_LIMIT) flows.splice(0, flows.length - FLOW_LIMIT);
    const { publish } = await import('../../core/events.js');
    publish('mcp');
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * 一次往返的「一句话摘要」（面板列表行用它）。
 *
 * 只认已知的结果形状，把它们折成「N 项」；认不出来就回一句 `{ kind }`，
 * **绝不回原始结果**——列表行显示整份 JSON 等于没有摘要。
 *
 * `items` 是分页包装的形状（paged 的返回值）；按 method 换成更有意义的名字，
 * 否则列表里全是「items: 42 项」，看不出那是工具还是提示词。
 * `contents` 是 resources/read：里面就是文件正文，整份显示会把表格撑爆。
 */
function summarize(result: unknown, method = ''): unknown {
  const r = result as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return { value: String(result) };
  const out: Record<string, unknown> = {};
  for (const key of ['tools', 'prompts', 'resources', 'resourceTemplates', 'content', 'contents', 'messages']) {
    if (Array.isArray(r[key])) out[key] = `${(r[key] as unknown[]).length} 项`;
  }
  if (Array.isArray(r.items)) out[pagedLabel(method)] = `${(r.items as unknown[]).length} 项`;
  if (r.isError !== undefined) out.isError = r.isError;
  if (r.serverInfo) out.serverInfo = r.serverInfo;
  if (r.nextCursor) out.nextCursor = r.nextCursor;
  return Object.keys(out).length ? out : { kind: Array.isArray(result) ? 'array' : 'object' };
}

/** 分页包装的 items 该叫什么：tools/list → tools，resources/templates/list → templates。 */
function pagedLabel(method: string): string {
  if (method.startsWith('tools/')) return 'tools';
  if (method.startsWith('prompts/')) return 'prompts';
  if (method === 'resources/templates/list') return 'templates';
  if (method.startsWith('resources/')) return 'resources';
  return 'items';
}

/**
 * 留一份可展示的原始返回，超过 RESULT_CAP_BYTES 就换成截断说明。
 *
 * 为什么不在返回时截断文本：截断后的 JSON 不再是合法 JSON，面板上「复制走」
 * 会得到坏数据。宁可明确告诉用户「太大，没留」，也不给一份看起来完整的残片。
 */
function capResult(result: unknown): unknown {
  let text: string;
  try {
    text = JSON.stringify(result) ?? '';
  } catch {
    // 循环引用等不可序列化的返回：留着也渲染不出来
    return { __omitted: '返回不可序列化（含循环引用？）' };
  }
  if (text.length <= RESULT_CAP_BYTES) return result;
  return {
    __omitted: `返回过大（约 ${Math.round(text.length / 1024)}KB，上限 ${RESULT_CAP_BYTES / 1024}KB），未保留`,
    __hint: '需要完整返回时用 CLI：nx-rh mcp call <server> <tool> --args ... --json',
  };
}

/** 探查中的「这一类没查成」：契约页要能显示残缺，而不是整页报错。 */
export interface InspectWarning {
  method: string;
  error: string;
  /** true = 服务器声明了该能力却回 -32601（协议上的「未实现」），不是网络故障 */
  unsupported: boolean;
}

export interface InspectResult {
  server: string;
  transport: McpTransportKind;
  serverInfo: unknown;
  capabilities: unknown;
  instructions?: string;
  tools: unknown[];
  prompts: unknown[];
  resources: unknown[];
  resourceTemplates: unknown[];
  /** 某一类探查失败的原因（其余类别照常返回） */
  warnings: InspectWarning[];
  elapsedMs: number;
}

const MAX_PAGES = 50;

function messageOf(err: unknown): string {
  return String((err as Error)?.message || err);
}

// MCP 的「方法未实现」是 -32601（JSON-RPC MethodNotFound）。
// 关键区别：这是**服务器自己说的**，不是连不上——必须降级成空列表 + 提示，
// 不能让它把整次探查（已经拿到的 tools）一起炸掉。
function isMethodNotFound(err: unknown): boolean {
  return (err as { code?: number })?.code === -32601;
}

/**
 * 翻页取全量：MCP 的 list 系列用 nextCursor 分页，SDK 不会自动翻。
 * 只取第一页会让「42 个工具」这类服务器看起来缺斤少两；翻页失败同样只记 warning。
 */
async function paged<T>(
  server: string,
  kind: McpTransportKind,
  method: string,
  warnings: InspectWarning[],
  fetchPage: (c: Client, cursor?: string) => Promise<{ items: T[]; nextCursor?: string }>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    try {
      const r = await trace(server, kind, method, cursor ? { cursor } : {}, (c) => fetchPage(c, cursor));
      out.push(...r.items);
      cursor = r.nextCursor;
      if (!cursor) return out;
    } catch (err) {
      warnings.push({ method, error: messageOf(err), unsupported: isMethodNotFound(err) });
      return out;
    }
  }
  warnings.push({ method, error: `分页超过 ${MAX_PAGES} 页，已截断`, unsupported: false });
  return out;
}

/**
 * 探查一台服务器：能力声明 + 全部 tools/prompts/resources（这就是「服务端契约页」）。
 *
 * 每一类独立成败：服务器声明了某能力却回 -32601（真实案例：rive 声明 prompts 但
 * prompts/list 未实现）时，其余类别照常展示，失败原因进 warnings。
 * 只有「连不上」才整体失败——那是用户需要先修的问题。
 */
export async function inspect(server: string): Promise<InspectResult> {
  const def = await requireServer(server);
  const kind = transportOf(def);
  const started = Date.now();
  const { client } = await connect(server);

  const capabilities = (client.getServerCapabilities() ?? {}) as Record<string, unknown>;
  const serverInfo = client.getServerVersion() ?? null;
  const instructions = client.getInstructions?.();
  const warnings: InspectWarning[] = [];
  // 只查服务器声明过的类别：没声明就调属于明知故问，还平白多一条失败流。
  const declared = (k: string) => Boolean(capabilities[k]);

  const tools = declared('tools')
    ? await paged(server, kind, 'tools/list', warnings, async (c, cursor) => {
        const r = await c.listTools(cursor ? { cursor } : undefined);
        return { items: r.tools as unknown[], nextCursor: r.nextCursor };
      })
    : [];
  const prompts = declared('prompts')
    ? await paged(server, kind, 'prompts/list', warnings, async (c, cursor) => {
        const r = await c.listPrompts(cursor ? { cursor } : undefined);
        return { items: r.prompts as unknown[], nextCursor: r.nextCursor };
      })
    : [];
  const resources = declared('resources')
    ? await paged(server, kind, 'resources/list', warnings, async (c, cursor) => {
        const r = await c.listResources(cursor ? { cursor } : undefined);
        return { items: r.resources as unknown[], nextCursor: r.nextCursor };
      })
    : [];
  const resourceTemplates = declared('resources')
    ? await paged(server, kind, 'resources/templates/list', warnings, async (c, cursor) => {
        const r = await c.listResourceTemplates(cursor ? { cursor } : undefined);
        return { items: r.resourceTemplates as unknown[], nextCursor: r.nextCursor };
      })
    : [];

  return {
    server,
    transport: kind,
    serverInfo,
    capabilities,
    instructions,
    tools,
    prompts,
    resources,
    resourceTemplates,
    warnings,
    elapsedMs: Date.now() - started,
  };
}

export async function inspectAll(): Promise<{ results: InspectResult[]; errors: Array<{ server: string; error: string }> }> {
  const cfg = await getMcpConfig();
  const results: InspectResult[] = [];
  const errors: Array<{ server: string; error: string }> = [];
  for (const name of Object.keys(cfg.mcpServers)) {
    try {
      results.push(await inspect(name));
    } catch (err) {
      errors.push({ server: name, error: String((err as Error)?.message || err) });
    }
  }
  return { results, errors };
}

// ─── 触发（像 harness 一样真的跑一次） ─────────────────────────────────

export async function callTool(server: string, tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const def = await requireServer(server);
  return trace(server, transportOf(def), 'tools/call', { name: tool, arguments: args }, (c) =>
    c.callTool({ name: tool, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS }),
  CALL_TIMEOUT_MS);
}

export async function getPrompt(server: string, prompt: string, args: Record<string, string> = {}): Promise<unknown> {
  const def = await requireServer(server);
  return trace(server, transportOf(def), 'prompts/get', { name: prompt, arguments: args }, (c) =>
    c.getPrompt({ name: prompt, arguments: args }),
  );
}

export async function readResource(server: string, uri: string): Promise<unknown> {
  const def = await requireServer(server);
  return trace(server, transportOf(def), 'resources/read', { uri }, (c) => c.readResource({ uri }));
}

// ─── 流（工作台的「请求/响应」流水） ───────────────────────────────────

/**
 * 列表视图的流条目：**不含 params / result 正文**。
 *
 * 为什么不直接给完整条目：面板每次 SSE 通知都会重拉列表（一次探查连发 4-5 条），
 * 40 条 × 64KB 的返回正文会让「刷新一个表格」变成一次几 MB 的传输。
 * 正文按需取（getFlow(id)），列表只带「能点开」所需的元信息。
 */
export interface McpFlowSummary {
  id: number;
  at: string;
  server: string;
  transport: McpTransportKind;
  method: string;
  ok: boolean;
  durationMs: number;
  error?: string;
  resultSummary?: unknown;
  /** 正文是否被截断（点开时也要告诉用户「这里不是全量」） */
  truncated?: boolean;
}

export function listFlows(limit = 100): McpFlowSummary[] {
  return flows.slice(-limit).reverse().map(toSummary);
}

/** 单条流的完整往返（面板点开一行时取）：参数 + 返回 / 错误。 */
export function getFlow(id: number): McpFlowEntry {
  const hit = flows.find((f) => f.id === id);
  if (!hit) throw notFound(`请求流记录不存在: ${id}（可能已被清空或超出 ${FLOW_LIMIT} 条上限）`);
  return hit;
}

function toSummary(f: McpFlowEntry): McpFlowSummary {
  const { params: _params, result, ...rest } = f;
  return {
    ...rest,
    truncated: Boolean(result && typeof result === 'object' && '__omitted' in (result as object)),
  };
}

export function clearFlows(): { cleared: number } {
  const n = flows.length;
  flows.length = 0;
  return { cleared: n };
}
