// 设置：订阅源、平台范围、项目目录候选等通用键值。
import { definePage } from './contract.js';

export default definePage({
  path: '/settings',
  nav: { label: '设置', order: 50 },
  page: () => import('../pages/settings/index.js'),
});
