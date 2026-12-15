// 设置与项目目录：启用平台、项目目录候选、cwd 作用域实体盘点、三方合并原语。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput, type ActionRunMeta } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import * as service from '../service.js';
import { merge3 } from '../../../core/diff.js';
import { renderProjectList } from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// ─── setting.platforms ─────────────────────────────────────────────────

const platformsInput = z.object({
  platforms: z.array(z.string()).optional().describe('启用平台（首个为默认平台；省略则查看）'),
});

export class SkillPlatformsAction extends ActionBase<typeof platformsInput> {
  @action({
    id: 'setting.platforms',
    cli: [['skill', 'hub', 'platform'], ['skill', 'platform']],
    http: null,
    summary: '查看 / 设置启用的平台（首个为默认平台）',
    args: ['platforms'],
    restArg: 'platforms',
    input: platformsInput,
    render: (d: { platforms: string[]; defaultPlatform: string }) =>
      `平台: ${d.platforms.join(', ')}\n默认: ${d.defaultPlatform}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const settings = await import('../../settings/service.js');
    const platforms = ctx.platforms ?? [];
    if (platforms.length) {
      return settings.updateSettings({ platforms, defaultPlatform: platforms[0] });
    }
    const s = await settings.getSettings();
    return { platforms: s.platforms, defaultPlatform: s.defaultPlatform };
  }
}

// ─── skill.project.list ────────────────────────────────────────────────

const empty = z.object({});

export class SkillProjectListAction extends ActionBase<typeof empty> {
  @action({
    id: 'skill.project.list',
    cli: [['skill', 'hub', 'project', 'list'], ['skill', 'project', 'list'], ['skill', 'project']],
    http: null,
    summary: '项目目录候选清单',
    input: empty,
    render: (l: string[]) => (l.length ? l.join('\n') : '（暂无项目目录候选，用 skill hub project add <path> 添加）'),
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return (await import('../../settings/service.js')).listCandidates('project');
  }
}

// ─── skill.project.skills ──────────────────────────────────────────────

const projectSkillsInput = z.object({
  project: z.string().optional().describe('项目根'),
});

export class SkillProjectSkillsAction extends ActionBase<typeof projectSkillsInput> {
  @action({
    id: 'skill.project.skills',
    cli: [['skill', 'hub', 'project', 'skills'], ['skill', 'project', 'skills']],
    http: ['GET', '/api/skills/project-skills'],
    summary: '当前项目目录里的 skill（扫全部适配器项目级目录，标注是否已在订阅源）',
    input: projectSkillsInput,
    render: renderProjectList,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.listProjectSkills({ project: projectOf(ctx) });
  }
}

// ─── skill.project.add ─────────────────────────────────────────────────

const projectAddInput = z.object({
  path: z.string().min(1).describe('项目目录'),
});

export class SkillProjectAddAction extends ActionBase<typeof projectAddInput> {
  @action({
    id: 'skill.project.add',
    cli: [['skill', 'hub', 'project', 'add'], ['skill', 'project', 'add']],
    http: ['POST', '/api/skills/project'],
    summary: '添加项目目录候选',
    args: ['path'],
    input: projectAddInput,
    render: (l: string[], ctx) => `已添加项目目录（共 ${l.length} 个）: ${l[l.length - 1] ?? ctx?.path}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return (await import('../../settings/service.js')).addCandidate('project', ctx.path);
  }
}

// ─── skill.project.remove ──────────────────────────────────────────────

const projectRemoveInput = z.object({
  path: z.string().min(1).describe('项目目录'),
});

export class SkillProjectRemoveAction extends ActionBase<typeof projectRemoveInput> {
  @action({
    id: 'skill.project.remove',
    cli: [['skill', 'hub', 'project', 'remove'], ['skill', 'project', 'remove']],
    http: ['DELETE', '/api/skills/project'],
    summary: '从候选移除项目目录（不动磁盘）',
    args: ['path'],
    input: projectRemoveInput,
    render: (l: string[]) => `已移除，剩余 ${l.length} 个`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return (await import('../../settings/service.js')).removeCandidate('project', ctx.path);
  }
}

// ─── skill.merge ───────────────────────────────────────────────────────

const mergeInput = z.object({
  base: z.string().describe('基准文本（CLI：文件路径）'),
  a: z.string().describe('ours 文本（CLI：文件路径）'),
  b: z.string().describe('theirs 文本（CLI：文件路径）'),
  labelA: z.string().optional().describe('ours 标签'),
  labelB: z.string().optional().describe('theirs 标签'),
});

export class SkillMergeAction extends ActionBase<typeof mergeInput> {
  @action({
    id: 'skill.merge',
    cli: [['skill', 'hub', 'merge'], ['skill', 'merge']],
    http: ['POST', '/api/util/merge'],
    summary: 'diff3-lite 三方合并原语（CLI 传文件路径，HTTP 传文本）',
    input: mergeInput,
    render: (d: { merged: string }) => d.merged,
  })
  override async run(ctx: ActionInput<this['_input']>, meta?: ActionRunMeta): Promise<unknown> {
    const labels = { a: ctx.labelA || 'ours', b: ctx.labelB || 'theirs' };
    if (meta?.transport === 'http') {
      return merge3(ctx.base, ctx.a, ctx.b, labels);
    }
    const fsp = await import('node:fs/promises');
    const [base, a, b] = await Promise.all([
      fsp.readFile(ctx.base, 'utf8'),
      fsp.readFile(ctx.a, 'utf8'),
      fsp.readFile(ctx.b, 'utf8'),
    ]);
    return merge3(base, a, b, labels);
  }
}
