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
