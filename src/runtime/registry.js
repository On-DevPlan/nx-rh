// 模块注册表：所有功能域的 action 在此汇合。
//
// CLI 命令表、HTTP 路由表、help 文本三者全部由此派生 —— 这是
// 「Web 上每个操作都有等价 CLI 命令」得以成为**结构性保证**而非口头约定的原因：
// 一条 action 同时声明 cli 与 http，二者写在同一处，不可能分叉。
//
// 新增功能域只需两步：
//   1. 写 src/modules/<name>/（index.js 声明 actions，service.js 写业务，view.jsx 写面板）
//   2. 在下面 import 并加进 MODULES；再到 web/frontend/views/registry.js 登记视图
// tests/unit/registry.test.mjs 会断言两侧对齐，漏登记直接测试失败。
import { cliPathsOf } from './spec.js';
import { hasFlow, flowIds } from '../core/interactive.js';
import system from '../modules/system/index.js';
// 仓库模块（repos）已于 2026-10-23 迁到 nx-kv（远程清单 topic=goal 的 #72）：
// 仓库登记是本机事实，它的价值是给「本地任务管理」当上下文，所以它跟着任务走。
// nx-kv 侧的命令是 `nx-kv repo ...` / `nx-kv board ...`。
import skills from '../modules/skills/index.js';
import settings from '../modules/settings/index.js';
import env from '../modules/env/index.js';
import bundled from '../modules/bundled/index.js';
import worktrees from '../modules/worktrees/index.js';
import skillsync from '../modules/skillsync/index.js';

export const MODULES = [system, skills, settings, env, bundled, worktrees, skillsync].sort(
  (a, b) => (a.order ?? 100) - (b.order ?? 100)
);

export const ACTIONS = MODULES.flatMap((m) =>
  (m.actions || []).map((a) => ({ ...a, module: m.id }))
);

// 装载期自检：把「两个模块声明了同名命令」这类问题暴露在启动瞬间，
// 而不是等某个用户敲到那条命令时才发现。
//
// 方向性约定（刻意的不对称）：
//   - 每条 action 都必须有 cli —— 保证「Web 上能做的，CLI 都能做」
//   - http 允许为 null（纯 CLI 命令），但**不允许**声明 http 却没有 cli
const seenIds = new Set();
const seenCli = new Set();
const seenHttp = new Set();
for (const a of ACTIONS) {
  if (seenIds.has(a.id)) throw new Error('action id 重复: ' + a.id);
  seenIds.add(a.id);

  const paths = cliPathsOf(a);
  if (!paths.length) throw new Error(`action 没有声明 CLI 命令（Web 操作必须有 CLI 等价）: ${a.id}`);
  for (const path of paths) {
    const key = path.join(' ');
    if (seenCli.has(key)) throw new Error(`CLI 命令重复: ${key}（action ${a.id}）`);
    seenCli.add(key);
  }

  if (a.http) {
    const httpKey = a.http[0] + ' ' + a.http[1];
    if (seenHttp.has(httpKey)) throw new Error(`HTTP 路由重复: ${httpKey}（action ${a.id}）`);
    seenHttp.add(httpKey);
  } else if (a.http !== null) {
    throw new Error(`action 的 http 必须是路由数组或显式 null: ${a.id}`);
  }

  if (!a.run) throw new Error(`action 缺少 run: ${a.id}`);
}

// ─── 交互通道（第二链路）的装载期校验 ──────────────────────────────
// action 是交互 flow 的唯一入口：声明了 `interactive.flow` 才能被开成终端会话；
// 反过来，注册了却没有任何 action 引用的 flow 属于「无法触达的死代码」，也在启动时暴露。
const declaredFlows = new Set();
for (const a of ACTIONS) {
  if (a.interactive === undefined) continue;
  const flow = a.interactive && a.interactive.flow;
  if (!flow || typeof flow !== 'string') {
    throw new Error(`action 的 interactive 必须形如 { flow: 'xxx' }: ${a.id}`);
  }
  if (!hasFlow(flow)) {
    throw new Error(`action ${a.id} 声明了未注册的交互 flow: ${flow}（先在模块里 registerFlow）`);
  }
  declaredFlows.add(flow);
}
for (const id of flowIds()) {
  if (!declaredFlows.has(id)) {
    throw new Error(`交互 flow ${id} 没有任何 action 声明，无法从 CLI/HTTP 触达`);
  }
}
