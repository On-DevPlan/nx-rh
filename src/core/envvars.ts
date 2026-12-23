// 环境变量平台驱动：Windows 注册表里的**持久化**变量（用户级 HKCU\Environment、
// 系统级 HKLM\...\Session Manager\Environment）。改动会影响整台机器 / 当前用户，
// 因此本层只负责「怎么无损地读、怎么类型保真地写」，不做任何业务判断——
// 快照、dry-run、遮蔽分析都在 modules/env/service.ts。
//
// ─── 为什么是 PowerShell 而不是 reg.exe ────────────────────────────────
// reg.exe 的输出是控制台代码页编码、要按人读表格切分、写回时类型会静默降级
// （REG_EXPAND_SZ → REG_SZ，PATH 里的 %USERPROFILE% 从此不再展开）。
// PowerShell 一次调用就能拿回 {名字, 类型, 未展开原值} 的无损 JSON。
//
// ─── 注入防线是结构性的，不是转义 ──────────────────────────────────────
// **脚本文本里只有常量，任何数据都不参与拼接。** 写值先落 UTF-8 临时文件，
// 文件路径与变量名 / 类型 / scope 全部经 $env: 传入。
//
// ─── 错误分类不看本地化文案 ────────────────────────────────────────────
// 脚本把**异常类型名**作为 JSON 字段输出，Node 据此映射成 core/errors 的既有码。
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { blocked, external, badInput } from './errors/index.js';

export type EnvScope = 'user' | 'system';
export type EnvKind = 'String' | 'ExpandString';

export const SCOPES: readonly EnvScope[] = ['user', 'system'];

// 注册表位置。系统级那个是 .NET 里的长路径。
const REG: Record<EnvScope, { root: string; sub: string }> = {
  user: { root: '[Microsoft.Win32.Registry]::CurrentUser', sub: 'Environment' },
  system: {
    root: '[Microsoft.Win32.Registry]::LocalMachine',
    sub: 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
  },
};

// 可写的值类型。REG_EXPAND_SZ（ExpandString）必须原样保留。
export const KINDS: readonly EnvKind[] = ['String', 'ExpandString'];

export interface EnvItem {
  name: string;
  kind: string;
  value: string;
}

export interface ScopeRead {
  exists: boolean;
  values: EnvItem[];
}

export type ReadAllResult = Record<EnvScope, ScopeRead>;

export interface ProbeResult {
  supported: boolean;
  elevated: boolean;
  user?: string;
  writable: { user: boolean; system: boolean };
  reason?: string;
}

interface PsResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface Envelope {
  ok?: boolean;
  type?: string;
  message?: string;
  data?: unknown;
  [k: string]: unknown;
}

export function isSupported(): boolean {
  return process.platform === 'win32';
}

function assertScope(scope: string): EnvScope {
  if (scope !== 'user' && scope !== 'system') {
    throw badInput(`scope 只能是 user | system，收到: ${scope}`);
  }
  return scope;
}

// ─── 调用 PowerShell ───────────────────────────────────────────────────

const PS_TIMEOUT_MS = 30000;

function runPowerShell(script: string, extraEnv?: Record<string, string>): Promise<PsResult> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    let done = false;
    // 必须先声明再在 finish 里引用，赋值在 spawn 之后（见下方 timer = setTimeout）。
    // eslint-disable-next-line prefer-const -- 声明与赋值分离：finish 闭包要能提前引用它
    let timer: NodeJS.Timeout | undefined;
    const finish = (val: PsResult): void => {
      if (!done) {
        done = true;
        if (timer) clearTimeout(timer);
        resolve(val);
      }
    };
    try {
      child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true,
        env: { ...process.env, ...extraEnv },
      });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: String((e as Error)?.message || e) });
      return;
    }
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* 已退出 */
      }
      finish({ code: -1, stdout: '', stderr: `PowerShell 执行超时（>${PS_TIMEOUT_MS / 1000}s），已终止` });
    }, PS_TIMEOUT_MS);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on('data', (d: Buffer) => out.push(d));
    child.stderr?.on('data', (d: Buffer) => err.push(d));
    child.on('error', (e) => finish({ code: -1, stdout: '', stderr: String(e?.message || e) }));
    child.on('close', (code) =>
      finish({
        code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      }),
    );
  });
}

// 脚本约定：stdout 的最后一行是唯一的 JSON 信封 {"ok":bool,...}。
export function parseEnvelope(stdout: string): Envelope | null {
  const lines = String(stdout || '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i]!.trim();
    if (!t.startsWith('{')) continue;
    try {
      return JSON.parse(t) as Envelope;
    } catch {
      // 该行不是完整 JSON，继续往前找
    }
  }
  return null;
}

