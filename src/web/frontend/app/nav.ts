// 导航的唯一计算入口：路由树（页面有哪些）× 固定顺序。
//
// nx-rh 的导航是**固定业务顺序**（总览 → Skill → MCP → 环境变量 → 设置 → API 文档），
// 不做用户自定义分组；壳只调这里，不自己算。
import { NAV_PAGES } from './pages.js';
import type { NavItem, NavSection } from '../components/nav-model/index.js';

export const NAV_ROUTE_PAGES = NAV_PAGES.map((p) => ({
  id: p.id,
  path: p.def.path,
  title: p.title,
  order: p.order,
}));

export interface NavView {
  flat: NavItem[];
  groups: NavSection[];
}

export function useNav(): NavView {
  return {
    flat: NAV_ROUTE_PAGES.map((p) => ({ id: p.id, path: p.path, title: p.title })),
    groups: [],
  };
}
