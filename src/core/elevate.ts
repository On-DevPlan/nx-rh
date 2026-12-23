// Windows 提权（UAC）：让 nx-rh 以管理员身份启动 / 执行。
//
// 进程无法自行「获得」管理员权限——唯一诚实的路径是弹 UAC 让用户确认，
// 由 ShellExecute 的 runas 动词拉起一个带完整令牌的新进程。本模块只做这一件事：
// 写一个临时启动器 → 通过 PowerShell Start-Process -Verb RunAs 提着跑它。
//
// 两种形态：
//   relay  —— 一次性命令（env set / env list 等）：提权后的子进程 stdout/stderr
//             写到临时文件，父进程等它跑完后原样打印并沿用退出码——`--json`
//             的输出因此仍是合法 JSON，agent 照常消费。
//   window —— 长驻（serve）：开一个新的管理员控制台窗口，父进程立刻返回；
//             新窗口里有面板地址，Ctrl+C 能正常停。
//
// 注入防线与 core/envvars.ts 同款：PowerShell 脚本只有常量，路径/参数/环境变量
// 一律经 $env: 传递；启动器内容由 JSON.stringify 生成，不拼 shell 字符串。
import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { blocked, external } from './errors/index.js';
import { isEnvTruthy } from './serve-port.js';

export const ADMIN_FLAG = '--admin';
export const ADMIN_ENV = 'NX_RH_ADMIN';

export type ElevateMode = 'relay' | 'window';

export interface ElevateProbe {
  supported: boolean;
  elevated: boolean;
  user?: string;
  error?: string;
}

export interface LauncherSpec {
  mode: ElevateMode;
  node: string;
  bin: string;
  argv: string[];
  cwd: string;
  env: Record<string, string>;
  dir: string;
  stdoutFile?: string;
  stderrFile?: string;
  exitFile?: string;
}

export interface ElevateOutcome {
  already: boolean;
  mode: ElevateMode;
  exitCode?: number;
  stdout?: string;
  stderr?: string;
  pid?: number;
}

export interface ElevateOptions {
  /** 提权后执行的 nx-rh argv（不含 --admin）。 */
  argv: string[];
  cwd?: string;
  mode?: ElevateMode;
  platform?: string;
  node?: string;
  bin?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

const PS_TIMEOUT_MS = 20000;
// UAC 提示需要人来点；一次性命令也可能跑一会儿，给足 10 分钟。
const ELEVATE_TIMEOUT_MS = 10 * 60 * 1000;

// ─── 参数判定 ─────────────────────────────────────────────────────────

/** 是否要求提权：显式 `--admin`，或环境变量 NX_RH_ADMIN=1（可持久化到快捷方式/系统环境）。 */
export function adminRequested(flag: boolean, env: Record<string, string | undefined> = process.env): boolean {
  return flag || isEnvTruthy(env[ADMIN_ENV]);
}

/** 是否支持提权（当前仅 Windows）。 */
export function elevateSupported(platform: string = process.platform): boolean {
  return platform === 'win32';
}

// 提权后的进程拿到的是新登录令牌的环境，父进程改过的环境变量不会自动继承；
// 只转发 nx-rh 自己的开关（NX_RH_* / NX_SERVE_NO_OPEN / 颜色开关），不把整份
// 环境（可能含密钥）落进临时文件。NX_RH_ADMIN 本身不转发——子进程已经提权了。
const FORWARD_ENV_EXACT = ['NX_SERVE_NO_OPEN', 'NO_COLOR', 'FORCE_COLOR'];

export function forwardedEnv(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined || k === ADMIN_ENV) continue;
    if (k.startsWith('NX_RH_') || FORWARD_ENV_EXACT.includes(k)) out[k] = v;
  }
  return out;
}

