// MCP 调试模块：配置 → 探查契约 → 触发工具/提示词/资源 → 请求流。
// 用 tests/fixtures/mcp-fixture.mjs 起一个真实 stdio MCP 服务器，跑完整链路。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'tests', 'fixtures', 'mcp-fixture.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'nx-rh-mcp-'));
process.env.NX_RH_STORE = join(tmp, 'store.json');

const service = await import(pathToFileURL(join(ROOT, 'src', 'modules', 'mcp', 'service.ts')).href);

test.after(async () => {
  await service.disconnectAll();
  rmSync(tmp, { recursive: true, force: true });
});

test('配置校验：stdio 缺 command / 远程缺 url 都要报参数错误', async () => {
  await assert.rejects(() => service.saveMcpConfig({ mcpServers: { bad: {} } }), /command/);
  await assert.rejects(
    () => service.saveMcpConfig({ mcpServers: { bad: { type: 'sse' } } }),
    /url/,
  );
});

test('保存配置 + 服务器清单', async () => {
  await service.saveMcpConfig({
    mcpServers: {
      fixture: { command: process.execPath, args: [FIXTURE] },
    },
  });
  const list = await service.listServers();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'fixture');
  assert.equal(list[0].transport, 'stdio');
  assert.equal(list[0].connected, false);
});

test('探查：serverInfo / capabilities / tools / prompts / resources 全拿到', async () => {
  const d = await service.inspect('fixture');
  assert.equal(d.serverInfo.name, 'fixture-mcp');
  assert.ok(d.capabilities.tools, '应声明 tools 能力');
  assert.deepEqual(d.tools.map((t) => t.name), ['echo']);
  assert.deepEqual(d.prompts.map((p) => p.name), ['greet']);
  assert.deepEqual(d.resources.map((r) => r.uri), ['fixture://readme']);
  assert.ok(d.tools[0].inputSchema.properties.text, '工具入参 schema 应透出');
});

test('触发工具：真实往返并回显结果', async () => {
  const r = await service.callTool('fixture', 'echo', { text: 'hi' });
  assert.equal(r.content[0].text, 'echo:hi');
  assert.equal(r.isError, undefined);
});

test('渲染提示词', async () => {
  const r = await service.getPrompt('fixture', 'greet', { who: 'nx-rh' });
  assert.equal(r.messages[0].content.text, 'hello nx-rh');
});

test('读取资源', async () => {
  const r = await service.readResource('fixture', 'fixture://readme');
  assert.equal(r.contents[0].text, 'fixture resource body');
});

test('请求流记录每一次往返（方法 / 参数 / 耗时 / 结果摘要）', () => {
  const flows = service.listFlows(50);
  assert.ok(flows.length >= 4, `应至少 4 条流，实际 ${flows.length}`);
  const methods = flows.map((f) => f.method);
  for (const m of ['tools/list', 'prompts/list', 'tools/call', 'prompts/get', 'resources/read']) {
    assert.ok(methods.includes(m), `流里应有 ${m}`);
  }
  assert.ok(flows.every((f) => f.ok === true));
  assert.ok(flows.every((f) => typeof f.durationMs === 'number'));
  // 列表刻意不带正文：面板每次 SSE 通知都会重拉，正文按需走 getFlow
  assert.ok(flows.every((f) => !('params' in f) && !('result' in f)), '列表条目不应携带 params / result');
  // 摘要必须是「N 项」这种小对象，不能回落到整份原始结果——列表行显示整份 JSON 等于没有摘要
  for (const f of flows) {
    const text = JSON.stringify(f.resultSummary);
    assert.ok(text.length < 200, `${f.method} 的摘要过长（${text.length} 字符），可能回落成了原始结果`);
  }
});

test('流详情：getFlow 给出完整往返（参数 + 原始返回）', async () => {
  const list = service.listFlows(50);
  const call = list.find((f) => f.method === 'tools/call' && f.ok);
  assert.ok(call, '先跑过 tools/call 才有可点的流');

  const d = service.getFlow(call.id);
  assert.deepEqual(d.params, { name: 'echo', arguments: { text: 'hi' } }, '参数要能看到当时传了什么');
  assert.equal(d.result.content[0].text, 'echo:hi', '返回要是原始结果，而不是「1 项」这种摘要');
  assert.equal(d.resultSummary.content, '1 项', '摘要仍然保留（列表行用它）');

  // 不存在的编号是参数错误（面板可能拿着已被清空的 id 来取）
  assert.throws(() => service.getFlow(999999), /不存在/);
});

