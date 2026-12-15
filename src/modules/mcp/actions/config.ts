// MCP 配置：读写服务器清单（mcpServers 形状），单个增删。
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import * as service from '../service.js';

const empty = z.object({});

// ─── mcp.config（读取） ────────────────────────────────────────────────

export class McpConfigAction extends ActionBase<typeof empty> {
  @action({
    id: 'mcp.config',
    cli: ['mcp', 'config'],
    http: ['GET', '/api/mcp/config'],
    summary: '读取 MCP 服务器配置（mcpServers 形状）',
    input: empty,
    render: (d: any) =>
      Object.keys(d.mcpServers).length
        ? JSON.stringify(d, null, 2)
        : '（还没有配置 MCP 服务器。用 nx-rh mcp config set --file <json> 导入）',
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.getMcpConfig();
  }
}

// ─── mcp.config.set（整体写入） ────────────────────────────────────────

const setInput = z.object({
  file: z.string().optional().describe('从文件读入配置（JSON：{ "mcpServers": {...} }）'),
  mcpServers: z.record(z.string(), z.record(z.string(), z.unknown())).optional().describe('直接给 mcpServers 对象'),
});

export class McpConfigSetAction extends ActionBase<typeof setInput> {
  @action({
    id: 'mcp.config.set',
    cli: ['mcp', 'config', 'set'],
    http: ['POST', '/api/mcp/config'],
    summary: '整体写入 MCP 服务器配置（--file <json 文件>，或直接传 mcpServers 对象）',
    input: setInput,
    render: (d: any) => `已保存 ${Object.keys(d.mcpServers).length} 个 MCP 服务器`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    let servers: Record<string, unknown> | undefined = ctx.mcpServers as Record<string, unknown> | undefined;
    if (!servers && ctx.file) {
      const raw = await readFile(ctx.file, 'utf8');
      const parsed = JSON.parse(raw) as { mcpServers?: Record<string, unknown> };
      servers = (parsed.mcpServers || parsed) as Record<string, unknown>;
    }
    if (!servers) {
      throw new Error('缺少配置：用 --file <json>（{ "mcpServers": {...} }）');
    }
    return service.saveMcpConfig({ mcpServers: servers as any });
  }
}

// ─── mcp.server.add / remove ───────────────────────────────────────────

const addInput = z.object({
  name: z.string().min(1).describe('服务器名'),
  config: z.unknown().describe('服务器配置对象（command/args/env 或 type/url/headers；CLI 传 JSON）'),
});

export class McpServerAddAction extends ActionBase<typeof addInput> {
  @action({
    id: 'mcp.server.add',
    cli: ['mcp', 'server', 'add'],
    http: ['POST', '/api/mcp/server'],
    summary: '新增 / 覆盖一个 MCP 服务器（--config \'{"command":"npx",...}\'）',
    args: ['name'],
    input: addInput,
    render: (d: any) => `已保存 MCP 服务器（共 ${Object.keys(d.mcpServers).length} 个）`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.upsertServer(ctx.name, ctx.config as Record<string, unknown>);
  }
}

const removeInput = z.object({
  name: z.string().min(1).describe('服务器名'),
});

export class McpServerRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'mcp.server.remove',
    cli: ['mcp', 'server', 'remove'],
    http: ['DELETE', '/api/mcp/server/:name'],
    summary: '移除一个 MCP 服务器配置',
    args: ['name'],
    input: removeInput,
    render: (d: any) => `已移除（剩余 ${Object.keys(d.mcpServers).length} 个）`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.removeServer(ctx.name);
  }
}
