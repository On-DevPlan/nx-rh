// 导航的唯一计算入口：路由树（页面有哪些）× 固定顺序。
//
// nx-rh 的导航是**固定业务顺序**（总览 → Skill → MCP → 环境变量 → 设置 → API 文档），
// 不做用户自定义分组；壳只调这里，不自己算。
import { NAV_PAGES } from './pages.js';
import type { NavItem, NavSection } from '../components/nav-model/index.js';

// splat 路由（如 /skills/*）在导航里要指向它的入口路径 /skills，
// 否则 NavLink 的字面 href 带 `/*` 既永远匹配不上当前页，点导航也会落到字面量路径。
const navPath = (path: string): string => (path.endsWith('/*') ? path.slice(0, -2) : path);

export const NAV_ROUTE_PAGES = NAV_PAGES.map((p) => ({
  id: p.id,
  path: navPath(p.def.path),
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
