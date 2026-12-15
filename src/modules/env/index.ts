// 环境变量模块：查看与编辑 Windows 注册表里的持久化变量（用户级 / 系统级）。
import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class EnvModule extends ModuleBase {
  override readonly id = 'env';
  override readonly title = '环境变量';
  override readonly order = 45;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const envModule = new EnvModule();
