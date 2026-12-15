// routes —— 命令 ↔ HTTP 路由对照表（纯 CLI 的自省命令）。
//
// 面板已通过 bootstrap 拿到同一份命令表，无需再开路由。
// --http 反向查找：手里有一个端点，想知道该敲哪条命令。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { compileRoute } from '../../../runtime/spec.js';
import { badInput, notFound } from '../../../core/errors/index.js';
import type { CommandEntry } from '../../../runtime/help.js';

const input = z.object({
  module: z.string().optional().describe('模块名过滤'),
  http: z.string().optional().describe('反向查找：METHOD /api/path'),
});

// 把 `POST /api/x` 或 `/api/x` 解析成 { method|null, path }
function parseHttpQuery(input: string): { method: string | null; path: string } {
  const s = String(input || '').trim();
  const m = /^([A-Za-z]+)\s+(.*)$/.exec(s);
  const method = m ? m[1]!.toUpperCase() : null;
  const path = (m ? m[2]! : s).split('?')[0]!;
  if (!path.startsWith('/')) {
    throw badInput(`HTTP 查询需形如 "/api/repos" 或 "POST /api/repos"，收到: ${input}`);
  }
  return { method, path };
}

export class RoutesAction extends ActionBase<typeof input> {
  @action({
    id: 'system.routes',
    cli: ['routes'],
    http: null,
    summary: '命令 ↔ 路由对照表（--module 过滤；--http 反查命令）',
    input,
    render: (list: Array<CommandEntry | CommandEntry[]>) => {
      const rows = list.flat() as CommandEntry[];
      if (!rows.length) return '（无匹配）';
      const w = Math.max(...rows.map((c) => c.command.length));
      return rows
        .map((c) => `${c.command.padEnd(w + 2)}${c.http ? `${c.http.method} ${c.http.path}` : '（仅 CLI，无 HTTP 路由）'}`)
        .join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<CommandEntry[] | CommandEntry> {
    const { cliApp } = await import('../../../runtime/cli.js');
    const table = cliApp.entries;

    if (ctx.http) {
      const { method, path } = parseHttpQuery(ctx.http);
      const hit = table.filter((c) => {
        if (!c.http) return false;
        if (method && c.http.method !== method) return false;
        return compileRoute({ http: [c.http.method, c.http.path] as const }).regex.test(path);
      });
      if (!hit.length) throw notFound(`没有路由匹配: ${ctx.http}（用 nx-rh routes 查看全部对照）`);
      return hit;
    }

    if (!ctx.module) return table;

    const known = [...new Set(table.map((c) => c.module))];
    if (!known.includes(ctx.module)) {
      throw badInput(`未知模块: ${ctx.module}（可用: ${known.join(', ')}）`);
    }
    return table.filter((c) => c.module === ctx.module);
  }
}
