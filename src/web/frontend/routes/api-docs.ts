// API 文档：OpenAPI 契约（由后端从 action 声明自动生成）。
import { definePage } from './contract.js';

export default definePage({
  path: '/api-docs',
  nav: { label: 'API 文档', order: 60 },
  page: () => import('../pages/api-docs/index.js'),
});
