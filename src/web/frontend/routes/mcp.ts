// MCP 调试工作台：配置服务器 → 探查契约（tools/prompts/resources）→ 触发调用 → 看请求流。
import { definePage } from './contract.js';

export default definePage({
  path: '/mcp',
  nav: { label: 'MCP 调试', order: 30 },
  page: () => import('../pages/mcp/index.js'),
});
