// JSON 存储：用户目录下的单一数据文件，Web 表单与 agent CLI 共同读写。
//
// 设计要点：
// - 原子写（临时文件 + rename），进程中断不会损坏数据
// - 进程内缓存 + mtime 失效检测：外部进程（如 CLI）改写后，Web 服务侧能立刻看到
// - 自己写入后主动刷新缓存 mtime，避免「自己触发自己重读」
// - 写入成功即 publish 变更通知（core/events.ts），面板 SSE 据此自动刷新
import fsp from 'node:fs/promises';
import { dirname } from 'node:path';
import { storePathFromEnv } from './paths.js';
import { publish } from './events.js';

// settings 里按数组维护的键（写入时统一归一化）
export const ARRAY_SETTINGS = ['platforms', 'skillHubSources', 'skillProjectCandidates'] as const;

/** 面板与 CLI 共享的设置项。 */
export interface Settings {
  /** 当前主订阅源（Skill Hub 仓库根） */
  skillHubPath: string;
  /** 迁移默认形态：symlink | copy */
  skillSyncMode: string;
  /** 启用中的平台（首个即默认平台） */
  platforms: string[];
  defaultPlatform: string;
  /** 订阅源目录（可多个、可重叠） */
  skillHubSources: string[];
  /** 项目目录候选（面板下拉多选项） */
  skillProjectCandidates: string[];
  /** 色彩主题：light / dark / auto */
  theme: string;
  [k: string]: unknown;
}

/** 「最近项目」条目（全局跨作用域）。 */
export interface RecentEntry {
  scope: string;
  path: string;
  lastUsedAt: string;
}

/** 远程订阅仓库元数据。 */
export interface RemoteRepoState {
  dir: string;
  skills: Record<string, RemoteSkillMeta>;
  commits: Record<string, unknown>;
  lastCheck: unknown;
}

export interface RemoteSkillMeta {
  spec?: string;
  url?: string;
  ref?: string;
  hash?: string;
  folderHash?: string;
  importedAt?: string;
  updatedAt?: string;
  [k: string]: unknown;
}

export interface StoreState {
  version: number;
  settings: Settings;
  /** 「最近项目」：全局跨作用域的一份列表（最多 20 条，最近在前）。 */
  recents: RecentEntry[];
  remoteRepo: RemoteRepoState;
  /** 订阅源快照（skill hub refresh 的对比基准）：sourcePath → 指纹表。 */
  sourceSnapshots: Record<string, { skills: Record<string, string>; scannedAt: string }>;
  /** MCP 调试台的服务器配置（与各家客户端通用的 mcpServers 形状一致）。 */
  mcpConfig?: { mcpServers: Record<string, any> };
  [k: string]: unknown;
}

export function initialState(): StoreState {
  return {
    version: 2,
    settings: {
      skillHubPath: '',
      skillSyncMode: 'symlink',
      platforms: ['claude-code'],
      defaultPlatform: 'claude-code',
      skillHubSources: [],
      skillProjectCandidates: [],
      theme: 'light',
    },
    // 仓库登记与仓库看板已于 2026-10-23 迁到 nx-kv（远程清单 topic=goal 的 #72）。
    // 工作树模块已删除（v0.20 迁移），store 里不再有 worktreeState / wizards。
    recents: [],
    remoteRepo: { dir: '', skills: {}, commits: {}, lastCheck: null },
    sourceSnapshots: {},
    mcpConfig: { mcpServers: {} },
  };
}

export function newId(prefix: string): string {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// 归一化：以 initialState() 为底，把已有数据合并上去。
// 新增字段自动获得默认值，因此**不需要迁移脚本**——老 store.json 缺的键会在这里补齐。
export function normalize(data: unknown): StoreState {
  const base = initialState();
  if (!data || typeof data !== 'object') return base;
  const d = data as Record<string, unknown>;

  base.version = typeof d.version === 'number' ? d.version : base.version;
  if (d.settings && typeof d.settings === 'object') {
    base.settings = { ...base.settings, ...((d.settings as Record<string, unknown>) || {}) };
  }

  for (const [k, v] of Object.entries(d)) {
    if (k === 'version' || k === 'settings') continue;
    if (Array.isArray(v)) {
      base[k] = v;
    } else if (v && typeof v === 'object') {
      const existing = base[k];
      base[k] = { ...((existing as object) || {}), ...(v as object) };
    } else {
      base[k] = v;
    }
  }
  return base;
}

/**
 * JSON 存储的面向对象封装。
 *
 * 实例即边界：cache / cacheMtime 是私有状态，外部只能经由方法触达；
 * 默认导出的 store 是全项目共享的单例（与 storePathFromEnv 的环境变量约定配套）。
 */
export class JsonStore {
  private cache: StoreState | null = null;
  private cacheMtime = -1;

  /** 读存储。文件不存在或损坏时返回空结构（首次运行 / 允许外部修复后恢复）。 */
  async load(explicitPath?: string): Promise<StoreState> {
    const p = explicitPath || storePathFromEnv();
    try {
      const st = await fsp.stat(p);
      if (this.cache && this.cacheMtime === st.mtimeMs) return this.cache;
      const raw = await fsp.readFile(p, 'utf8');
      this.cache = normalize(JSON.parse(raw));
      this.cacheMtime = st.mtimeMs;
      return this.cache;
    } catch {
      this.cache = normalize(null);
      this.cacheMtime = -1;
      return this.cache;
    }
  }

  /** 原子写：先写临时文件再改名，进程中断不会留下半个文件。 */
  async save(next: StoreState, explicitPath?: string, topic = 'store'): Promise<StoreState> {
    const p = explicitPath || storePathFromEnv();
    const data = normalize(next);
    await fsp.mkdir(dirname(p), { recursive: true });
    const tmp = p + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fsp.rename(tmp, p);
    this.cache = data;
    try {
      this.cacheMtime = (await fsp.stat(p)).mtimeMs;
    } catch {
      this.cacheMtime = -1;
    }
    publish(topic);
    return data;
  }

  /** 读-改-写事务：fn 直接修改传入的深拷贝 store；fn 抛错则不落盘。 */
  async mutate<T>(fn: (s: StoreState) => T, explicitPath?: string, topic = 'store'): Promise<T | StoreState> {
    const cur = structuredClone(await this.load(explicitPath));
    const result = fn(cur);
    await this.save(cur, explicitPath, topic);
    return result === undefined ? cur : result;
  }

  /** 测试与调试用：清掉进程内缓存，强制下次重读 */
  clearCache(): void {
    this.cache = null;
    this.cacheMtime = -1;
  }
}

/** 全项目共享的存储单例。业务服务经容器注入使用它。 */
export const store = new JsonStore();
