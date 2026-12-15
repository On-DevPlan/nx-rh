// skill hub（订阅源）相关 action：适配器、订阅源的增删查、健康检查、快照刷新。
//
// 一条 action 一个类：声明（@action 元数据）、契约（zod schema）与实现同文件。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import { badInput } from '../../../core/errors/index.js';
import * as service from '../service.js';
import { sourceLabel, sourceLabels, renderAdapters, renderSources, renderRefresh } from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// ─── skill.adapters ────────────────────────────────────────────────────

const adaptersInput = z.object({
  project: z.string().optional().describe('项目根（解析项目级目录用）'),
});

export class SkillAdaptersAction extends ActionBase<typeof adaptersInput> {
  @action({
    id: 'skill.adapters',
    cli: [['skill', 'hub', 'adapters'], ['skill', 'adapters']],
    http: ['GET', '/api/skills/adapters'],
    summary: '平台适配器清单（每平台的项目级 / 用户级绝对安装位置）',
    input: adaptersInput,
    render: renderAdapters,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.adaptersInfo({ project: projectOf(ctx) });
  }
}

// ─── skill.sources ─────────────────────────────────────────────────────

const empty = z.object({});

export class SkillSourcesAction extends ActionBase<typeof empty> {
  @action({
    id: 'skill.sources',
    cli: [['skill', 'hub', 'sources'], ['skill', 'sources']],
    http: ['GET', '/api/skills/sources'],
    summary: '订阅源清单（* 为当前主源）',
    input: empty,
    render: renderSources,
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.listSources();
  }
}

// ─── skill.hub.add ─────────────────────────────────────────────────────

const addInput = z.object({
  path: z.string().min(1).describe('要订阅的本地 skill 目录'),
});

export class SkillHubAddAction extends ActionBase<typeof addInput> {
  @action({
    id: 'skill.hub.add',
    cli: ['skill', 'hub', 'subscribe'],
    http: ['POST', '/api/skills/sources'],
    summary: '订阅一个 skill 目录（本地路径）；外部 skill 用 skill hub remote import 导入远程订阅',
    args: ['path'],
    input: addInput,
    render: (d: { path: string }) => `已订阅: ${d.path}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (service.peekRemote(ctx.path)) {
      throw badInput('这是远程规格：用 nx-rh skill hub remote import ' + ctx.path + '（导入远程订阅仓库）');
    }
    const d = await service.addSource(ctx.path);
    return { path: ctx.path, ...d };
  }
}

// ─── skill.hub.remove ──────────────────────────────────────────────────

const removeInput = z.object({
  path: z.string().min(1).describe('要取消订阅的目录'),
});

export class SkillHubRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'skill.hub.remove',
    cli: ['skill', 'hub', 'unsubscribe'],
    http: ['DELETE', '/api/skills/sources'],
    summary: '取消订阅（不动磁盘）',
    args: ['path'],
    input: removeInput,
    render: (d: { sources: unknown[] }) => `已取消订阅，剩余 ${d.sources.length} 个`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.removeSource(ctx.path);
  }
}

// ─── skill.hub（查看 / 设置主源） ──────────────────────────────────────

const hubInput = z.object({
  path: z.string().optional().describe('设为当前主订阅源（省略则查看）'),
});

export class SkillHubAction extends ActionBase<typeof hubInput> {
  @action({
    id: 'skill.hub',
    cli: [['skill', 'hub', 'main'], ['skill', 'hub']],
    http: null,
    summary: '查看 / 设置当前主订阅源',
    args: ['path'],
    input: hubInput,
    render: (d: unknown, ctx) =>
      ctx?.path ? `当前主源: ${(d as { current?: string }).current || ctx.path}` : String(d),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (ctx.path) return service.setSource(ctx.path);
    const info = await service.hubInfo();
    return info.path || '（未订阅）';
  }
}

// ─── skill.hub.check ───────────────────────────────────────────────────

export class SkillHubCheckAction extends ActionBase<typeof empty> {
  @action({
    id: 'skill.hub.check',
    cli: ['skill', 'hub', 'check'],
    http: ['GET', '/api/skills/hub-check'],
    summary: '订阅源健康检查：目录缺失 / 空源 / 嵌套订阅 / 重复根 / 跨源同名冲突',
    input: empty,
    render: (d: any) => {
      if (d.ok) return `订阅源健康：${d.summary.sources} 个来源，无冲突、无重复`;
      const lines = [`订阅源有问题（${d.summary.sources} 个来源）:`];
      for (const p of d.hubProblems) lines.push(`  ! ${p.reason}  —— ${p.path}`);
      for (const c of d.conflicts.filter((x: any) => !x.same)) {
        lines.push(`  ! 跨源冲突: ${c.name}`);
        const all = c.entries.map((e: any) => e.source);
        for (const e of c.entries) {
          lines.push(`      ${sourceLabel(e.source, all)}  ${e.md5.slice(0, 8)}  ${e.dir}`);
        }
      }
      for (const c of d.conflicts.filter((x: any) => x.same)) {
        lines.push(`  · 重复订阅（内容一致）: ${c.name} —— ${sourceLabels(c.entries)}`);
      }
      lines.push('', '处理：取消订阅多余来源（skill hub remove）；真冲突保留一份实文件后再迁移。');
      return lines.join('\n');
    },
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.sourceAudit();
  }
}

// ─── skill.hub.refresh ─────────────────────────────────────────────────

const refreshInput = z.object({
  source: z.string().optional().describe('只刷新这个订阅源路径（省略则全部）'),
  'dry-run': z.boolean().optional().describe('只报告，不写快照'),
});

export class SkillHubRefreshAction extends ActionBase<typeof refreshInput> {
  @action({
    id: 'skill.hub.refresh',
    cli: [['skill', 'hub', 'refresh'], ['skill', 'refresh']],
    http: ['POST', '/api/skills/refresh'],
    summary: '扫描订阅源并与上次快照对比，报告 +新增/-移除/~变更（[source]=路径，缺省全部；首次只建基准）',
    args: ['source'],
    input: refreshInput,
    render: renderRefresh,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.refreshSources(ctx.source, { dryRun: ctx['dry-run'] === true });
  }
}
