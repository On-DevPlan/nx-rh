// AUTO-GENERATED —— 由 scripts/gen-actions.mjs 生成，勿手改。
//
// 收录本目录下所有继承 ActionBase 的类。**加一条 action = 新建一个文件 +
// 跑 `pnpm gen`**；模块的 index.ts 不需要改。
// 新鲜度由 tests/unit/action-registry.test.mjs 对账。

import type { ActionBase } from '../../../runtime/action-base.js';
import type { Container } from '../../../runtime/container.js';
import { McpConfigAction } from './config.js';
import { McpConfigSetAction } from './config.js';
import { McpServerAddAction } from './config.js';
import { McpServerRemoveAction } from './config.js';
import { McpCallAction } from './debug.js';
import { McpDisconnectAction } from './debug.js';
import { McpFlowAction } from './debug.js';
import { McpFlowGetAction } from './debug.js';
import { McpInspectAction } from './debug.js';
import { McpPromptAction } from './debug.js';
import { McpReadAction } from './debug.js';
import { McpServersAction } from './debug.js';

/** 本模块的全部 action 类（容器按这个顺序建实例）。 */
export const ACTIONS: readonly (new (deps: Container) => ActionBase)[] = [
  McpConfigAction,
  McpConfigSetAction,
  McpServerAddAction,
  McpServerRemoveAction,
  McpCallAction,
  McpDisconnectAction,
  McpFlowAction,
  McpFlowGetAction,
  McpInspectAction,
  McpPromptAction,
  McpReadAction,
  McpServersAction,
];

// 再导出类本身：前端 apiclient 的返回类型从这里 type-only 引用（实现即契约）。
export { McpConfigAction };
export { McpConfigSetAction };
export { McpServerAddAction };
export { McpServerRemoveAction };
export { McpCallAction };
export { McpDisconnectAction };
export { McpFlowAction };
export { McpFlowGetAction };
export { McpInspectAction };
export { McpPromptAction };
export { McpReadAction };
export { McpServersAction };
