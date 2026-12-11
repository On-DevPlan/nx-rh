// JSON 存储：用户目录下的单一数据文件，Web 表单与 agent CLI 共同读写。
// 设计要点（参考 json-server 的 lowdb 观察者思路，但零依赖实现）：
// - 原子写（临时文件 + rename），进程中断不会损坏数据
// - 进程内缓存 + mtime 失效检测：外部进程（如 CLI）改写后，Web 服务侧能立刻看到
// - 自己写入后主动刷新缓存 mtime，避免"自己触发自己重读"
import fsp from 'node:fs/promises';
import { dirname } from 'node:path';
import { storePathFromEnv } from './paths.js';

// settings 里按数组维护的键（写入时统一归一化）
const ARRAY_SETTINGS = ['platforms', 'skillHubSources', 'skillProjectCandidates'];

const EMPTY = () => ({
  version: 2,
  settings: {
    skillHubPath: '', // 当前主订阅源（Skill Hub 仓库根）
    skillSyncMode: 'symlink', // 'symlink' | 'copy'（迁移默认形态）
    platforms: ['claude-code'], // 默认只启用 claude-code；其余平台在「平台范围」里按需开（首个即默认平台）
    defaultPlatform: 'claude-code', // 迁移时未指定平台则用它
    skillHubSources: [], // 订阅源目录（可多个、可重叠）
    skillProjectCandidates: [], // 项目目录候选（下拉多选项）
  },
  // 仓库登记（repos）与仓库看板（boards）已于 2026-10-23 迁到 nx-kv
  // （远程清单 topic=goal 的 #72）：仓库登记是本机事实，它的价值是给
  // 「本地任务管理」当上下文，所以它跟着任务走。nx-kv 侧落在 ~/.nx-kv/repos.json，
  // 命令是 `nx-kv repo ...` / `nx-kv board ...`。
  // worktrees 模块的状态：按主仓库的 cwdScope 分桶，
  // 只存 git 不知道的东西（扩展文件登记 + 模块配置）；工作树清单本身以 git 为准。
  worktreeState: {},
  // 「最近项目」：全局跨作用域的一份列表（最多 20 条，最近在前）。
  // 与按 cwd 隔离的桶并存——切项目的入口数据源就是它。
  recents: [],
  // 远程订阅仓库元数据：{ dir, skills: { [skill名]: { spec, url, ref, hash, importedAt, updatedAt } } }。
  // hash 就是这个 skill 的「版本」，importedAt/updatedAt 是「何时导入/更新」。
  //
  // folderHash 是**上游**指纹（git 源 = 40 位目录 tree SHA），hash 是**本地副本**
  // 指纹（md5）——两个「版本」分工不同：hash 判定本地实体要不要换，folderHash
  // 判定上游有没有变（见 modules/skills/svc/version.js）。
  // commits 缓存各上游最近一次已知 commit，让版本检查走 ls-remote 快路径。
  // lastCheck 是上次检查的结论摘要，面板的「待更新」徽标读它，不必每次联网。
  remoteRepo: { dir: '', skills: {}, commits: {}, lastCheck: null },
  // 订阅源快照（skill hub refresh 的对比基准）：sourcePath → { skills: {名: 指纹}, scannedAt }。
  // 本地源在用户 git pull 之后跑 refresh 看上游改了什么；不越「不管 git」的边界。
  sourceSnapshots: {},
  // 交互向导的持久化配置：wizardId → { sources[], platforms[], scope, query, lastAppliedAt, lastApply }。
  // 刻意不含 step：每次进入都从第 1 步开始，勾选原样作为默认值；lastApply 只用于结果回看。
  // 会话（内存）不做持久化——它随时可以重建；真正跨进程/跨端要留的是「用户勾了什么」。
  wizards: {},
});

let cache = null;
let cacheMtime = -1;

export function newId(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export async function loadStore(explicitPath) {
  const p = explicitPath || storePathFromEnv();
  try {
    const st = await fsp.stat(p);
    if (cache && cacheMtime === st.mtimeMs) return cache;
    const raw = await fsp.readFile(p, 'utf8');
    const data = JSON.parse(raw);
    cache = normalize(data);
    cacheMtime = st.mtimeMs;
    // 旧模型（每个远程规格各建一个源）的登记在 normalize 里被摘掉了——
    // 顺手把清理结果落盘，否则磁盘上会一直留着那个悬空源。
    if (hasLegacyRemoteSource(data)) {
      await saveStore(cache, explicitPath);
    }
    return cache;
  } catch {
    // 文件不存在或损坏：返回空结构（首次运行 / 允许外部修复后恢复）
    cache = normalize(null);
    cacheMtime = -1;
    return cache;
  }
}

// 磁盘上的 store 里是否还有旧模型的远程源登记
function hasLegacyRemoteSource(data) {
  const list = data?.settings?.skillHubSources;
  return Array.isArray(list) && list.some((p) => /[\\/]remote-skills[\\/]/i.test(String(p)));
}

export async function saveStore(next, explicitPath) {
  const p = explicitPath || storePathFromEnv();
  const data = normalize(next);
  await fsp.mkdir(dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fsp.rename(tmp, p);
  cache = data;
  try {
    cacheMtime = (await fsp.stat(p)).mtimeMs;
  } catch {
    cacheMtime = -1;
  }
  return data;
}

// 读-改-写事务：fn 直接修改传入的深拷贝 store；fn 抛错则不落盘
export async function mutateStore(fn, explicitPath) {
  const cur = structuredClone(await loadStore(explicitPath));
  const result = fn(cur);
  await saveStore(cur, explicitPath);
  return result === undefined ? cur : result;
}

function toArray(v) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean);
  return [];
}

