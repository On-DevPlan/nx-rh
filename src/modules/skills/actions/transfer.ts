// 迁移 / 撤销 / 提交 / 物化：订阅源 ↔ 平台目录的两条方向。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import { badInput } from '../../../core/errors/index.js';
import * as service from '../service.js';
import { renderMigrate, renderUnmigrate, renderSubmit } from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// `--to`：user（用户级 ~/）· global（= user，口头语）· project（项目级，缺省）· all（两者）
const TO = z.enum(['user', 'global', 'project', 'all']).optional();

const SELECT = {
  all: z.boolean().optional().describe('全部（除了 --exclude 的）'),
  'all-sources': z.boolean().optional().describe('铺开全部订阅源（远程订阅仓库通常不是主源）'),
  include: z.array(z.string()).optional().describe('名称模式（含）'),
  exclude: z.array(z.string()).optional().describe('名称模式（排除）'),
  match: z.string().optional().describe('描述关键词'),
  'dry-run': z.boolean().optional().describe('只预演，不落盘'),
};

type SelectionCtx = {
  name?: string | string[];
  all?: boolean;
  'all-sources'?: boolean;
  include?: string[];
};

const SELECT_USAGE =
  '<name...> | --all | --all-sources | --include <模式>（可叠加 --exclude <模式> / --match <描述关键词>）';

function hasSelection(ctx: SelectionCtx): boolean {
  const names = Array.isArray(ctx.name) ? ctx.name : ctx.name ? [ctx.name] : [];
  return (
    names.length > 0 ||
    ctx.all === true ||
    ctx['all-sources'] === true ||
    (Array.isArray(ctx.include) ? ctx.include.length > 0 : !!ctx.include)
  );
}

// ─── skill.migrate ─────────────────────────────────────────────────────

const migrateInput = z.object({
  name: z.array(z.string()).optional().describe('skill 名（可多个）'),
  to: TO,
  platform: z.string().optional().describe('目标平台'),
  mode: z.enum(['symlink', 'copy']).optional().describe('落地形态'),
  project: z.string().optional().describe('项目根'),
  source: z.string().optional().describe('同名冲突时采用哪个订阅源的那一份'),
  ...SELECT,
});

export class SkillMigrateAction extends ActionBase<typeof migrateInput> {
  @action({
    id: 'skill.migrate',
    cli: [['skill', 'hub', 'migrate'], ['skill', 'migrate'], ['skill', 'adapt']],
    http: ['POST', '/api/skills/migrate'],
    summary: '订阅源 → 平台目录（<name...> | --all | --include；--exclude/--match 精筛；--dry-run 预演）',
    args: ['name'],
    restArg: 'name',
    input: migrateInput,
    render: renderMigrate,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (!hasSelection(ctx)) throw badInput(`用法: nx-rh skill hub migrate ${SELECT_USAGE}`);
    return service.migrateSkill({
      ...ctx,
      allSources: ctx['all-sources'] === true,
      dryRun: ctx['dry-run'] === true,
      project: projectOf(ctx),
    });
  }
}

// ─── skill.unmigrate ───────────────────────────────────────────────────

const unmigrateInput = z.object({
  name: z.array(z.string()).optional().describe('skill 名（可多个）'),
  to: TO,
  platform: z.string().optional().describe('目标平台'),
  project: z.string().optional().describe('项目根'),
  force: z.boolean().optional().describe('实体副本也删（可能含本地改动）'),
  ...SELECT,
});

export class SkillUnmigrateAction extends ActionBase<typeof unmigrateInput> {
  @action({
    id: 'skill.unmigrate',
    cli: [['skill', 'hub', 'unmigrate'], ['skill', 'unmigrate']],
    http: ['POST', '/api/skills/unmigrate'],
    summary: '撤销迁移（<name...> | --all | --include；--exclude/--match 精筛；--dry-run 预演）',
    args: ['name'],
    restArg: 'name',
    input: unmigrateInput,
    render: renderUnmigrate,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (!hasSelection(ctx)) throw badInput(`用法: nx-rh skill hub unmigrate ${SELECT_USAGE}`);
    return service.unmigrateSkill({ ...ctx, dryRun: ctx['dry-run'] === true, project: projectOf(ctx) });
  }
}

// ─── skill.submit ──────────────────────────────────────────────────────

const submitInput = z.object({
  name: z.array(z.string()).optional().describe('skill 名（可多个）'),
  // 缺省 all：不在订阅源的 skill 常常落在**用户级**平台目录里
  to: z.enum(['user', 'global', 'project', 'all']).optional().describe('从哪些作用域取（缺省 all）'),
  platform: z.string().optional().describe('目标平台'),
  project: z.string().optional().describe('项目根'),
  force: z.boolean().optional().describe('订阅源已存在同名时覆盖'),
  keepTarget: z.boolean().optional().describe('提交后保留目标侧副本'),
  into: z.string().optional().describe('收进哪个订阅源（须已订阅；缺省当前主源）'),
  ...SELECT,
});

export class SkillSubmitAction extends ActionBase<typeof submitInput> {
  @action({
    id: 'skill.submit',
    cli: [['skill', 'hub', 'submit'], ['skill', 'submit']],
    http: ['POST', '/api/skills/submit'],
    summary: '平台副本 → 订阅源（<name...> | --all 取「不在订阅源」那批；提交后删除目标实文件）',
    args: ['name'],
    restArg: 'name',
    input: submitInput,
    render: renderSubmit,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    if (!hasSelection(ctx)) throw badInput(`用法: nx-rh skill hub submit ${SELECT_USAGE}`);
    return service.submitSkill({
      ...ctx,
      to: ctx.to ?? 'all',
      dryRun: ctx['dry-run'] === true,
      project: projectOf(ctx),
    });
  }
}

// ─── skill.materialize ─────────────────────────────────────────────────

const materializeInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  to: TO,
  platform: z.string().optional().describe('目标平台'),
  project: z.string().optional().describe('项目根'),
});

export class SkillMaterializeAction extends ActionBase<typeof materializeInput> {
  @action({
    id: 'skill.materialize',
    cli: [['skill', 'hub', 'materialize'], ['skill', 'materialize']],
    http: ['POST', '/api/skills/materialize'],
    summary: '把目标侧的链接转换为实体副本',
    args: ['name'],
    input: materializeInput,
    render: (d: any) =>
      d.converted
        ? `已转换为实体: ${d.results.map((r: any) => `${r.scope}·${r.platform}`).join(', ')}`
        : '（目标侧本就没有链接）',
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.materializeSkill({ ...ctx, project: projectOf(ctx) });
  }
}
