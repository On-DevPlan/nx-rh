// AUTO-GENERATED —— 由 scripts/gen-actions.mjs 生成，勿手改。
//
// 收录本目录下所有继承 ActionBase 的类。**加一条 action = 新建一个文件 +
// 跑 `pnpm gen`**；模块的 index.ts 不需要改。
// 新鲜度由 tests/unit/action-registry.test.mjs 对账。

import type { ActionBase } from '../../../runtime/action-base.js';
import type { Container } from '../../../runtime/container.js';
import { EnvGetAction } from './env.js';
import { EnvListAction } from './env.js';
import { EnvPathAddAction } from './env.js';
import { EnvPathListAction } from './env.js';
import { EnvPathRemoveAction } from './env.js';
import { EnvRemoveAction } from './env.js';
import { EnvSetAction } from './env.js';
import { EnvSnapshotListAction } from './env.js';
import { EnvSnapshotRestoreAction } from './env.js';
import { EnvSnapshotSaveAction } from './env.js';
import { EnvStatusAction } from './env.js';

/** 本模块的全部 action 类（容器按这个顺序建实例）。 */
export const ACTIONS: readonly (new (deps: Container) => ActionBase)[] = [
  EnvGetAction,
  EnvListAction,
  EnvPathAddAction,
  EnvPathListAction,
  EnvPathRemoveAction,
  EnvRemoveAction,
  EnvSetAction,
  EnvSnapshotListAction,
  EnvSnapshotRestoreAction,
  EnvSnapshotSaveAction,
  EnvStatusAction,
];

// 再导出类本身：前端 apiclient 的返回类型从这里 type-only 引用（实现即契约）。
export { EnvGetAction };
export { EnvListAction };
export { EnvPathAddAction };
export { EnvPathListAction };
export { EnvPathRemoveAction };
export { EnvRemoveAction };
export { EnvSetAction };
export { EnvSnapshotListAction };
export { EnvSnapshotRestoreAction };
export { EnvSnapshotSaveAction };
export { EnvStatusAction };
