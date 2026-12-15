// MCP 调试模块：把 MCP 服务器当成可探查、可触发的契约面（MCP 版 Swagger + 工作台）。
import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class McpModule extends ModuleBase {
  override readonly id = 'mcp';
  override readonly title = 'MCP 调试';
  override readonly order = 60;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const mcpModule = new McpModule();
