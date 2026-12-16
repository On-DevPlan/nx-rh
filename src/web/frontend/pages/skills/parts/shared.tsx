// Skill 页各子页共用的轻量件：平台短名、面包屑、卡片、过滤谓词。
import type { ReactNode } from 'react';
import { goOverview } from './routes.js';

export const SCOPE_SHORT: Record<string, string> = { user: '用户', project: '项目' };

export const pathSegs = (p: unknown): string[] =>
  String(p || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean);
export const lastSeg = (p: unknown): string => pathSegs(p).slice(-1)[0] || String(p || '');

// 订阅源的展示名：剥掉所有源共有的尾部段后，取「最短能唯一区分」的尾部。
export function sourceLabel(p: string, all?: string[]): string {
  if (!p) return '';
  const uniq = [...new Set([...(all || []), p].filter(Boolean))];
  if (uniq.length < 2) return lastSeg(p);
  const all2 = uniq.map(pathSegs);
  let common = 0;
  const minLen = Math.min(...all2.map((s) => s.length));
  while (common + 1 < minLen) {
    const i = common + 1;
    const tail = all2[0]![all2[0]!.length - i]!.toLowerCase();
    if (all2.every((s) => s[s.length - i]!.toLowerCase() === tail)) common += 1;
    else break;
  }
  const pools = all2.map((s) => (s.length > common ? s.slice(0, s.length - common) : s));
  const idx = uniq.indexOf(p);
  const own = pools[idx]!;
  let n = 1;
  while (n < own.length) {
    const tail = own.slice(-n).join('/').toLowerCase();
    if (!pools.some((o, j) => j !== idx && o.slice(-n).join('/').toLowerCase() === tail)) break;
    n += 1;
  }
  return own.slice(-n).join('/') || lastSeg(p);
}

export function shortLabel(adapterId: string, adapters: any[]): string {
  const a = (adapters || []).find((x) => x.id === adapterId);
  const name = String(a ? a.name : adapterId);
  return name.replace(/\s*\(.*\)$/, '').split(/[\s-]/)[0]!.toLowerCase();
}

/** 名称/描述的即时过滤谓词：三个子页共用同一形态。 */
export const makeHit = (q: string) => (n: string, d?: string) =>
  !q || `${n} ${d || ''}`.toLowerCase().includes(q.toLowerCase());

// 路径同一性比较：URL 里的路径可能用 `/`、服务端返回的是 `\`（Windows），
// 大小写也可能不同。直接 `===` 会把同一个目录判成两个，徽标/主源标记随之失真。
export function samePathLoose(a: unknown, b: unknown): boolean {
  const norm = (p: unknown) =>
    String(p || '')
      .replace(/\\/g, '/')
      .replace(/\/+$/, '')
      .toLowerCase();
  return norm(a) === norm(b);
}

export interface Crumb {
  label: string;
  on?: () => void;
}

export function Crumbs({ trail }: { trail: Crumb[] }) {
  return (
    <div className="crumbs">
      <a onClick={goOverview}>Skill</a>
      {trail.map((t, i) => (
        <span key={i} style={{ display: 'contents' }}>
          <span className="sep">/</span>
          {i === trail.length - 1 || !t.on ? (
            <span className="cur">{t.label}</span>
          ) : (
            <a onClick={t.on}>{t.label}</a>
          )}
        </span>
      ))}
    </div>
  );
}

interface SkillCardProps {
  name: string;
  description?: string;
  checked: boolean;
  onToggle: () => void;
  onClick: () => void;
  children?: ReactNode;
}

export function SkillCard({ name, description, checked, onToggle, onClick, children }: SkillCardProps) {
  return (
    <div className="skl-card" onClick={onClick}>
      <div className="sc-top">
        <input
          type="checkbox"
          checked={checked}
          title="勾选用于批量操作"
          onClick={(e) => e.stopPropagation()}
          onChange={onToggle}
        />
        <span className="sc-name" title={name}>
          {name}
        </span>
      </div>
      <div className="sc-desc" title={description || ''}>
        {description}
      </div>
      <div className="sc-foot" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}