test('流详情：超大返回不整份留在内存里，换成可读的截断说明', async () => {
  // 单独一台服务器：blob 工具只在 FIXTURE_BLOB=1 时注册，
  // 免得「工具只有 echo」这类断言被多出来的工具连坐。
  // 同时保留 fixture：saveMcpConfig 是整体覆盖，漏掉它后面的「断开连接」会扑空。
  await service.saveMcpConfig({
    mcpServers: {
      fixture: { command: process.execPath, args: [FIXTURE] },
      big: {
        command: process.execPath,
        args: [FIXTURE],
        env: { ...process.env, FIXTURE_BLOB: '1' },
      },
    },
  });

  const r = await service.callTool('big', 'blob', { kb: 100 });
  assert.equal(r.content[0].text.length, 100 * 1024, '夹具应真的返回 100KB');

  const flow = service.listFlows(5).find((f) => f.method === 'tools/call' && f.server === 'big');
  assert.ok(flow, '应记下这次调用');
  assert.equal(flow.truncated, true, '列表要标记「正文被截断」');
  const d = service.getFlow(flow.id);
  assert.match(d.result.__omitted, /返回过大/);
  assert.match(d.result.__hint, /mcp call/);
  assert.equal(d.result.content, undefined, '截断后不能留下看起来完整的残片');

  await service.disconnect('big');
  // saveMcpConfig 会断开全部连接：把 fixture 重新连上，后面的「断开连接」才有得断。
  await service.inspect('fixture');
});

test('错误分类：未配置的服务器报 NOT_FOUND', async () => {
  await assert.rejects(() => service.inspect('nope'), /不存在/);
});

test('断开连接', async () => {
  const r = await service.disconnect('fixture');
  assert.equal(r.disconnected, true);
  const list = await service.listServers();
  assert.equal(list[0].connected, false);
});

// ─── 真实世界的「不规矩」服务器 ───────────────────────────────────────
//
// rive（streamable-http）就是这样：capabilities 里声明了 prompts，
// 但 prompts/list 回 -32601 Not implemented。旧实现让这个错误直接冒泡，
// 结果整次探查失败——已经拿到的 42 个工具全被丢掉，面板只剩一行红字。
// 契约页必须「能显示多少显示多少」，缺口单独列出来。

test('声明了 prompts 但 prompts/list 未实现：其余类别照常返回，缺口进 warnings', async () => {
  await service.saveMcpConfig({
    mcpServers: {
      broken: {
        command: process.execPath,
        args: [FIXTURE],
        env: { ...process.env, FIXTURE_PROMPTS_BROKEN: '1' },
      },
    },
  });

  const d = await service.inspect('broken');
  assert.deepEqual(d.tools.map((t) => t.name), ['echo'], '工具不该被 prompts 的失败连坐');
  assert.deepEqual(d.prompts, []);
  assert.equal(d.warnings.length, 1);
  assert.equal(d.warnings[0].method, 'prompts/list');
  assert.equal(d.warnings[0].unsupported, true, '-32601 要标记成「未实现」而不是普通故障');

  // 流里也要留下这条失败记录（排查时按方法名能找到）
  const flow = service.listFlows(50).find((f) => f.method === 'prompts/list' && f.ok === false);
  assert.ok(flow, '失败的往返同样要记流');

  await service.disconnect('broken');
});

test('分页：tools/list 带 nextCursor 时翻完所有页', async () => {
  await service.saveMcpConfig({
    mcpServers: {
      paged: {
        command: process.execPath,
        args: [FIXTURE],
        env: { ...process.env, FIXTURE_PAGINATE: '1' },
      },
    },
  });

  const d = await service.inspect('paged');
  assert.deepEqual(d.tools.map((t) => t.name), ['echo', 'echo2'], '只取第一页会漏掉 echo2');
  assert.equal(d.warnings.length, 0);

  // 每次翻页各记一条流：两条 tools/list（第一页无 cursor、第二页带 cursor）。
  // 参数正文在流详情里（列表只带元信息），所以这里按 id 逐条取。
  const pages = service.listFlows(50).filter((f) => f.method === 'tools/list' && f.ok);
  assert.ok(pages.length >= 2, `应至少两条翻页记录，实际 ${pages.length}`);
  assert.ok(
    pages.some((f) => service.getFlow(f.id).params?.cursor === '1'),
    '第二条要带 cursor，否则翻页没真的发生',
  );

  await service.disconnect('paged');
});