function normalize(data) {
  const base = EMPTY();
  if (!data || typeof data !== 'object') return base;
  base.version = data.version ?? 2;
  const s = { ...base.settings, ...(data.settings || {}) };

  // 旧键回填：0.9.x 及更早用 skillCentralPath / skillCentralCandidates 表达「唯一中心仓库」。
  // 新模型是「订阅源列表」，语义可直接平移，迁移后旧键不再保留，避免两套并存。
  if (!s.skillHubPath && data.settings?.skillCentralPath) s.skillHubPath = data.settings.skillCentralPath;
  if (!Array.isArray(s.skillHubSources) || !s.skillHubSources.length) {
    const legacy = data.settings?.skillCentralCandidates;
    if (Array.isArray(legacy) && legacy.length) s.skillHubSources = legacy;
  }
  delete s.skillCentralPath;
  delete s.skillCentralCandidates;

  base.settings = s;
  for (const key of ARRAY_SETTINGS) {
    base.settings[key] = toArray(base.settings[key]);
  }
  // repos / boards 已迁到 nx-kv（2026-10-23），这里不再保留它们的字段。
  base.worktreeState =
    data.worktreeState && typeof data.worktreeState === 'object' ? data.worktreeState : {};
  base.recents = Array.isArray(data.recents) ? data.recents : [];
  // 「每个远程规格各建一个源」的旧模型（0.18 前的开发期形态）已废弃：
  // 远程内容统一进固定名的「远程订阅」仓库。旧登记自动摘掉，避免留下悬空源。
  const legacy = base.settings.skillHubSources.filter((p) => /[\\/]remote-skills[\\/]/i.test(p));
  if (legacy.length) {
    base.settings.skillHubSources = base.settings.skillHubSources.filter(
      (p) => !/[\\/]remote-skills[\\/]/i.test(p)
    );
    if (base.settings.skillHubPath && legacy.some((p) => p.toLowerCase() === base.settings.skillHubPath.toLowerCase())) {
      base.settings.skillHubPath = '';
    }
  }
  base.remoteRepo =
    // 键迁移：开发期叫 remoteHub（loop-5 第 1 轮统一命名改 remoteRepo），
    // 老用户的台账不能因为改名丢——remoteRepo 缺位时从 remoteHub 平移。
    data.remoteRepo && typeof data.remoteRepo === 'object'
      ? {
          dir: String(data.remoteRepo.dir || ''),
          skills: data.remoteRepo.skills && typeof data.remoteRepo.skills === 'object' ? data.remoteRepo.skills : {},
          commits: data.remoteRepo.commits && typeof data.remoteRepo.commits === 'object' ? data.remoteRepo.commits : {},
          lastCheck: data.remoteRepo.lastCheck && typeof data.remoteRepo.lastCheck === 'object' ? data.remoteRepo.lastCheck : null,
        }
      : data.remoteHub && typeof data.remoteHub === 'object' && data.remoteHub.skills
        ? {
            dir: String(data.remoteHub.dir || ''),
            skills: typeof data.remoteHub.skills === 'object' ? data.remoteHub.skills : {},
            commits: {},
            lastCheck: null,
          }
        : { dir: '', skills: {}, commits: {}, lastCheck: null };
  base.sourceSnapshots =
    data.sourceSnapshots && typeof data.sourceSnapshots === 'object' ? data.sourceSnapshots : {};
  base.wizards = normalizeWizards(data.wizards);
  return base;
}

// 向导只持久化「勾选与作用域」这类配置，**不持久化进度**（step）：
// 每次进入都从第 1 步重新走，之前勾过的项作为默认已勾选项出现。
// lastApply 是上一次 apply 的结果快照，供下次进入回看（不进会话，也不影响勾选）。
// 磁盘上的脏数据不该让面板/CLI 一起炸——读回一个「空向导」比崩溃好。
function normalizeWizards(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue;
    out[id] = {
      sources: toArray(v.sources),
      platforms: toArray(v.platforms),
      scope: v.scope === 'user' ? 'user' : 'project',
      query: typeof v.query === 'string' ? v.query : '',
      lastAppliedAt: typeof v.lastAppliedAt === 'string' ? v.lastAppliedAt : null,
      lastApply: normalizeLastApply(v.lastApply),
    };
  }
  return out;
}

// 上次 apply 的结果快照：只收已知字段，items 限长（避免 store 被一次大同步撑爆）。
const LAST_APPLY_ITEMS_MAX = 300;
const APPLY_STATUS = new Set(['ok', 'skipped', 'blocked', 'failed', 'would']);

function normalizeLastApply(v) {
  if (!v || typeof v !== 'object') return null;
  const s = (x) => (typeof x === 'string' ? x : '');
  const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const c = v.counts && typeof v.counts === 'object' ? v.counts : {};
  return {
    at: s(v.at) || null,
    status: v.status === 'ok' ? 'ok' : 'blocked',
    dryRun: v.dryRun === true,
    counts: { ok: n(c.ok), skipped: n(c.skipped), blocked: n(c.blocked), failed: n(c.failed), would: n(c.would) },
    items: Array.isArray(v.items)
      ? v.items.slice(0, LAST_APPLY_ITEMS_MAX).map((it) => ({
          skill: s(it?.skill),
          platform: s(it?.platform),
          scope: s(it?.scope),
          status: APPLY_STATUS.has(it?.status) ? it.status : 'failed',
          target: s(it?.target),
          reason: s(it?.reason),
          mode: s(it?.mode),
        }))
      : [],
  };
}

export { ARRAY_SETTINGS };