// ─── PowerShell 输出的归一化 ───────────────────────────────────────────
// PowerShell 5.1 的 ConvertTo-Json 对单元素数组会退化成裸对象、对空数组输出空串。
export function normalizeItems(v: unknown): EnvItem[] {
  if (v === null || v === undefined || v === '') return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { name?: unknown }).name === 'string')
    .map((x) => ({
      name: String(x.name),
      kind: KINDS.includes(x.kind as EnvKind) ? String(x.kind) : String(x.kind || 'String'),
      value: x.value === null || x.value === undefined ? '' : String(x.value),
    }));
}

export function normalizeReadData(data: unknown): ReadAllResult {
  const d = (data || {}) as Record<string, { exists?: boolean; values?: unknown }>;
  const out = {} as ReadAllResult;
  for (const scope of SCOPES) {
    const s = d[scope] || {};
    out[scope] = { exists: s.exists !== false, values: normalizeItems(s.values) };
  }
  return out;
}

// ─── 错误分类：异常类型名 → core/errors 的既有码 ────────────────────
export function classifyDriverError(typeName?: string, detail?: string): Error {
  const t = String(typeName || '');
  if (t === 'UnauthorizedAccessException' || t === 'SecurityException') {
    return blocked(
      '需要管理员权限：写系统级环境变量要求 nx-rh 以管理员身份运行' +
        '（可用 nx-rh --admin env set ... 临时提权，或 nx-rh serve --admin 启动管理员面板；用户级不受影响，用 --scope user 即可）',
    );
  }
  if (t === 'ItemNotFoundException' || t === 'NullReferenceException') {
    return blocked('注册表键不存在或不可访问：' + (detail || ''));
  }
  return external('注册表操作失败' + (t ? `（${t}）` : '') + (detail ? ': ' + detail : ''));
}

// 非 win32：不假装支持。
function posixDriver(): never {
  throw blocked(
    `环境变量模块目前只支持 Windows（当前平台: ${process.platform}）。` +
      'macOS 的 launchctl 与 Linux 的 shell rc 语义差异很大，留待后续单独实现。',
  );
}

const jsonEnvelope = (objExpr: string): string =>
  `ConvertTo-Json -InputObject (${objExpr}) -Compress -Depth 6`;

const CATCH_BLOCK = (fields = ''): string => `
} catch {
  $e = $_.Exception
  while ($e.InnerException -ne $null) { $e = $e.InnerException }
  ${jsonEnvelope(`[pscustomobject]@{ ok=$false; type=$e.GetType().Name; message=[string]$e.Message${fields} }`)}
}`;

// ─── 探测能力 ──────────────────────────────────────────────────────────

const PROBE_SCRIPT = `
$ErrorActionPreference='Stop'
try {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  ${jsonEnvelope(
    '[pscustomobject]@{ ok=$true; ' +
      'elevated=$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); ' +
      'user=$id.Name }',
  )}
${CATCH_BLOCK()}
`;

export async function probe(): Promise<ProbeResult> {
  if (!isSupported()) {
    return { supported: false, elevated: false, writable: { user: false, system: false } };
  }
  const r = await runPowerShell(PROBE_SCRIPT);
  const env = parseEnvelope(r.stdout);
  if (!env || !env.ok) {
    return {
      supported: false,
      elevated: false,
      writable: { user: false, system: false },
      reason: env ? classifyDriverError(env.type).message : 'PowerShell 不可用或调用失败',
    };
  }
  return {
    supported: true,
    elevated: env.elevated === true,
    user: String(env.user || ''),
    writable: { user: true, system: env.elevated === true },
  };
}

// ─── 读取：一次调用拿回两个 scope ──────────────────────────────────────

const READ_SCRIPT = `
$ErrorActionPreference='Stop'
function Read-NxRhScope([Microsoft.Win32.RegistryKey]$root, [string]$sub) {
  $k = $root.OpenSubKey($sub, $false)
  if ($k -eq $null) { return [pscustomobject]@{ exists=$false; values=@() } }
  $items = @()
  foreach ($n in $k.GetValueNames()) {
    $raw = $k.GetValue($n, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    $val = [string]$raw
    if ($raw -is [byte[]]) { $val = [Convert]::ToBase64String($raw) }
    $items += [pscustomobject]@{ name=$n; kind=$k.GetValueKind($n).ToString(); value=$val }
  }
  $k.Close()
  return [pscustomobject]@{ exists=$true; values=$items }
}
try {
  $u = Read-NxRhScope ([Microsoft.Win32.Registry]::CurrentUser) 'Environment'
  $s = Read-NxRhScope ([Microsoft.Win32.Registry]::LocalMachine) 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'
  $result = [pscustomobject]@{ user=$u; system=$s }
  ${jsonEnvelope('[pscustomobject]@{ ok=$true; data=$result }')}
${CATCH_BLOCK()}
`;

