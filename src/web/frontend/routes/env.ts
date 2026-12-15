// 环境变量：Windows 持久化变量的查看与编辑（用户级 / 系统级）。
import { definePage } from './contract.js';

export default definePage({
  path: '/env',
  nav: { label: '环境变量', order: 40 },
  page: () => import('../pages/env/index.js'),
});
