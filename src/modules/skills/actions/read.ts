// 读侧 action：列表 / 详情 / 全文 / 注册表搜索。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import * as service from '../service.js';
import { renderSkillList, renderShow, renderSearch } from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// ─── skill.list ────────────────────────────────────────────────────────

const listInput = z.object({
  project: z.string().optional().describe('项目根（标注项目级迁移状态用）'),
  source: z.string().optional().describe('只看这个订阅源'),
  platform: z.string().optional().describe('只看这个平台的迁移状态'),
  long: z.boolean().optional().describe('详细输出'),
});

export class SkillListAction extends ActionBase<typeof listInput> {
  @action({
    id: 'skill.list',
    cli: [['skill', 'hub', 'list'], ['skill', 'scan']],
    http: ['GET', '/api/skills'],
    summary: '列出订阅源 skill（名称 / 来源目录 / 描述 + 各目标迁移状态）',
    input: listInput,
    render: renderSkillList,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.listAllSkills({
      project: projectOf(ctx),
      source: ctx.source,
      platform: ctx.platform,
    });
  }
}

// ─── skill.show ────────────────────────────────────────────────────────

const showInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  project: z.string().optional().describe('项目根'),
});

export class SkillShowAction extends ActionBase<typeof showInput> {
  @action({
    id: 'skill.show',
    cli: [['skill', 'hub', 'show'], ['skill', 'show'], ['skill', 'describe']],
    http: ['GET', '/api/skills/detail'],
    summary: '查看单个 skill：完整描述 + 来源目录 + 各平台安装状态与当前形态',
    args: ['name'],
    input: showInput,
    render: renderShow,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.skillInfo({ name: ctx.name, project: projectOf(ctx) });
  }
}

// ─── skill.cat ─────────────────────────────────────────────────────────

const catInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  ref: z.string().optional().describe('skill 内相对路径，如 references/api.md'),
  project: z.string().optional().describe('项目根'),
});

export class SkillCatAction extends ActionBase<typeof catInput> {
  @action({
    id: 'skill.cat',
    cli: [['skill', 'hub', 'cat'], ['skill', 'cat']],
    http: ['GET', '/api/skills/content'],
    summary: '输出 skill 全文（SKILL.md 或 --ref <相对路径>），订阅源与不在订阅源的平台副本都能读',
    args: ['name'],
    input: catInput,
    // 三段拼接：引导语 → 正文 → 后续动作提示。--json 走纯数据，不打这些。
    render: (d: any) => {
      const bar = '─'.repeat(60);
      const where = d.source ? `来源: ${d.source}` : `目录: ${d.dir}`;
      const remoteHint = d.upstream?.spec
        ? `# 外部 skill，上游 ${d.upstream.spec}${d.upstream.ref ? '@' + d.upstream.ref : ''}；跟进更新: nx-rh skill hub remote update ${d.skillName}`
        : null;
      return [
        `# skill: ${d.skillName}   ${where}`,
        bar,
        String(d.content).replace(/\s*$/, ''),
        bar,
        remoteHint,
        `# 需要安装到本机？nx-rh skill hub migrate ${d.skillName} --to user`,
      ]
        .filter(Boolean)
        .join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.skillContent({ name: ctx.name, ref: ctx.ref, project: projectOf(ctx) });
  }
}

// ─── skill.hub.search ──────────────────────────────────────────────────

const searchInput = z.object({
  query: z.array(z.string()).optional().describe('搜索关键词（可多词）'),
  owner: z.string().optional().describe('GitHub 组织/用户名'),
  limit: z.string().optional().describe('最多返回条数（默认 20）'),
});

export class SkillSearchAction extends ActionBase<typeof searchInput> {
  @action({
    id: 'skill.hub.search',
    cli: [['skill', 'hub', 'search'], ['skill', 'search']],
    http: ['GET', '/api/skills/search'],
    summary: '搜 skills.sh 注册表（[--owner <o>] 限定组织/用户；结果含来源与安装量，可直接 subscribe）',
    args: ['query'],
    restArg: 'query',
    input: searchInput,
    render: renderSearch,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const words = Array.isArray(ctx.query) ? ctx.query : ctx.query ? [ctx.query] : [];
    return service.searchRegistry({ query: words.join(' '), owner: ctx.owner, limit: ctx.limit });
  }
}
