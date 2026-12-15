// 远程订阅 action：外部 skill（owner/repo、git URL、归档 URL）的导入 / 安装 / 检查 / 更新 / 移除。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { projectRoot } from '../../../core/paths.js';
import * as service from '../service.js';
import {
  renderRemoteHub,
  renderRemoteCheck,
  renderRemoteInstall,
  renderRemoteUpdate,
} from '../renders.js';

const projectOf = (ctx: { project?: string }): string => ctx.project || projectRoot();

// ─── skill.hub.remote.list ─────────────────────────────────────────────

const listInput = z.object({
  project: z.string().optional().describe('项目根（标注安装状态用）'),
});

export class RemoteListAction extends ActionBase<typeof listInput> {
  @action({
    id: 'skill.hub.remote.list',
    cli: [['skill', 'hub', 'remote', 'list'], ['skill', 'remote', 'list']],
    http: ['GET', '/api/skills/remote'],
    summary: '远程订阅内容：skill 及其来源 / 版本指纹 / 安装状态 / 导入与更新时间',
    input: listInput,
    render: renderRemoteHub,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.remoteContentsWithCells({ project: projectOf(ctx) });
  }
}

// ─── skill.hub.remote.import ───────────────────────────────────────────

const importInput = z.object({
  spec: z.string().min(1).describe('远程规格：owner/repo、git URL、归档 URL'),
  name: z.string().optional().describe('只导入这一个 skill'),
  'dry-run': z.boolean().optional().describe('先看清上游有什么（列名称/描述/版本），不拷贝'),
});

export class RemoteImportAction extends ActionBase<typeof importInput> {
  @action({
    id: 'skill.hub.remote.import',
    cli: [['skill', 'hub', 'remote', 'import'], ['skill', 'remote', 'import']],
    http: ['POST', '/api/skills/remote/import'],
    summary: '从远程规格导入到远程订阅（owner/repo、git URL、归档 URL；--name 只导一个；--dry-run 只列清单）',
    args: ['spec'],
    input: importInput,
    render: (d: any) => {
      if (d.dryRun) {
        const lines = [`预演（--dry-run，未拷贝）: ${d.spec}${d.ref ? '@' + d.ref : ''} 共 ${d.count} 个 skill:`];
        for (const s of d.skills) {
          lines.push(`  ${s.name.padEnd(32)} ${String(s.hash).slice(0, 8)}  ${(s.description || '').slice(0, 56)}`);
        }
        lines.push('', '确认导入: nx-rh skill hub remote import ' + d.spec + ' [--name <skill>]');
        return lines.join('\n');
      }
      return `已导入 ${d.count} 个到远程订阅: ${d.imported.join(', ')}\n  落位: ${d.dir}`;
    },
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.importToRemote(ctx.spec, { name: ctx.name, dryRun: ctx['dry-run'] === true });
  }
}

// ─── skill.hub.remote.install ──────────────────────────────────────────

const installInput = z.object({
  spec: z.string().min(1).describe('远程规格'),
  name: z.string().optional().describe('只安装这一个 skill'),
  to: z.enum(['user', 'global', 'project', 'all']).optional().describe('安装作用域（缺省 user）'),
  platform: z.string().optional().describe('目标平台（缺省用启用中的平台）'),
  project: z.string().optional().describe('项目根（--to project 时用）'),
  'dry-run': z.boolean().optional().describe('先看清上游有什么，不导入也不安装'),
});

export class RemoteInstallAction extends ActionBase<typeof installInput> {
  @action({
    id: 'skill.hub.remote.install',
    cli: [['skill', 'hub', 'remote', 'install'], ['skill', 'remote', 'install']],
    http: ['POST', '/api/skills/remote/install'],
    summary: '从远程规格导入并装到平台目录（默认用户级；--name 只导一个；--platform 指定平台；--dry-run 只列清单）',
    args: ['spec'],
    input: installInput,
    render: renderRemoteInstall,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.installFromRemote(ctx.spec, {
      name: ctx.name,
      to: ctx.to ?? 'user',
      platform: ctx.platform,
      project: projectOf(ctx),
      dryRun: ctx['dry-run'] === true,
    });
  }
}

// ─── skill.hub.remote.check ────────────────────────────────────────────

const checkInput = z.object({
  name: z.array(z.string()).optional().describe('只查这些 skill（省略=全部）'),
});

export class RemoteCheckAction extends ActionBase<typeof checkInput> {
  @action({
    id: 'skill.hub.remote.check',
    cli: [['skill', 'hub', 'remote', 'check'], ['skill', 'remote', 'check']],
    http: ['GET', '/api/skills/remote/check'],
    summary: '检查上游有没有新版本（目录级指纹比对；<name...> 只查指定；只读，不改磁盘）',
    args: ['name'],
    restArg: 'name',
    input: checkInput,
    render: renderRemoteCheck,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const names = Array.isArray(ctx.name) ? ctx.name : ctx.name ? [ctx.name] : [];
    return service.checkRemoteUpdates({ names });
  }
}

// ─── skill.hub.remote.add ──────────────────────────────────────────────

const addInput = z.object({
  name: z.string().min(1).describe('skill 名'),
  description: z.string().optional().describe('描述'),
  content: z.string().optional().describe('正文'),
});

export class RemoteAddAction extends ActionBase<typeof addInput> {
  @action({
    id: 'skill.hub.remote.add',
    cli: [['skill', 'hub', 'remote', 'add'], ['skill', 'remote', 'add']],
    http: ['POST', '/api/skills/remote'],
    summary: '在远程订阅里添加一个手写定义（--description / --content）',
    args: ['name'],
    input: addInput,
    render: (d: { name: string; dir: string }) => `已在远程订阅里添加定义: ${d.name}\n  落位: ${d.dir}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    return service.addRemoteDefinition(ctx.name, { description: ctx.description, content: ctx.content });
  }
}

// ─── skill.hub.remote.update ───────────────────────────────────────────

const updateInput = z.object({
  name: z.array(z.string()).optional().describe('只更新这些 skill（省略=全部）'),
  prune: z.boolean().optional().describe('上游已删的 skill 同时清掉实体与台账（消僵尸）'),
});

export class RemoteUpdateAction extends ActionBase<typeof updateInput> {
  @action({
    id: 'skill.hub.remote.update',
    cli: [['skill', 'hub', 'remote', 'update'], ['skill', 'remote', 'update']],
    http: ['POST', '/api/skills/remote/update'],
    summary: '按来源重拉更新远程订阅（指纹变了才换；<name...> 只更新指定；--prune 连上游已删的一起清）',
    args: ['name'],
    restArg: 'name',
    input: updateInput,
    render: renderRemoteUpdate,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const names = Array.isArray(ctx.name) ? ctx.name : ctx.name ? [ctx.name] : [];
    return service.updateRemote(names, { prune: ctx.prune === true });
  }
}

// ─── skill.hub.remote.remove ───────────────────────────────────────────

const removeInput = z.object({
  name: z.array(z.string()).describe('要移除的 skill 名（可多个）'),
});

export class RemoteRemoveAction extends ActionBase<typeof removeInput> {
  @action({
    id: 'skill.hub.remote.remove',
    cli: [['skill', 'hub', 'remote', 'remove'], ['skill', 'remote', 'remove']],
    http: ['POST', '/api/skills/remote/remove'],
    summary: '从远程订阅里移除 skill（<name...> 批量；平台侧副本另行 purge）',
    args: ['name'],
    restArg: 'name',
    input: removeInput,
    render: (d: { removed: string[] }) => `已从远程订阅里移除: ${d.removed.join(', ') || '（无）'}`,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const names = Array.isArray(ctx.name) ? ctx.name : ctx.name ? [ctx.name] : [];
    return service.removeFromRemote(names);
  }
}