// serve 的端口：从 --port / --port= 里取；拿不准就用默认端口。
export function servePortFromArgv(argv: readonly string[], defaultPort = 7800): number {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--') break;
    let raw: string | undefined;
    if (a === '--port') raw = argv[i + 1];
    else if (a.startsWith('--port=')) raw = a.slice('--port='.length);
    if (raw === undefined) continue;
    const n = Number(raw);
    if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  }
  return defaultPort;
}

// ─── PowerShell 常量脚本（无数据拼接）──────────────────────────────────

const PROBE_SCRIPT = `
$ErrorActionPreference='Stop'
try {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $p = New-Object Security.Principal.WindowsPrincipal($id)
  ConvertTo-Json -InputObject ([pscustomobject]@{ ok=$true; elevated=$p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); user=$id.Name }) -Compress
} catch {
  $e = $_.Exception
  while ($e.InnerException -ne $null) { $e = $e.InnerException }
  ConvertTo-Json -InputObject ([pscustomobject]@{ ok=$false; type=$e.GetType().Name; message=[string]$e.Message }) -Compress
}
`;

const ELEVATE_SCRIPT = `
$ErrorActionPreference='Stop'
try {
  $argList = @('"' + $env:NX_RH_ELEV_SCRIPT + '"')
  $common = @{
    FilePath = $env:NX_RH_ELEV_NODE
    ArgumentList = $argList
    WorkingDirectory = $env:NX_RH_ELEV_CWD
    Verb = 'RunAs'
    PassThru = $true
  }
  if ($env:NX_RH_ELEV_WAIT -eq '1') {
    $common['Wait'] = $true
    $common['WindowStyle'] = 'Hidden'
    $p = Start-Process @common
    ConvertTo-Json -InputObject ([pscustomobject]@{ ok=$true; exitCode=$p.ExitCode }) -Compress
  } else {
    $p = Start-Process @common
    ConvertTo-Json -InputObject ([pscustomobject]@{ ok=$true; pid=$p.Id }) -Compress
  }
} catch {
  $e = $_.Exception
  while ($e.InnerException -ne $null) { $e = $e.InnerException }
  $hr = 0
  try { $hr = [int]$e.HResult } catch { }
  ConvertTo-Json -InputObject ([pscustomobject]@{ ok=$false; type=$e.GetType().Name; message=[string]$e.Message; hresult=$hr }) -Compress
}
`;

// ─── 输出解析与错误分类 ───────────────────────────────────────────────

export interface ElevateEnvelope {
  ok?: boolean;
  elevated?: boolean;
  user?: string;
  exitCode?: number;
  pid?: number;
  type?: string;
  message?: string;
  hresult?: number;
  [k: string]: unknown;
}

/** PowerShell 输出的最后一行是唯一的 JSON 信封；往前找第一行可解析的。 */
export function parseEnvelope(stdout: string): ElevateEnvelope | null {
  const lines = String(stdout || '').split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i]!.trim();
    if (!t.startsWith('{')) continue;
    try {
      return JSON.parse(t) as ElevateEnvelope;
    } catch {
      // 该行不是完整 JSON，继续往前找
    }
  }
  return null;
}

/** 错误 1223 = ERROR_CANCELLED：用户点了 UAC 的「否」。按码判定，不看本地化文案。 */
export function classifyElevationError(p: ElevateEnvelope): Error {
  const message = String(p.message ?? '').trim();
  const hr = Number(p.hresult ?? 0);
  if (hr === 1223 || /cancel|取消|denied|拒绝/i.test(message)) {
    return blocked(`UAC 提权被取消或未通过：未以管理员身份运行${message ? `（${message}）` : ''}`);
  }
  return external(`UAC 提权失败${p.type ? `（${p.type}）` : ''}${message ? ': ' + message : ''}`);
}

