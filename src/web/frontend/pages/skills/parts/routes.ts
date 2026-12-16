// Skill 模块的子路由：解析 `#/skills/...` 与页面间跳转。纯函数，无 node:*。
//
// 路由声明在 routes/skills.ts 里用 `/skills/*` 接住子路径（HashRouter 的 splat）。
// 这里只负责把 pathname 的剩余段解析成与旧三级结构一致的 route 对象。

export type SkillsLevel = 'overview' | 'platform' | 'hub' | 'project' | 'remote' | 'skill';

export interface SkillsRoute {
  level: SkillsLevel;
  arg: string;
}

type NavFn = (to: string) => void;
let navigateImpl: NavFn | null = null;

export function bindNavigate(fn: NavFn): void {
  navigateImpl = fn;
}

function go(to: string): void {
  if (navigateImpl) navigateImpl(to);
  else window.location.hash = '#' + to;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** `pathname` 来自 useLocation()，例如 `/skills/hub/D%3A%5C...`。 */
export function parseRoute(pathname: string): SkillsRoute {
  const parts = String(pathname || '')
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);
  if (parts[0] !== 'skills') return { level: 'overview', arg: '' };
  const level = (parts[1] || 'overview') as SkillsLevel;
  if (level === 'hub') {
    // 订阅源路径可能带 `/`（encodeURIComponent 已编码），整段拼回再解码
    return { level, arg: safeDecode(parts.slice(2).join('/')) };
  }
  const arg = parts[2] ? safeDecode(parts[2]) : '';
  if (level === 'platform' || level === 'remote' || level === 'skill') return { level, arg };
  if (level === 'project') return { level: 'project', arg: '' };
  return { level: 'overview', arg: '' };
}

export const goOverview = (): void => go('/skills');
export const goPlatform = (id: string): void => go(`/skills/platform/${encodeURIComponent(id)}`);
export const goHub = (path: string): void => go(`/skills/hub/${encodeURIComponent(path)}`);
export const goProject = (): void => go('/skills/project');
export const goRemote = (): void => go('/skills/remote');
export const goRemoteSeg = (seg?: string): void => go(`/skills/remote/${seg || 'content'}`);
export const goSkill = (name: string): void => go(`/skills/skill/${encodeURIComponent(name)}`);
