// 路径与安全校验：项目里所有「东西放哪」都从这里取，不在别处拼字符串。
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { badInput } from './errors/index.js';
import { currentScope } from './als.js';
import type { SafeRelPath } from './brand.js';

// ---- 项目标识 ----
export const APP_NAME = 'nx-rh';
export const APP_TITLE = 'nx-rh';
export const APP_DESC =
  'npx-repo-hub — 本机仓库与 Agent Skill 的统一管理中枢：Web 面板与同构 CLI 共享同一 service 层';

// ---- 数据目录（用户主目录下，可用环境变量覆盖）----
export const APP_DIR = join(homedir(), '.nx-rh');
export const STORE_PATH = join(APP_DIR, 'store.json');

// 环境变量快照：每次写注册表之前自动落一份，可回滚。
export const ENV_SNAPSHOT_DIR = join(APP_DIR, 'env_snapshots');

// ---- 端口 ----
export const DEFAULT_PORT = 7800;

// 测试必须能指向临时目录，否则会写脏用户的真实数据。
export const STORE_ENV = 'NX_RH_STORE';

export function storePathFromEnv(): string {
  return process.env[STORE_ENV] || STORE_PATH;
}

// 远程拉取的暂存区：clone/下载先落这里，再把需要的 skill 取进「远程订阅」仓库。
export const REMOTE_SKILLS_DIR = join(APP_DIR, '.staging');

// 远程订阅仓库：唯一一个「装着外部 skill」的容器，落位 nx-rh 自己的领域目录。
export const REMOTE_HUB_DIR = join(APP_DIR, '远程订阅');

export function remoteSkillsDir(): string {
  return process.env.NX_RH_REMOTE_DIR || REMOTE_SKILLS_DIR;
}

export function remoteRepoDir(): string {
  return process.env.NX_RH_REMOTE_REPO_DIR || REMOTE_HUB_DIR;
}

export function envSnapshotDir(): string {
  return ENV_SNAPSHOT_DIR;
}

// ─── 启动目录（项目根）注入 ────────────────────────────────────────
// 优先级：ALS 作用域（面板切换的项目）> 显式 setStartupDir（serve <dir>）
//        > NX_RH_CWD 环境变量 > 进程 cwd。
let startupDir = '';

export function setStartupDir(dir: string | undefined): string {
  startupDir = dir ? resolve(String(dir)) : '';
  return startupDir;
}

export function startupDirPath(): string {
  return startupDir;
}

export function projectRoot(): string {
  const sc = currentScope();
  if (sc && sc.dir) return resolve(sc.dir);
  return startupDir || process.env.NX_RH_CWD || process.cwd();
}

// 作用域键：路径的跨平台归一形式。Windows 大小写不敏感，必须折叠。
export function cwdScope(dir?: string): string {
  const abs = resolve(dir || projectRoot());
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

// ---- 输入校验 ----
//
// 名称与路径分开校验：名称禁前导点（`.foo` 不像个名字），
// 路径允许（`.gitignore` 是完全正常的文件）。

export function assertSafeName(name: unknown, label = 'skill 名称'): string {
  if (!name || typeof name !== 'string' || /[\\/]/.test(name) || name.includes('..') || name.startsWith('.')) {
    throw badInput(`非法 ${label}: ${name}`);
  }
  return name;
}

// 校验通过即品牌类型 SafeRelPath：下游拿到它就知道路径已经过安全检查。
export function assertSafeRelPath(
  input: unknown,
  { label = '文件路径', allowSubdir = true }: { label?: string; allowSubdir?: boolean } = {},
): SafeRelPath {
  if (!input || typeof input !== 'string') throw badInput(label + '不能为空');
  if (/^([a-zA-Z]:|[\\/])/.test(input)) throw badInput(label + '必须是相对路径: ' + input);

  const segments = input.split(/[\\/]+/).filter((x) => x !== '' && x !== '.');
  if (!segments.length) throw badInput('非法 ' + label + ': ' + input);
  if (segments.includes('..')) throw badInput(label + '不得包含 ..: ' + input);
  if (!allowSubdir && segments.length > 1) {
    throw badInput(label + '不能包含路径分隔符: ' + input);
  }
  return segments.join('/') as SafeRelPath;
}