interface PsResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function runPowerShell(
  script: string,
  extraEnv: Record<string, string>,
  timeoutMs: number,
): Promise<PsResult> {
  return new Promise((resolve) => {
    let done = false;
    // 必须先声明再在 finish 里引用，赋值在 spawn 之后（见下方 timer = setTimeout）。
    // eslint-disable-next-line prefer-const -- 声明与赋值分离：finish 闭包要能提前引用它
    let timer: NodeJS.Timeout | undefined;
    const finish = (val: PsResult): void => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(val);
    };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
        windowsHide: true,
        env: { ...process.env, ...extraEnv },
      });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: String((e as Error)?.message || e), timedOut: false });
      return;
    }
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* 已退出 */
      }
      finish({ code: -1, stdout: '', stderr: `PowerShell 执行超时（>${Math.round(timeoutMs / 1000)}s）`, timedOut: true });
    }, timeoutMs);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on('data', (d: Buffer) => out.push(d));
    child.stderr?.on('data', (d: Buffer) => err.push(d));
    child.on('error', (e) => finish({ code: -1, stdout: '', stderr: String(e?.message || e), timedOut: false }));
    child.on('close', (code) =>
      finish({
        code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        timedOut: false,
      }),
    );
  });
}

// ─── 探测当前是否已提权 ───────────────────────────────────────────────

export async function probeElevated(
  platform: string = process.platform,
  timeoutMs = PS_TIMEOUT_MS,
): Promise<ElevateProbe> {
  if (!elevateSupported(platform)) {
    return { supported: false, elevated: false, error: `以管理员身份运行仅支持 Windows（当前平台: ${platform}）` };
  }
  const r = await runPowerShell(PROBE_SCRIPT, {}, timeoutMs);
  const env = parseEnvelope(r.stdout);
  if (!env || !env.ok) {
    return {
      supported: false,
      elevated: false,
      error: env ? String(env.message || env.type || '探测失败') : r.stderr.trim().slice(0, 200) || 'PowerShell 不可用',
    };
  }
  return { supported: true, elevated: env.elevated === true, user: String(env.user || '') };
}

// ─── 临时启动器 ───────────────────────────────────────────────────────
//
// 为什么不直接把参数塞给 PowerShell：cmd/PowerShell 的引号与转义规则各有一套，
// 参数里出现引号 / `%` / 空格时会静默变形。启动器是 JS 文件，参数以 JSON 字面量
// 嵌入，再由 spawn 逐项 argv 传给 node——不需要任何 shell 转义。

export function buildLauncher(spec: LauncherSpec): string {
  const json = JSON.stringify(spec);
  return `// AUTO-GENERATED nx-rh elevated launcher
import { spawn } from 'node:child_process';
import { closeSync, openSync, rmSync, writeFileSync } from 'node:fs';

const spec = ${json};

function cleanup() {
  try { rmSync(spec.dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

function fail(message) {
  try { console.error(String(message)); } catch { /* ignore */ }
  try { writeFileSync(spec.stderrFile || '', String(message), 'utf8'); } catch { /* ignore */ }
  try { writeFileSync(spec.exitFile || '', '1', 'utf8'); } catch { /* ignore */ }
  cleanup();
  process.exit(1);
}

const env = { ...process.env, ...spec.env };

if (spec.mode === 'window') {
  const child = spawn(spec.node, [spec.bin, ...spec.argv], {
    cwd: spec.cwd, env, stdio: 'inherit', windowsHide: false,
  });
  child.on('error', (e) => fail(e && e.message ? e.message : String(e)));
  child.on('close', (code) => { cleanup(); process.exit(code ?? 1); });
} else {
  let outFd;
  let errFd;
  try {
    outFd = openSync(spec.stdoutFile, 'w');
    errFd = openSync(spec.stderrFile, 'w');
  } catch (e) {
    fail(e && e.message ? e.message : String(e));
  }
  let settled = false;
  const finish = (code) => {
    if (settled) return;
    settled = true;
    try { closeSync(outFd); } catch { /* ignore */ }
    try { closeSync(errFd); } catch { /* ignore */ }
    try { writeFileSync(spec.exitFile, String(code), 'utf8'); } catch { /* ignore */ }
    process.exit(code);
  };
  let child;
  try {
    child = spawn(spec.node, [spec.bin, ...spec.argv], {
      cwd: spec.cwd, env, stdio: ['ignore', outFd, errFd], windowsHide: true,
    });
  } catch (e) {
    fail(e && e.message ? e.message : String(e));
  }
  child.on('error', (e) => {
    try { writeFileSync(spec.stderrFile, (e && e.message ? e.message : String(e)), 'utf8'); } catch { /* ignore */ }
    finish(1);
  });
  child.on('close', (code) => finish(code ?? 1));
}
`;
}

