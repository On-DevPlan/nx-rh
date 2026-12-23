// 环境变量模块的 action 表：查看 / 写入 / 删除 / PATH 条目 / 快照。
//
// 本模块刻意**不声明 `resource`**：环境变量是 upsert 语义（同 setx），
// 调用方不该先查存在性再决定敲 `add` 还是 `update`。
// 安全网（自动快照 + --dry-run）在 service 层，所以它是每条写路径的必经之路。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { badInput } from '../../../core/errors/index.js';
import * as service from '../service.js';
import {
  renderStatus,
  renderList,
  renderGet,
  renderPathList,
  renderWrite,
  renderSnapshotList,
} from '../renders.js';

// CLI 侧的 kind 用短词（--kind expand 比 --kind ExpandString 好敲），注册表侧用真名。
const KIND_IN: Record<string, string> = { string: 'String', expand: 'ExpandString' };

function kindIn(kind?: string): string | undefined {
  if (!kind) return undefined;
  const k = KIND_IN[String(kind).toLowerCase()];
  if (!k) throw badInput(`--kind 只能是 ${Object.keys(KIND_IN).join(' | ')}，收到: ${kind}`);
  return k;
}

const SCOPE = z.enum(['user', 'system']).optional();
const DRY = z.boolean().optional().describe('只显示将要发生的改动，不落盘');
const NOTIFY = z.boolean().optional().describe('跳过 WM_SETTINGCHANGE 广播（约省 3 秒）');

const notifyOf = (ctx: { notify?: boolean }): boolean => !ctx.notify;

// ─── env.status ────────────────────────────────────────────────────────

const empty = z.object({});

