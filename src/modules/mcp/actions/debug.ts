// MCP 调试台：服务器清单、契约探查（tools/prompts/resources）、触发调用、请求流。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import * as service from '../service.js';

// ─── mcp.servers ───────────────────────────────────────────────────────

const empty = z.object({});

export class McpServersAction extends ActionBase<typeof empty> {
  @action({
    id: 'mcp.servers',
    cli: ['mcp', 'servers'],
    http: ['GET', '/api/mcp/servers'],
    summary: '已配置的 MCP 服务器 + 连接状态 + 传输目标',
    input: empty,
    render: (list: any[]) =>
      list.length
        ? list
            .map(
              (s) =>
                `${s.name.padEnd(20)} ${s.transport.padEnd(16)} ${s.connected ? '● 已连接' : '○ 未连接'}  ${s.target}`,
            )
            .join('\n')
        : '（还没有配置 MCP 服务器）',
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.listServers();
  }
}

// ─── mcp.inspect ───────────────────────────────────────────────────────

// 探查告警的 CLI 文案：区分「服务器没实现这个方法」与「这次调用失败」——
// 前者是服务器的契约缺口（rive 就声明了 prompts 却没实现 prompts/list），
// 后者才是需要排查的网络/超时问题。
function warnLines(warnings: Array<{ method: string; error: string; unsupported: boolean }> = []): string[] {
  return warnings.map((w) =>
    w.unsupported
      ? `! ${w.method}: 服务器声明了该能力但未实现（${w.error}）——这一类显示为空`
      : `! ${w.method}: ${w.error}`,
  );
}

const inspectInput = z.object({
  server: z.string().optional().describe('服务器名（省略且 all=true 时探查全部）'),
  all: z.boolean().optional().describe('探查全部已配置服务器'),
});

export class McpInspectAction extends ActionBase<typeof inspectInput> {
  @action({
    id: 'mcp.inspect',
    cli: ['mcp', 'inspect'],
    http: ['POST', '/api/mcp/inspect'],
    summary: '探查 MCP 服务器契约：serverInfo / capabilities / tools / prompts / resources（MCP 版 Swagger）',
    args: ['server'],
    input: inspectInput,
    render: (d: any) => {
      if (d.results) {
        const lines = [`探查 ${d.results.length} 个服务器${d.errors.length ? `（${d.errors.length} 个失败）` : ''}`];
        for (const r of d.results) {
          lines.push(
            `  ${r.server}: ${r.tools.length} tools / ${r.prompts.length} prompts / ${r.resources.length} resources` +
              (r.warnings?.length ? `  ! ${r.warnings.length} 类未查成` : ''),
          );
        }
        for (const e of d.errors) lines.push(`  ! ${e.server}: ${e.error}`);
        return lines.join('\n');
      }
      const info = d.serverInfo ? ` · ${d.serverInfo.name}@${d.serverInfo.version}` : '';
      const lines = [
        `${d.server}（${d.transport}）${info} · ${d.elapsedMs}ms`,
        `tools: ${d.tools.map((t: any) => t.name).join(', ') || '（无）'}`,
        `prompts: ${d.prompts.map((p: any) => p.name).join(', ') || '（无）'}`,
        `resources: ${d.resources.map((r: any) => r.uri || r.name).join(', ') || '（无）'}`,
        d.resourceTemplates.length ? `resourceTemplates: ${d.resourceTemplates.map((t: any) => t.uriTemplate).join(', ')}` : '',
        ...warnLines(d.warnings),
      ].filter(Boolean);
      return lines.join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (ctx.all) return service.inspectAll();
    if (!ctx.server) throw new Error('缺少服务器名：mcp inspect <server>（或 --all）');
    return service.inspect(ctx.server);
  }
}

// ─── mcp.call ──────────────────────────────────────────────────────────

const callInput = z.object({
  server: z.string().min(1).describe('服务器名'),
  tool: z.string().min(1).describe('工具名'),
  args: z.unknown().optional().describe('工具入参（JSON 对象）'),
});

export class McpCallAction extends ActionBase<typeof callInput> {
  @action({
    id: 'mcp.call',
    cli: ['mcp', 'call'],
    http: ['POST', '/api/mcp/call'],
    summary: '触发一个 MCP 工具（--args \'{"k":"v"}\'），返回原始结果',
    args: ['server', 'tool'],
    input: callInput,
    render: (d: any) => JSON.stringify(d, null, 2),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.callTool(ctx.server, ctx.tool, (ctx.args as Record<string, unknown>) || {});
  }
}

// ─── mcp.prompt ────────────────────────────────────────────────────────

const promptInput = z.object({
  server: z.string().min(1).describe('服务器名'),
  prompt: z.string().min(1).describe('提示词名'),
  args: z.unknown().optional().describe('提示词参数（JSON 对象，值必须是字符串）'),
});

export class McpPromptAction extends ActionBase<typeof promptInput> {
  @action({
    id: 'mcp.prompt',
    cli: ['mcp', 'prompt'],
    http: ['POST', '/api/mcp/prompt'],
    summary: '渲染一个 MCP 提示词（--args \'{"k":"v"}\'），返回 messages',
    args: ['server', 'prompt'],
    input: promptInput,
    render: (d: any) => JSON.stringify(d, null, 2),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const raw = (ctx.args as Record<string, unknown>) || {};
    const args: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) args[k] = String(v);
    return service.getPrompt(ctx.server, ctx.prompt, args);
  }
}

// ─── mcp.read ──────────────────────────────────────────────────────────

const readInput = z.object({
  server: z.string().min(1).describe('服务器名'),
  uri: z.string().min(1).describe('资源 URI'),
});

export class McpReadAction extends ActionBase<typeof readInput> {
  @action({
    id: 'mcp.read',
    cli: ['mcp', 'read'],
    http: ['POST', '/api/mcp/read'],
    summary: '读取一个 MCP 资源（uri），返回 contents',
    args: ['server', 'uri'],
    input: readInput,
    render: (d: any) => JSON.stringify(d, null, 2),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.readResource(ctx.server, ctx.uri);
  }
}

// ─── mcp.flow ──────────────────────────────────────────────────────────

// 列表只给元信息（不含 params / result 正文）：面板每次 SSE 通知都会重拉，
// 正文按需走 mcp.flow.get。
const flowInput = z.object({
  limit: z.number().optional().describe('最多返回多少条（默认 100）'),
  clear: z.boolean().optional().describe('清空流记录'),
});

export class McpFlowAction extends ActionBase<typeof flowInput> {
  @action({
    id: 'mcp.flow',
    cli: ['mcp', 'flow'],
    http: ['GET', '/api/mcp/flow'],
    summary: 'MCP 请求流：每次探查 / 调用的方法、参数、耗时、结果摘要（harness 视角）',
    input: flowInput,
    render: (list: any[]) =>
      list.length
        ? list
            .map(
              (f) =>
                `${f.at.slice(11, 19)} ${String(f.id).padStart(3)} ${f.server}/${f.method} ${f.ok ? '✓' : '✗'} ${f.durationMs}ms${
                  f.error ? '  ' + f.error : ''
                }`,
            )
            .join('\n')
        : '（还没有请求记录）',
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (ctx.clear) {
      service.clearFlows();
      return [];
    }
    return service.listFlows(ctx.limit ?? 100);
  }
}

// ─── mcp.flow.get ──────────────────────────────────────────────────────

// 单条流的完整往返：面板点开一行时取参数与返回；CLI 等价 `mcp flow get <id>`。
// 列表刻意不带正文（面板每次 SSE 通知都会重拉，40 条 × 64KB 会把刷新拖成几 MB），
// 正文只在用户点开那一条时取。
const flowGetInput = z.object({
  id: z.number().describe('流编号（mcp flow 输出里的第二列）'),
});

export class McpFlowGetAction extends ActionBase<typeof flowGetInput> {
  @action({
    id: 'mcp.flow.get',
    cli: ['mcp', 'flow', 'get'],
    http: ['GET', '/api/mcp/flow/:id'],
    summary: '取一条请求流的完整往返：参数 + 返回（或错误）',
    args: ['id'],
    input: flowGetInput,
    render: (f: any) =>
      [
        `${f.at.slice(11, 19)} #${f.id} ${f.server}/${f.method} ${f.ok ? '✓' : '✗'} ${f.durationMs}ms`,
        '',
        '参数:',
        JSON.stringify(f.params, null, 2),
        '',
        f.ok ? '返回:' : '错误:',
        f.ok ? JSON.stringify(f.result, null, 2) : String(f.error || ''),
      ].join('\n'),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.getFlow(ctx.id);
  }
}

// ─── mcp.disconnect ────────────────────────────────────────────────────

const disconnectInput = z.object({
  server: z.string().optional().describe('服务器名（省略则全部断开）'),
});

export class McpDisconnectAction extends ActionBase<typeof disconnectInput> {
  @action({
    id: 'mcp.disconnect',
    cli: ['mcp', 'disconnect'],
    http: ['POST', '/api/mcp/disconnect'],
    summary: '断开 MCP 连接（省略服务器名则全部断开）',
    input: disconnectInput,
    render: (d: any) => (d.all ? '已断开全部 MCP 连接' : `${d.name}: ${d.disconnected ? '已断开' : '本来就没连接'}`),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (!ctx.server) {
      await service.disconnectAll();
      return { all: true };
    }
    return service.disconnect(ctx.server);
  }
}
