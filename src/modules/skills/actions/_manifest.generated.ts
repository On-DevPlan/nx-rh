// AUTO-GENERATED —— 由 scripts/gen-actions.mjs 生成，勿手改。
//
// 收录本目录下所有继承 ActionBase 的类。**加一条 action = 新建一个文件 +
// 跑 `pnpm gen`**；模块的 index.ts 不需要改。
// 新鲜度由 tests/unit/action-registry.test.mjs 对账。

import type { ActionBase } from '../../../runtime/action-base.js';
import type { Container } from '../../../runtime/container.js';
import { SkillAddAction } from './entity.js';
import { SkillDedupeAction } from './entity.js';
import { SkillDedupeAllAction } from './entity.js';
import { SkillPurgeAction } from './entity.js';
import { SkillRemoveAction } from './entity.js';
import { SkillUpdateAction } from './entity.js';
import { SkillAdaptersAction } from './hub.js';
import { SkillHubAction } from './hub.js';
import { SkillHubAddAction } from './hub.js';
import { SkillHubCheckAction } from './hub.js';
import { SkillHubRefreshAction } from './hub.js';
import { SkillHubRemoveAction } from './hub.js';
import { SkillSourcesAction } from './hub.js';
import { SkillMergeAction } from './project.js';
import { SkillPlatformsAction } from './project.js';
import { SkillProjectAddAction } from './project.js';
import { SkillProjectListAction } from './project.js';
import { SkillProjectRemoveAction } from './project.js';
import { SkillProjectSkillsAction } from './project.js';
import { SkillCatAction } from './read.js';
import { SkillListAction } from './read.js';
import { SkillSearchAction } from './read.js';
import { SkillShowAction } from './read.js';
import { RemoteAddAction } from './remote.js';
import { RemoteCheckAction } from './remote.js';
import { RemoteImportAction } from './remote.js';
import { RemoteInstallAction } from './remote.js';
import { RemoteListAction } from './remote.js';
import { RemoteRemoveAction } from './remote.js';
import { RemoteUpdateAction } from './remote.js';
import { SkillMaterializeAction } from './transfer.js';
import { SkillMigrateAction } from './transfer.js';
import { SkillSubmitAction } from './transfer.js';
import { SkillUnmigrateAction } from './transfer.js';

/** 本模块的全部 action 类（容器按这个顺序建实例）。 */
export const ACTIONS: readonly (new (deps: Container) => ActionBase)[] = [
  SkillAddAction,
  SkillDedupeAction,
  SkillDedupeAllAction,
  SkillPurgeAction,
  SkillRemoveAction,
  SkillUpdateAction,
  SkillAdaptersAction,
  SkillHubAction,
  SkillHubAddAction,
  SkillHubCheckAction,
  SkillHubRefreshAction,
  SkillHubRemoveAction,
  SkillSourcesAction,
  SkillMergeAction,
  SkillPlatformsAction,
  SkillProjectAddAction,
  SkillProjectListAction,
  SkillProjectRemoveAction,
  SkillProjectSkillsAction,
  SkillCatAction,
  SkillListAction,
  SkillSearchAction,
  SkillShowAction,
  RemoteAddAction,
  RemoteCheckAction,
  RemoteImportAction,
  RemoteInstallAction,
  RemoteListAction,
  RemoteRemoveAction,
  RemoteUpdateAction,
  SkillMaterializeAction,
  SkillMigrateAction,
  SkillSubmitAction,
  SkillUnmigrateAction,
];

// 再导出类本身：前端 apiclient 的返回类型从这里 type-only 引用（实现即契约）。
export { SkillAddAction };
export { SkillDedupeAction };
export { SkillDedupeAllAction };
export { SkillPurgeAction };
export { SkillRemoveAction };
export { SkillUpdateAction };
export { SkillAdaptersAction };
export { SkillHubAction };
export { SkillHubAddAction };
export { SkillHubCheckAction };
export { SkillHubRefreshAction };
export { SkillHubRemoveAction };
export { SkillSourcesAction };
export { SkillMergeAction };
export { SkillPlatformsAction };
export { SkillProjectAddAction };
export { SkillProjectListAction };
export { SkillProjectRemoveAction };
export { SkillProjectSkillsAction };
export { SkillCatAction };
export { SkillListAction };
export { SkillSearchAction };
export { SkillShowAction };
export { RemoteAddAction };
export { RemoteCheckAction };
export { RemoteImportAction };
export { RemoteInstallAction };
export { RemoteListAction };
export { RemoteRemoveAction };
export { RemoteUpdateAction };
export { SkillMaterializeAction };
export { SkillMigrateAction };
export { SkillSubmitAction };
export { SkillUnmigrateAction };
