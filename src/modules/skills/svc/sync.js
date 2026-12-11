// 向导与 `skill hub sync` 共用的同步编排：来源 × 平台 → migrateSkill。
//
// 为什么不是一个「批量迁移」新函数：migrateSkill 已经处理了目标覆盖、跨源冲突
// （blocked）、dry-run、链接降级这些边界；这里只在它外面套两层循环并把结果聚合。
// 单条失败不挡其余（与批量 migrate 的既有语义一致），逐条上报。
import { resolveSkillsRoot, scanSkillsRoot } from './scan.js';
import { migrateSkill } from './transfer.js';
import { getSettings } from '../../settings/service.js';

function scopesOf(scope) {
  return scope === 'all' ? ['project', 'user'] : [scope === 'user' ? 'user' : 'project'];
}

// 每个来源当前有哪些 skill（apply 的输入）。来源目录缺失时给空列表而不是抛错——
// 勾选是持久化的，用户可能先取消订阅了目录，向导仍要能打开并提示「0 个」。
export async function collectSourceSkills(sources = []) {
  const out = [];
  for (const source of sources) {
    const root = await resolveSkillsRoot(source);
    const skills = await scanSkillsRoot(root, { source, realOnly: true }).catch(() => []);
    out.push({ source, root, skills: skills.map((s) => s.name) });
  }
  return out;
}

export async function planSync({ sources = [], platforms = [], scope = 'project', mode, dryRun = false } = {}) {
  const settings = await getSettings();
  const groups = await collectSourceSkills(sources);
  const skillCount = groups.reduce((n, g) => n + g.skills.length, 0);
  const scopes = scopesOf(scope);
  return {
    sources: groups.map((g) => ({ source: g.source, skills: g.skills.length })),
    platforms,
    scope,
    scopes,
    mode: mode || settings.skillSyncMode,
    skillCount,
    pairs: skillCount * platforms.length * scopes.length,
    dryRun,
  };
}

function replayCommand({ sources, platforms, scope }) {
  const parts = ['nx-rh', 'skill', 'hub', 'sync'];
  for (const s of sources) parts.push('--source', `"${s}"`);
  for (const p of platforms) parts.push('--platform', p);
  parts.push('--to', scope === 'user' ? 'user' : scope === 'all' ? 'all' : 'project');
  return parts.join(' ');
}

export async function applySync({
  sources = [], platforms = [], scope = 'project', project, mode, dryRun = false, onProgress,
} = {}) {
  const settings = await getSettings();
  const m = mode === 'copy' || mode === 'symlink' ? mode : settings.skillSyncMode;
  const groups = await collectSourceSkills(sources);
  const scopes = scopesOf(scope);

  const results = [];
  const blocked = [];
  const failures = [];
  // items 是「skill × 平台」粒度的清单：过程里逐条上报，完成后原样给前端/CLI 浏览。
  const items = [];
  const total = groups.reduce((n, g) => n + g.skills.length, 0) * platforms.length * scopes.length;
  const emit = (rec) => {
    items.push(rec);
    // 进度回调只做展示，不参与控制流；回调抛错不能影响同步本身。
    try { onProgress?.(rec, { done: items.length, total }); } catch { /* 忽略展示层异常 */ }
  };
  let applied = 0;
  let skipped = 0;
  let wouldChange = 0;

  for (const g of groups) {
    if (!g.skills.length) {
      results.push({ source: g.source, platform: '-', status: 'skipped', count: 0, migrated: 0, reason: '来源里没有 skill' });
      continue;
    }
    for (const sc of scopes) {
      for (const platform of platforms) {
        try {
          const r = await migrateSkill({
            names: g.skills,
            to: sc,
            platform,
            project,
            mode: m,
            // 跨源同名冲突时，用「当前这批勾选的来源」作准——这正是用户在向导里选的语义
            source: g.source,
            dryRun,
          });
          applied += r.migrated || 0;
          skipped += r.skipped || 0;
          wouldChange += r.wouldChange || 0;
          for (const b of r.blocked || []) {
            blocked.push({ ...b, source: g.source, scope: sc });
            emit({
              skill: b.name,
              platform: b.platform || platform,
              scope: b.scope || sc,
              status: 'blocked',
              target: b.dir || b.path || '',
              mode: m,
              reason: b.reason || '被冲突规则挡住',
            });
          }
          // 逐条结果：已存在 → skipped，dry-run → would，其余 ok
          for (const it of r.results || []) {
            const status = it.status !== 'ok' ? it.status : it.skipped ? 'skipped' : dryRun ? 'would' : 'ok';
            emit({
              skill: it.name,
              platform: it.platform || platform,
              scope: it.scope || sc,
              status,
              target: it.path || '',
              mode: it.mode || m,
              reason: it.reason || (it.degraded ? `软链失败，已降级为副本：${it.degradedReason || ''}` : ''),
            });
          }
          results.push({
            source: g.source,
            platform,
            scope: sc,
            status: r.status,
            count: r.count,
            migrated: r.migrated || 0,
            skipped: r.skipped || 0,
            wouldChange: r.wouldChange || 0,
            blocked: (r.blocked || []).length,
          });
        } catch (err) {
          // 单个平台失败（如平台 id 非法 / 目录不可写）不终止整批
          const reason = err?.message || String(err);
          failures.push({ source: g.source, platform, scope: sc, error: reason, code: err?.code });
          // 失败也要按 skill 粒度落进清单，否则「哪个 skill 没同步上」看不见
          for (const name of g.skills) {
            emit({ skill: name, platform, scope: sc, status: 'failed', target: '', mode: m, reason });
          }
        }
      }
    }
  }

  const counts = { ok: 0, skipped: 0, blocked: 0, failed: 0, would: 0 };
  for (const it of items) counts[it.status] = (counts[it.status] || 0) + 1;

  return {
    status: blocked.length || failures.length ? 'blocked' : 'ok',
    dryRun: !!dryRun,
    mode: m,
    scope,
    sources,
    platforms,
    scopes,
    total,
    counts,
    items,
    applied: dryRun ? 0 : applied,
    wouldApply: dryRun ? wouldChange : applied,
    wouldChange,
    skipped,
    blocked,
    failures,
    results,
    command: replayCommand({ sources, platforms, scope }),
  };
}
