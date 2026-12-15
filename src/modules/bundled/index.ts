// 内置 skill 包模块：把随包发布的 skill 说明装到用户的 skills 目录。
import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class BundledModule extends ModuleBase {
  override readonly id = 'bundled';
  override readonly title = '内置 skill 包';
  override readonly order = 50;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const bundledModule = new BundledModule();
