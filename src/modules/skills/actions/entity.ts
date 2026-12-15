// 写侧 action：skill 实体的增改删、彻底清理、跨源唯一化。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import * as service from '../service.js';
import { SCOPE_MARK, renderPurge, renderDedupe, renderDedupeAll } from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// ─── skill.add ─────────────────────────────────────────────────────────

const addInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  description: z.string().optional().describe('一句话描述（写进 frontmatter）'),
  content: z.string().optional().describe('SKILL.md 正文（省略则生成模板）'),
});

export class SkillAddAction extends ActionBase<typeof addInput> {
  @action({
    id: 'skill.add',
    cli: [['skill', 'hub', 'add'], ['skill', 'add']],
    http: ['POST', '/api/skills'],
    summary: '在订阅源新建一个 skill（已存在同名则报冲突）',
    args: ['name'],
    input: addInput,
    render: (d: { path: string }) => `已创建: ${d.path}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.addSkill(ctx);
  }
}

// ─── skill.update ──────────────────────────────────────────────────────

const updateInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  content: z.string().describe('SKILL.md 全文（须含 name/description frontmatter）'),
});

export class SkillUpdateAction extends ActionBase<typeof updateInput> {
  @action({
    id: 'skill.update',
    cli: [['skill', 'hub', 'update'], ['skill', 'update']],
    http: ['PATCH', '/api/skills/:name'],
    summary: '改写订阅源 skill 的 SKILL.md 全文（须含 name/description frontmatter）',
    args: ['name'],
    input: updateInput,
    render: (d: { dir: string }) => `已保存: ${d.dir}\\SKILL.md`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.updateSkill({ name: ctx.name, content: ctx.content });
  }
}

// ─── skill.remove ──────────────────────────────────────────────────────

const removeInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  force: z.boolean().optional().describe('目标侧还有引用时也继续（会产生悬空）'),
  project: z.string().optional().describe('项目根'),
});

export class SkillRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'skill.remove',
    cli: [['skill', 'hub', 'remove'], ['skill', 'remove']],
    http: ['DELETE', '/api/skills/:name'],
    summary: '从订阅源删除 skill（目标侧还有引用时返回 blocked，--force 继续）',
    args: ['name'],
    input: removeInput,
    render: (d: any) => {
      if (d.status === 'blocked') {
        return `已阻止: ${d.reason}\n${d.refs
          .map((x: any) => `  ${(SCOPE_MARK as any)[x.scope]}·${x.platform} ${x.path}`)
          .join('\n')}\n确认 dangling 再加 --force`;
      }
      return `已删除: ${d.removed}${
        d.dangling.length ? `（${d.dangling.length} 个目标现为悬空，可用迁移重建）` : ''
      }`;
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.removeSkill({ name: ctx.name, force: ctx.force, project: projectOf(ctx) });
  }
}

// ─── skill.purge ───────────────────────────────────────────────────────

const purgeInput = z.object({
  name: z.union([z.string(), z.array(z.string())]).describe('skill 名（可多个）'),
  force: z.boolean().optional().describe('安装位置里有实体副本时必须加（可能含本地改动）'),
  project: z.string().optional().describe('项目根'),
  'dry-run': z.boolean().optional().describe('只列出将删除的路径，不落盘'),
});

export class SkillPurgeAction extends ActionBase<typeof purgeInput> {
  @action({
    id: 'skill.purge',
    cli: [['skill', 'hub', 'purge'], ['skill', 'purge']],
    http: ['POST', '/api/skills/purge'],
    summary: '彻底删除 skill：所有平台安装位置 + 订阅源里的实文件（<name...> 可批量；--dry-run 先看清单）',
    args: ['name'],
    restArg: 'name',
    input: purgeInput,
    render: renderPurge,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const common = { force: ctx.force, project: projectOf(ctx), dryRun: ctx['dry-run'] === true };
    // CLI 的 rest 位置参数恒为数组；HTTP 详情页传单个字符串（历史形状，保持不变）。
    if (Array.isArray(ctx.name)) {
      if (ctx.name.length === 1) return service.purgeSkill({ name: ctx.name[0], ...common });
      if (!ctx.name.length) throw new Error('用法: nx-rh skill hub purge <name...> —— 至少给一个 skill 名');
      return service.purgeSkills({ names: ctx.name, ...common });
    }
    return service.purgeSkill({ name: ctx.name, ...common });
  }
}

// ─── skill.hub.dedupe ──────────────────────────────────────────────────

const dedupeInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  source: z.string().describe('以哪个订阅源里的实文件为准（订阅源路径）'),
  as: z.enum(['link', 'delete']).optional().describe('其余副本的处理：link（转链接）| delete（删除）'),
  force: z.boolean().optional().describe('非准份也是实文件（可能含本地改动），丢弃不可逆，须显式确认'),
  'dry-run': z.boolean().optional().describe('只演算，不落盘'),
});

export class SkillDedupeAction extends ActionBase<typeof dedupeInput> {
  @action({
    id: 'skill.hub.dedupe',
    cli: ['skill', 'hub', 'dedupe'],
    http: ['POST', '/api/skills/dedupe'],
    summary: '跨源重复/冲突唯一化：--source 指定以哪份实文件为准，其余 --as link（转链接）| delete（删除）',
    args: ['name'],
    input: dedupeInput,
    render: renderDedupe,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.dedupeSkill({
      name: ctx.name,
      source: ctx.source,
      as: ctx.as ?? 'link',
      force: ctx.force,
      dryRun: ctx['dry-run'] === true,
    });
  }
}

// ─── skill.hub.dedupe-all ──────────────────────────────────────────────

const dedupeAllInput = z.object({
  names: z.array(z.string()).optional().describe('只处理这些 skill（缺省=全部重复/冲突组）'),
  as: z.enum(['link', 'delete']).optional().describe('其余副本的处理：link | delete'),
  force: z.boolean().optional().describe('非准份也是实文件时须显式确认'),
  'dry-run': z.boolean().optional().describe('只演算，不落盘'),
});

export class SkillDedupeAllAction extends ActionBase<typeof dedupeAllInput> {
  @action({
    id: 'skill.hub.dedupe-all',
    cli: ['skill', 'hub', 'dedupe-all'],
    http: ['POST', '/api/skills/dedupe-all'],
    summary: '批量唯一化：重复/冲突组都以主源实文件为准，其余 --as link（转链接）| delete（删除）',
    input: dedupeAllInput,
    render: renderDedupeAll,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.dedupeAll({
      names: ctx.names,
      as: ctx.as ?? 'link',
      force: ctx.force,
      dryRun: ctx['dry-run'] === true,
    });
  }
}
