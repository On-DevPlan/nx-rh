// recents / recents add / recents remove —— 跨作用域的最近项目清单。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import { listRecents, touchRecent, removeRecent } from '../service.js';
import type { RecentEntry } from '../../../core/store.js';

const listInput = z.object({});

export class RecentsAction extends ActionBase<typeof listInput> {
  @action({
    id: 'system.recents',
    cli: ['recents'],
    http: ['GET', '/api/recents'],
    summary: '最近项目目录清单（跨作用域，最近在前）',
    input: listInput,
    render: (list: RecentEntry[]) =>
      list.length
        ? list.map((r) => `${r.path}  (${r.lastUsedAt.slice(0, 19).replace('T', ' ')})`).join('\n')
        : '（暂无最近项目，用 nx-rh recents add <目录> 添加，或在项目目录里启动 serve）',
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<RecentEntry[]> {
    return listRecents();
  }
}

const touchInput = z.object({
  path: z.string().optional().describe('目录（省略则用当前项目根）'),
});

export class RecentsTouchAction extends ActionBase<typeof touchInput> {
  @action({
    id: 'system.recents.touch',
    cli: ['recents', 'add'],
    http: ['POST', '/api/recents'],
    summary: '把一个目录登记为最近项目',
    args: ['path'],
    input: touchInput,
    render: (list: RecentEntry[]) => `已登记，共 ${list.length} 个最近项目`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<RecentEntry[]> {
    return touchRecent(ctx.path || projectRoot());
  }
}

const removeInput = z.object({
  path: z.string().min(1).describe('要移除的目录'),
});

export class RecentsRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'system.recents.remove',
    cli: ['recents', 'remove'],
    http: ['DELETE', '/api/recents'],
    summary: '从最近项目移除（不动磁盘）',
    args: ['path'],
    input: removeInput,
    render: (list: RecentEntry[]) => `已移除，剩余 ${list.length} 个`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<RecentEntry[]> {
    return removeRecent(ctx.path);
  }
}