export async function readAll(): Promise<ReadAllResult> {
  if (!isSupported()) posixDriver();
  const r = await runPowerShell(READ_SCRIPT);
  const env = parseEnvelope(r.stdout);
  if (!env) {
    throw external('PowerShell 未返回可解析的结果：' + (r.stderr.trim().slice(0, 200) || `退出码 ${r.code}`));
  }
  if (!env.ok) throw classifyDriverError(env.type, env.message);
  return normalizeReadData(env.data);
}

// ─── 广播 WM_SETTINGCHANGE ─────────────────────────────────────────────
const NOTIFY_BLOCK = `
$notified = $false
try {
  Add-Type -Namespace NxRh -Name Native -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Auto, SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);'
  $hr = [IntPtr]::Zero
  $null = [NxRh.Native]::SendMessageTimeout([IntPtr]0xffff, 0x001A, [IntPtr]::Zero, 'Environment', 2, 5000, [ref]$hr)
  $notified = $true
} catch { }
`;

// ─── 写入 / 删除 ───────────────────────────────────────────────────────

function writeScript(scope: EnvScope, notify: boolean): string {
  const { root, sub } = REG[assertScope(scope)];
  return `
$ErrorActionPreference='Stop'
try {
  $k = ${root}.OpenSubKey('${sub}', $true)
  if ($k -eq $null) { throw (New-Object System.Management.Automation.ItemNotFoundException('key')) }
  $enc = New-Object System.Text.UTF8Encoding($false)
  $v = [IO.File]::ReadAllText($env:NX_RH_VALUE_FILE, $enc)
  # 显式带 kind —— 省略它会把 REG_EXPAND_SZ 静默降级成 REG_SZ
  $kind = [Microsoft.Win32.RegistryValueKind]$env:NX_RH_KIND
  $k.SetValue($env:NX_RH_NAME, $v, $kind)
  $k.Close()
  ${notify ? NOTIFY_BLOCK : '$notified = $false'}
  ${jsonEnvelope('[pscustomobject]@{ ok=$true; notified=$notified }')}
${CATCH_BLOCK()}
`;
}

function deleteScript(scope: EnvScope, notify: boolean): string {
  const { root, sub } = REG[assertScope(scope)];
  return `
$ErrorActionPreference='Stop'
try {
  $k = ${root}.OpenSubKey('${sub}', $true)
  if ($k -eq $null) { throw (New-Object System.Management.Automation.ItemNotFoundException('key')) }
  $k.DeleteValue($env:NX_RH_NAME, $true)
  $k.Close()
  ${notify ? NOTIFY_BLOCK : '$notified = $false'}
  ${jsonEnvelope('[pscustomobject]@{ ok=$true; notified=$notified }')}
${CATCH_BLOCK()}
`;
}

async function withValueFile<T>(value: unknown, fn: (file: string) => Promise<T>): Promise<T> {
  const file = join(tmpdir(), `nx-rh-env-${randomBytes(8).toString('hex')}.txt`);
  await fsp.writeFile(file, String(value), 'utf8');
  try {
    return await fn(file);
  } finally {
    await fsp.rm(file, { force: true }).catch(() => {});
  }
}

export async function writeValue(
  scope: string,
  name: string,
  value: unknown,
  kind: string,
  { notify = true }: { notify?: boolean } = {},
): Promise<{ notified: boolean }> {
  if (!isSupported()) posixDriver();
  const sc = assertScope(scope);
  if (!name) throw badInput('变量名不能为空');
  if (!KINDS.includes(kind as EnvKind)) throw badInput(`kind 只能是 ${KINDS.join(' | ')}，收到: ${kind}`);
  if (String(value).length > 32767) {
    throw badInput(`值超过注册表字符串上限（32767 字符），实际 ${String(value).length}`);
  }
  return withValueFile(value, async (file) => {
    const r = await runPowerShell(writeScript(sc, notify), {
      NX_RH_NAME: String(name),
      NX_RH_KIND: kind,
      NX_RH_VALUE_FILE: file,
    });
    const env = parseEnvelope(r.stdout);
    if (!env) {
      throw external('PowerShell 未返回可解析的结果：' + (r.stderr.trim().slice(0, 200) || `退出码 ${r.code}`));
    }
    if (!env.ok) throw classifyDriverError(env.type, env.message);
    return { notified: env.notified === true };
  });
}

export async function deleteValue(
  scope: string,
  name: string,
  { notify = true }: { notify?: boolean } = {},
): Promise<{ notified: boolean }> {
  if (!isSupported()) posixDriver();
  const sc = assertScope(scope);
  if (!name) throw badInput('变量名不能为空');
  const r = await runPowerShell(deleteScript(sc, notify), { NX_RH_NAME: String(name) });
  const env = parseEnvelope(r.stdout);
  if (!env) {
    throw external('PowerShell 未返回可解析的结果：' + (r.stderr.trim().slice(0, 200) || `退出码 ${r.code}`));
  }
  if (!env.ok) throw classifyDriverError(env.type, env.message);
  return { notified: env.notified === true };
}