export class EnvStatusAction extends ActionBase<typeof empty> {
  @action({
    id: 'env.status',
    cli: ['env', 'status'],
    http: ['GET', '/api/env/status'],
    summary: '能力探测：平台 / 驱动 / 是否提权 / 系统级可否写',
    input: empty,
    render: renderStatus,
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.status();
  }
}

// ─── env.list ──────────────────────────────────────────────────────────

const listInput = z.object({
  // 不能带 default：带了 applySpec 总会塞值，合并视图永远出不来
  scope: z.enum(['user', 'system']).optional().describe('user|system（省略则合并两个 scope）'),
});

export class EnvListAction extends ActionBase<typeof listInput> {
  @action({
    id: 'env.list',
    cli: ['env', 'list'],
    http: ['GET', '/api/env'],
    summary: '列出变量（不带 --scope 时合并两scope并标注遮蔽）',
    input: listInput,
    render: renderList,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.list({ scope: ctx.scope });
  }
}

// ─── env.get ───────────────────────────────────────────────────────────

const getInput = z.object({
  name: z.string().min(1).describe('变量名'),
});

export class EnvGetAction extends ActionBase<typeof getInput> {
  @action({
    id: 'env.get',
    cli: ['env', 'get'],
    http: ['GET', '/api/env/:name'],
    summary: '查看单个变量（两个 scope 的值 + 遮蔽判断）',
    args: ['name'],
    input: getInput,
    render: renderGet,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.get(ctx.name);
  }
}

// ─── env.set ───────────────────────────────────────────────────────────

const setInput = z.object({
  name: z.string().min(1).describe('变量名'),
  // 位置参数与 --value 共用同名：flag 胜出，是「值以 -- 开头」的逃生口
  value: z.string().optional().describe('值（值以 -- 开头时用 --value=）'),
  scope: z.enum(['user', 'system']).optional().describe('user|system（缺省 user）'),
  kind: z.enum(['string', 'expand']).optional().describe('string|expand'),
  'dry-run': DRY,
  'no-notify': NOTIFY,
});

export class EnvSetAction extends ActionBase<typeof setInput> {
  @action({
    id: 'env.set',
    cli: ['env', 'set'],
    http: ['PUT', '/api/env/:name'],
    summary: '写入变量（upsert；已存在的变量保留其原始大小写与类型）',
    args: ['name', 'value'],
    input: setInput,
    render: renderWrite,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (ctx.value === undefined || ctx.value === '') {
      throw badInput('缺少值：nx-rh env set <name> <value>（或 --value=<value>）');
    }
    return service.setVariable({
      name: ctx.name,
      value: ctx.value,
      scope: ctx.scope ?? 'user',
      kind: kindIn(ctx.kind),
      dryRun: ctx['dry-run'] === true,
      notify: notifyOf({ notify: ctx['no-notify'] }),
    });
  }
}

// ─── env.remove ────────────────────────────────────────────────────────

const removeInput = z.object({
  name: z.string().min(1).describe('变量名'),
  scope: SCOPE.describe('user|system（缺省 user）'),
  'dry-run': DRY,
  'no-notify': NOTIFY,
});

export class EnvRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'env.remove',
    cli: ['env', 'remove'],
    http: ['DELETE', '/api/env/:name'],
    summary: '删除变量（不存在时幂等跳过，不算错误）',
    args: ['name'],
    input: removeInput,
    render: renderWrite,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.removeVariable({
      name: ctx.name,
      scope: ctx.scope ?? 'user',
      dryRun: ctx['dry-run'] === true,
      notify: notifyOf({ notify: ctx['no-notify'] }),
    });
  }
}

// ─── env.path.list ─────────────────────────────────────────────────────

const pathListInput = z.object({
  scope: z.enum(['user', 'system']).optional().describe('user|system（省略则两 scope 都列）'),
});

export class EnvPathListAction extends ActionBase<typeof pathListInput> {
  @action({
    id: 'env.path.list',
    cli: ['env', 'path', 'list'],
    http: ['GET', '/api/env/path'],
    summary: '按条目列出 PATH（不手拼字符串）',
    input: pathListInput,
    render: renderPathList,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.pathList({ scope: ctx.scope });
  }
}

// ─── env.path.add ──────────────────────────────────────────────────────

const pathAddInput = z.object({
  dir: z.string().min(1).describe('要加进 PATH 的目录'),
  scope: SCOPE.describe('user|system（缺省 user）'),
  first: z.boolean().optional().describe('前置而不是追加（会遮蔽系统同名工具，慎用）'),
  'dry-run': DRY,
  'no-notify': NOTIFY,
});

export class EnvPathAddAction extends ActionBase<typeof pathAddInput> {
  @action({
    id: 'env.path.add',
    cli: ['env', 'path', 'add'],
    http: ['POST', '/api/env/path'],
    summary: '把一个目录加进 PATH（默认追加在末尾，--first 前置）',
    args: ['dir'],
    input: pathAddInput,
    render: renderWrite,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.pathAdd({
      dir: ctx.dir,
      scope: ctx.scope ?? 'user',
      position: ctx.first ? 'first' : 'last',
      dryRun: ctx['dry-run'] === true,
      notify: notifyOf({ notify: ctx['no-notify'] }),
    });
  }
}

// ─── env.path.remove ───────────────────────────────────────────────────

const pathRemoveInput = z.object({
  dir: z.string().min(1).describe('要从 PATH 移除的目录'),
  scope: SCOPE.describe('user|system（缺省 user）'),
  'dry-run': DRY,
  'no-notify': NOTIFY,
});

export class EnvPathRemoveAction extends ActionBase<typeof pathRemoveInput> {
  @action({
    id: 'env.path.remove',
    cli: ['env', 'path', 'remove'],
    http: ['DELETE', '/api/env/path'],
    summary: '从 PATH 移除一个目录（不存在时幂等跳过；不会让 PATH 变空）',
    args: ['dir'],
    input: pathRemoveInput,
    render: renderWrite,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.pathRemove({
      dir: ctx.dir,
      scope: ctx.scope ?? 'user',
      dryRun: ctx['dry-run'] === true,
      notify: notifyOf({ notify: ctx['no-notify'] }),
    });
  }
}

// ─── env.snapshot.list ─────────────────────────────────────────────────

export class EnvSnapshotListAction extends ActionBase<typeof empty> {
  @action({
    id: 'env.snapshot.list',
    cli: ['env', 'snapshot', 'list'],
    http: ['GET', '/api/env/snapshots'],
    summary: '列出快照（每次写操作前自动生成）',
    input: empty,
    render: renderSnapshotList,
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.listSnapshots();
  }
}

// ─── env.snapshot.save ─────────────────────────────────────────────────

const snapshotSaveInput = z.object({
  label: z.string().optional().describe('快照标签'),
});

export class EnvSnapshotSaveAction extends ActionBase<typeof snapshotSaveInput> {
  @action({
    id: 'env.snapshot.save',
    cli: ['env', 'snapshot', 'save'],
    http: ['POST', '/api/env/snapshots'],
    summary: '手动存一份快照（比如准备在别处改注册表之前）',
    args: ['label'],
    input: snapshotSaveInput,
    render: (s: any) =>
      `已保存快照: ${s.id}\n  user ${s.user.values.length} 条 / system ${s.system.values.length} 条`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.saveSnapshot(ctx.label);
  }
}

// ─── env.snapshot.restore ──────────────────────────────────────────────

const snapshotRestoreInput = z.object({
  id: z.string().min(1).describe('快照 id'),
  'dry-run': DRY,
  'no-notify': NOTIFY,
});

export class EnvSnapshotRestoreAction extends ActionBase<typeof snapshotRestoreInput> {
  @action({
    id: 'env.snapshot.restore',
    cli: ['env', 'snapshot', 'restore'],
    http: ['POST', '/api/env/snapshots/:id/restore'],
    summary: '恢复快照（恢复前会自动再存一份，所以恢复本身可被恢复）',
    args: ['id'],
    input: snapshotRestoreInput,
    render: (d: any) => {
      const head = d.dryRun
        ? `[dry-run] 恢复快照 ${d.id} —— 以下改动**未**落盘`
        : `恢复快照 ${d.id} 完成（恢复前快照: ${d.snapshot}）`;
      const lines = [head];
      if (d.skippedScopes?.length) {
        lines.push(
          '',
          `⚠ 未恢复的 scope: ${d.skippedScopes.join(', ')} —— 系统级恢复需要以管理员身份运行 nx-rh（nx-rh serve --admin），用户级已恢复。`,
        );
      }
      lines.push('', d.diff);
      return lines.join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.restoreSnapshot({
      id: ctx.id,
      dryRun: ctx['dry-run'] === true,
      notify: notifyOf({ notify: ctx['no-notify'] }),
    });
  }
}
