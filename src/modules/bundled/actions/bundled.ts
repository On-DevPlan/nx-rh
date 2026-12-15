// 内置 skill 包：列出 / 分组 / 安装 / 取全文。
// 没有面板视图——安装入口在 Skill 页，列出/安装都通过 action 暴露。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput, type ActionRunMeta } from '../../../runtime/action-base.js';
import { badInput } from '../../../core/errors/index.js';
import * as service from '../service.js';
import { renderList, renderContent } from '../renders.js';

// <name> 与 --group 互斥：二者语义等价，报错比替用户猜意图友好。
function exclusive(ctx: { group?: string; name?: string; all?: boolean }, cmd: string): void {
  if (ctx.group && ctx.name) throw badInput(`${cmd} 的 <name> 与 --group 只能给一个`);
  if (ctx.all) {
    if (ctx.name) throw badInput(`${cmd} 的 <name> 与 --all 只能给一个（--all 已装全部）`);
    if (ctx.group) throw badInput(`${cmd} 的 --group 与 --all 只能给一个（--all 已覆盖所有组）`);
  }
}

// ─── bundled.list ──────────────────────────────────────────────────────

const listInput = z.object({});

export class BundledListAction extends ActionBase<typeof listInput> {
  @action({
    id: 'bundled.list',
    cli: [['skill', 'list'], ['skill', 'install', '--list'], ['bundled', 'list']],
    http: ['GET', '/api/bundled'],
    summary: '列出包内自带 skill（含文件数与描述）+ 默认装哪个 + 有哪些 group',
    input: listInput,
    render: renderList,
  })
  override async run(_ctx: ActionInput<this['_input']>, meta?: ActionRunMeta): Promise<unknown> {
    const info = await service.groupsInfo();
    if (meta?.transport !== 'http') return info;
    const details = await service.listBundledSkills();
    // 展开顺序要紧：info.skills 是名字数组，details 是对象数组——先铺 info 再压 details
    return {
      ...info,
      defaultDir: service.DEFAULT_SKILLS_DIR,
      skills: details,
      details,
    };
  }
}

// ─── bundled.groups ────────────────────────────────────────────────────

export class BundledGroupsAction extends ActionBase<typeof listInput> {
  @action({
    id: 'bundled.groups',
    cli: [['skill', 'groups'], ['bundled', 'groups']],
    http: ['GET', '/api/bundled/groups'],
    summary: '列出可装的 group（groups.json 的组名 → 它包含哪些 skill）',
    input: listInput,
    render: (d: any) => {
      const head = `可装的 group（来源: ${d.source}${d.defaultGroup ? ` · 默认组: ${d.defaultGroup}` : ''}）:`;
      const lines = [head];
      for (const g of d.groups) {
        lines.push(`  ${g}${d.summaries[g] ? '  —— ' + d.summaries[g] : ''}`);
        lines.push(`      skills: ${(d.groupSkills[g] || []).join(', ')}`);
      }
      if (!d.groups.length) lines.push('  （无）');
      return lines.join('\n');
    },
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.groupsInfo();
  }
}

// ─── bundled.install ───────────────────────────────────────────────────

const installInput = z.object({
  name: z.string().optional().describe('内置 skill 名（缺省 nx-rh）'),
  group: z.string().optional().describe('groups.json 里的组名（与 <name> 互斥）'),
  to: z.string().optional().describe('安装到哪个目录（缺省 ~/.claude/skills）'),
  force: z.boolean().optional().describe('目标已存在且内容不同也覆盖'),
  all: z.boolean().optional().describe('装 assets/ 下的全部内置 skill（隐式覆盖，不需要 --force）'),
});

export class BundledInstallAction extends ActionBase<typeof installInput> {
  @action({
    id: 'bundled.install',
    cli: ['skill', 'install'],
    http: ['POST', '/api/bundled/install'],
    summary: '安装内置 skill 到 skills 目录（默认 nx-rh → ~/.claude/skills；--group <key> 一键装一组；--all 装全部并直接覆盖）',
    args: ['name'],
    input: installInput,
    render: (d: any) => {
      if (d.group) {
        const done = d.skills.filter((r: any) => r.status === 'ok').length;
        const lines = [`group ${d.group}: ${done}/${d.skills.length} 已就绪`];
        for (const r of d.skills) {
          const what =
            r.status === 'conflict'
              ? `冲突（${r.count} 个文件不同）→ 用 --force 覆盖`
              : r.skipped
                ? '已是最新'
                : `${r.replaced ? '已更新' : '已安装'}（${r.files} 个文件）-> ${r.path}`;
          lines.push(`  ${r.name.padEnd(16)} ${what}`);
        }
        return lines.join('\n');
      }
      if (d.all) {
        const done = d.skills.filter((r: any) => r.status === 'ok').length;
        const lines = [`--all（${d.count} 个 skill，已覆盖）: ${done}/${d.skills.length} 已就绪`];
        for (const r of d.skills) {
          const what = r.skipped
            ? '已是最新'
            : `${r.replaced ? '已更新' : '已安装'}（${r.files} 个文件）-> ${r.path}`;
          lines.push(`  ${r.name.padEnd(16)} ${what}`);
        }
        return lines.join('\n');
      }
      if (d.status === 'conflict') {
        const files = d.files.map((f: any) => `  ${f.file}  ${f.side}`).join('\n');
        return `目标已存在且内容不同（${d.count} 个文件）: ${d.path}\n${files}\n用 --force 覆盖，或先删除目标目录`;
      }
      if (d.skipped) return `已是最新，无需安装: ${d.path}`;
      return `${d.replaced ? '已更新' : '已安装'} ${d.name}（${d.files} 个文件）-> ${d.path}`;
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    exclusive(ctx, 'skill install');
    return service.installBundledSkill({
      name: ctx.name || service.DEFAULT_SKILL_NAME,
      group: ctx.group,
      all: ctx.all,
      to: ctx.to,
      force: ctx.force,
    });
  }
}

// ─── bundled.get ───────────────────────────────────────────────────────

const getInput = z.object({
  name: z.string().optional().describe('内置 skill 名（缺省 nx-rh）'),
  ref: z.string().optional().describe('skill 内相对路径（缺省 SKILL.md）'),
  group: z.string().optional().describe('group 名（与 <name> 互斥）'),
  to: z.string().optional().describe('顺手装到哪个目录'),
});

export class BundledGetAction extends ActionBase<typeof getInput> {
  @action({
    id: 'bundled.get',
    cli: ['skill', 'get'],
    http: ['GET', '/api/bundled/content'],
    summary: '输出内置 skill 全文（prefix + sentinel + 正文 + install 状态），并顺手装到本机',
    args: ['name', 'ref'],
    input: getInput,
    render: (d: any) =>
      d.group ? d.skills.map(renderContent).join('\n\n' + '─'.repeat(60) + '\n\n') : renderContent(d),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    exclusive(ctx, 'skill get');
    return service.bundledSkillContent({ name: ctx.name, group: ctx.group, ref: ctx.ref, to: ctx.to });
  }
}
