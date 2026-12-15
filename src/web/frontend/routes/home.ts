// 总览：应用信息、当前项目、最近目录、订阅源与平台摘要。
import { definePage } from './contract.js';

export default definePage({
  path: '/',
  nav: { label: '总览', order: 10 },
  page: () => import('../pages/home/index.js'),
});
