// Skill：订阅源、skill 清单、迁移状态、远程订阅。
import { definePage } from './contract.js';

export default definePage({
  path: '/skills/*',
  nav: { label: 'Skill', order: 20 },
  page: () => import('../pages/skills/index.js'),
});
