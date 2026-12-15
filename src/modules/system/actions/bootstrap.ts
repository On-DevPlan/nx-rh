// system.bootstrap —— 一次拿齐面板启动所需的全部上下文。
//
// 分层例外：系统模块是**刻意的聚合器**，允许 import 其他模块的 service。
// 其余模块之间禁止互相依赖（唯一的只读例外是 settings）。
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { APP_NAME, APP_DESC, APP_TITLE, STORE_ENV, storePathFromEnv, projectRoot, cwdScope } from '../../../core/paths.js';
import { blocked } from '../../../core/errors/index.js';
import { listRecents } from '../service.js';
import { getSettings } from '../../settings/service.js';
import { listAdapters } from '../../skills/adapters.js';
import type { CommandEntry } from '../../../runtime/help.js';

const VERSION = (
  JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

const input = z.object({});

export class BootstrapAction extends ActionBase<typeof input> {
  @action({
    id: 'system.bootstrap',
    cli: [['bootstrap'], ['show']],
    http: ['GET', '/api/bootstrap'],
    summary: '聚合上下文：版本 / 存储路径 / 设置 / 适配器 / 最近项目 / 命令表',
    input,
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<Record<string, unknown>> {
    // 动态 import cli：registry 静态依赖本模块，静态引入 CliApp 会形成循环。
    const { cliApp } = await import('../../../runtime/cli.js');
    const skills = await import('../../skills/service.js');
    return {
      // app 段是跨项目唯一的认领签名：别的 nx-xx 面板靠它认出「同款」。
      app: { name: APP_NAME, title: APP_TITLE, description: APP_DESC, version: VERSION },
      version: VERSION,
      appStorePath: storePathFromEnv(),
      storePath: storePathFromEnv(),
      storeEnv: STORE_ENV,
      projectRoot: projectRoot(),
      cwdScope: cwdScope(),
      recents: await listRecents(),
      settings: await getSettings(),
      adapters: listAdapters(),
      hub: await skills.hubInfo(),
      sources: (await skills.listSources()).sources,
      // 命令表随 bootstrap 下发前端，面板的「CLI 等价」提示由此渲染。
      commands: cliApp.entries as CommandEntry[],
    };
  }
}

// ─── system.health ─────────────────────────────────────────────────────

const healthInput = z.object({});

export class HealthAction extends ActionBase<typeof healthInput> {
  @action({
    id: 'system.health',
    cli: ['health'],
    http: ['GET', '/api/health'],
    summary: '健康检查（进程存活 + 存储可达 + 当前作用域）',
    input: healthInput,
  })
  override async run(_ctx: ActionInput<this['_input']>): Promise<Record<string, unknown>> {
    const s = await getSettings();
    const storePath = storePathFromEnv();
    // 存储不可达 / cwd 不可达时给出**明确的错误码**，而不是假装健康。
    try {
      const st = await fsp.stat(storePath).catch((e: NodeJS.ErrnoException) => {
        if (e && e.code === 'ENOENT') return null;
        throw e;
      });
      if (st && !st.isFile()) throw blocked(`存储路径不是文件: ${storePath}`);
      if (st) await fsp.access(storePath);
      await fsp.access(process.cwd());
    } catch (err: any) {
      const e = err as NodeJS.ErrnoException;
      if (e && e.code) throw e;
      throw blocked(`存储或工作目录不可达: ${storePath}（${String(e?.message || err)}）`);
    }
    return {
      status: 'ok',
      version: VERSION,
      appStorePath: storePath,
      // 启动探测靠它认领同端口上的面板：是 nx-rh 的面板才有 cwdScope 字段
      cwdScope: cwdScope(),
      projectRoot: projectRoot(),
      storeReadable: !!s,
    };
  }
}