// ─── 提权入口 ─────────────────────────────────────────────────────────

export async function elevateCommand(opts: ElevateOptions): Promise<ElevateOutcome> {
  const platform = opts.platform ?? process.platform;
  const mode = opts.mode ?? 'relay';
  if (!elevateSupported(platform)) {
    throw blocked(`以管理员身份运行仅支持 Windows（当前平台: ${platform}）；macOS/Linux 请用 sudo 直接运行 nx-rh`);
  }

  const probe = await probeElevated(platform);
  if (probe.elevated) return { already: true, mode };
  if (!probe.supported) throw blocked(`无法探测管理员身份：${probe.error || 'PowerShell 不可用'}`);

  const node = opts.node ?? process.execPath;
  const bin = opts.bin ?? fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));
  const cwd = opts.cwd ?? process.cwd();
  const dir = join(tmpdir(), `nx-rh-elev-${randomBytes(6).toString('hex')}`);
  const launcher = join(dir, 'launcher.mjs');
  const spec: LauncherSpec = {
    mode,
    node,
    bin,
    argv: [...opts.argv],
    cwd,
    env: forwardedEnv(opts.env ?? process.env),
    dir,
    stdoutFile: join(dir, 'stdout.txt'),
    stderrFile: join(dir, 'stderr.txt'),
    exitFile: join(dir, 'exit.txt'),
  };

  try {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.writeFile(launcher, buildLauncher(spec), 'utf8');
  } catch (e) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw external('写提权启动器失败: ' + String((e as Error)?.message || e));
  }

  const r = await runPowerShell(
    ELEVATE_SCRIPT,
    {
      NX_RH_ELEV_NODE: node,
      NX_RH_ELEV_SCRIPT: launcher,
      NX_RH_ELEV_CWD: cwd,
      NX_RH_ELEV_WAIT: mode === 'relay' ? '1' : '0',
    },
    opts.timeoutMs ?? ELEVATE_TIMEOUT_MS,
  );
  const envelope = parseEnvelope(r.stdout);
  if (!envelope) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    if (r.timedOut) throw external(r.stderr.trim() || '等待 UAC 提权超时');
    throw external(
      '提权失败：PowerShell 未返回可解析结果' + (r.stderr.trim() ? ': ' + r.stderr.trim().slice(0, 200) : ''),
    );
  }
  if (!envelope.ok) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    throw classifyElevationError(envelope);
  }

  if (mode === 'window') {
    return { already: false, mode, pid: typeof envelope.pid === 'number' ? envelope.pid : undefined };
  }

  const read = (f?: string) => (f ? fsp.readFile(f, 'utf8').catch(() => '') : Promise.resolve(''));
  const [stdout, stderr, exitRaw] = await Promise.all([
    read(spec.stdoutFile),
    read(spec.stderrFile),
    read(spec.exitFile),
  ]);
  await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  const fromFile = Number.parseInt(exitRaw.trim(), 10);
  const exitCode = Number.isInteger(fromFile)
    ? fromFile
    : typeof envelope.exitCode === 'number'
      ? envelope.exitCode
      : 1;
  return { already: false, mode, exitCode, stdout, stderr };
}
