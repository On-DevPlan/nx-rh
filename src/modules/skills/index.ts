// Skill 模块：订阅源（Skill Hub）→ 平台目录的迁移、回迁、提交、上下文导出。
//
// 业务在 service.ts（barrel）与 svc/；人读渲染在 renders.ts；
// 本文件只做装配：模块元信息 + 用容器把清单里的 action 类建成 action。
import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class SkillsModule extends ModuleBase {
  override readonly id = 'skills';
  override readonly title = 'Skill';
  override readonly order = 20;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const skillsModule = new SkillsModule();
