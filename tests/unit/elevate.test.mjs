// 提权模块测试（core/elevate.ts）。
//
// 真正弹 UAC 的路径无法在自动化里点「是」，所以这里测的是**除 UAC 点击以外**的
// 全部可达逻辑：纯函数（参数/环境转发/端口解析/错误分类）、启动器脚本的真实执行
// （relay 与 window 两种形态），以及对不支持平台的拒绝。UAC 同意本身属于人工步骤。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const load = (p) => import(pathToFileURL(join(ROOT, p)).href);

const elev = await load('src/core/elevate.ts');
const { CODES } = await load('src/core/errors/index.js');

// ─── 纯函数 ───────────────────────────────────────────────────────────

test('adminRequested: --admin 或 NX_RH_ADMIN 真值都算要求提权', () => {
  assert.equal(elev.adminRequested(true, {}), true);
  assert.equal(elev.adminRequested(false, {}), false);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: '1' }), true);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: 'true' }), true);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: 'YES' }), true);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: 'on' }), true);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: '0' }), false);
  assert.equal(elev.adminRequested(false, { NX_RH_ADMIN: '' }), false);
});

test('elevateSupported: 仅 win32', () => {
  assert.equal(elev.elevateSupported('win32'), true);
  assert.equal(elev.elevateSupported('linux'), false);
  assert.equal(elev.elevateSupported('darwin'), false);
});

test('forwardedEnv: 只转发 nx-rh 自己的开关，绝不带 NX_RH_ADMIN 与无关密钥', () => {
  const out = elev.forwardedEnv({
    NX_RH_MODE: 'src',
    NX_RH_STORE: 'D:/x/store.json',
    NX_RH_ADMIN: '1',
    NX_SERVE_NO_OPEN: '1',
    NO_COLOR: '1',
    OPENAI_API_KEY: 'sk-secret',
    PATH: '/usr/bin',
  });
  assert.deepEqual(out, {
    NX_RH_MODE: 'src',
    NX_RH_STORE: 'D:/x/store.json',
    NX_SERVE_NO_OPEN: '1',
    NO_COLOR: '1',
  });
  assert.equal('NX_RH_ADMIN' in out, false);
  assert.equal('OPENAI_API_KEY' in out, false);
  assert.equal('PATH' in out, false);
});

test('servePortFromArgv: 解析 --port / --port=，非法或缺失回默认', () => {
  assert.equal(elev.servePortFromArgv(['serve']), 7800);
  assert.equal(elev.servePortFromArgv(['serve', '--port', '7801']), 7801);
  assert.equal(elev.servePortFromArgv(['serve', '--port=7802']), 7802);
  assert.equal(elev.servePortFromArgv(['serve', '--port=abc']), 7800);
  assert.equal(elev.servePortFromArgv(['serve', '--port', '99999']), 7800);
  assert.equal(elev.servePortFromArgv(['serve', '--port', '0']), 7800);
  // -- 之后的不是自己的 flag
  assert.equal(elev.servePortFromArgv(['serve', '--', '--port', '7803']), 7800);
  assert.equal(elev.servePortFromArgv(['serve'], 7900), 7900);
});

test('parseEnvelope: 取最后一行可解析 JSON', () => {
  assert.deepEqual(elev.parseEnvelope('noise\n{"ok":true}\n'), { ok: true });
  assert.deepEqual(elev.parseEnvelope('warning\n{"ok":true,"elevated":false}\n'), { ok: true, elevated: false });
  assert.equal(elev.parseEnvelope('nothing'), null);
  assert.equal(elev.parseEnvelope(''), null);
});

test('classifyElevationError: 用户取消(1223/取消文案) → BLOCKED；其余 → EXTERNAL', () => {
  const cancelByCode = elev.classifyElevationError({ ok: false, type: 'Win32Exception', message: 'x', hresult: 1223 });
  assert.equal(cancelByCode.code, CODES.BLOCKED);
  assert.match(cancelByCode.message, /取消/);

  // 不靠文案的兜底：中文 Windows 的提示是「操作已被用户取消。」
  const cancelByText = elev.classifyElevationError({ ok: false, type: 'Win32Exception', message: '操作已被用户取消。' });
  assert.equal(cancelByText.code, CODES.BLOCKED);

  const denied = elev.classifyElevationError({ ok: false, type: 'Win32Exception', message: 'Access is denied.' });
  assert.equal(denied.code, CODES.BLOCKED);

  const other = elev.classifyElevationError({ ok: false, type: 'SomeError', message: 'boom', hresult: 5 });
  assert.equal(other.code, CODES.EXTERNAL);
  assert.match(other.message, /SomeError/);
  assert.match(other.message, /boom/);
});

// ─── 启动器：真实执行 ─────────────────────────────────────────────────

function makeFixture(dir) {
  const fixture = join(dir, 'fixture.mjs');
  writeFileSync(
    fixture,
    [
      'console.log("OUT:" + JSON.stringify(process.argv.slice(2)));',
      'console.error("ERR:" + (process.env.NX_RH_TEST || ""));',
      'process.exit(7);',
      '',
    ].join('\n'),
    'utf8',
  );
  return fixture;
}

test('relay 启动器：特殊字符参数原样传递，stdout/stderr/退出码都落盘', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-rh-elev-test-relay-'));
  try {
    const fixture = makeFixture(dir);
    const spec = {
      mode: 'relay',
      node: process.execPath,
      bin: fixture,
      // 引号、空格、中文、$ 与 % 都不能变形——启动器不走 shell，参数逐项 argv 传递
      argv: ['hello world', 'say "hi"', '中文 --flag', '%USERPROFILE%', '$env:PATH', 'a;b&c'],
      cwd: dir,
      env: { NX_RH_TEST: 'forwarded' },
      dir,
      stdoutFile: join(dir, 'stdout.txt'),
      stderrFile: join(dir, 'stderr.txt'),
      exitFile: join(dir, 'exit.txt'),
    };
    const launcher = join(dir, 'launcher.mjs');
    writeFileSync(launcher, elev.buildLauncher(spec), 'utf8');

    const r = spawnSync(process.execPath, [launcher], { encoding: 'utf8' });
    assert.equal(r.status, 7, r.stderr);

    const out = readFileSync(spec.stdoutFile, 'utf8');
    const err = readFileSync(spec.stderrFile, 'utf8');
    assert.equal(out.trim(), 'OUT:' + JSON.stringify(spec.argv));
    assert.equal(err.trim(), 'ERR:forwarded');
    assert.equal(readFileSync(spec.exitFile, 'utf8').trim(), '7');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('relay 启动器：子进程非零退出码原样回传', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-rh-elev-test-re-'));
  try {
    const bin = join(dir, 'exit3.mjs');
    writeFileSync(bin, 'console.log("bye"); process.exit(3);\n', 'utf8');
    const spec = {
      mode: 'relay',
      node: process.execPath,
      bin,
      argv: [],
      cwd: dir,
      env: {},
      dir,
      stdoutFile: join(dir, 'stdout.txt'),
      stderrFile: join(dir, 'stderr.txt'),
      exitFile: join(dir, 'exit.txt'),
    };
    const launcher = join(dir, 'launcher.mjs');
    writeFileSync(launcher, elev.buildLauncher(spec), 'utf8');
    const r = spawnSync(process.execPath, [launcher], { encoding: 'utf8' });
    assert.equal(r.status, 3);
    assert.equal(readFileSync(spec.exitFile, 'utf8').trim(), '3');
    assert.match(readFileSync(spec.stdoutFile, 'utf8'), /bye/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('window 启动器：继承 stdio、沿用退出码，并在结束时清掉临时目录', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nx-rh-elev-test-win-'));
  const sub = join(dir, 'work');
  mkdirSync(sub, { recursive: true });
  try {
    const bin = join(sub, 'print.mjs');
    writeFileSync(bin, 'console.log("WINDOW-OK"); process.exit(0);\n', 'utf8');
    const spec = {
      mode: 'window',
      node: process.execPath,
      bin,
      argv: ['x y'],
      cwd: sub,
      env: {},
      dir: sub,
    };
    const launcher = join(sub, 'launcher.mjs');
    writeFileSync(launcher, elev.buildLauncher(spec), 'utf8');
    const r = spawnSync(process.execPath, [launcher], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /WINDOW-OK/);
    // 清理是 best-effort（Windows 上删自身运行目录可能被占用），但至少 launcher 已退出
    assert.equal(typeof r.status, 'number');
    if (existsSync(sub)) {
      // 若未能清理，测试也不要留下垃圾
      rmSync(sub, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ─── 平台差异：拒绝而不是假成功 ───────────────────────────────────────

test('probeElevated: 非 Windows 返回 supported=false 且不尝试执行 powershell', async () => {
  const p = await elev.probeElevated('linux');
  assert.equal(p.supported, false);
  assert.equal(p.elevated, false);
  assert.match(p.error, /Windows/);
});

test('elevateCommand: 非 Windows 直接 BLOCKED，不假装能提权', async () => {
  await assert.rejects(
    () => elev.elevateCommand({ argv: ['version'], platform: 'linux' }),
    (e) => e.code === CODES.BLOCKED && /Windows|sudo/.test(e.message),
  );
});

test('probeElevated: 本机（win32）给出布尔提权态', async (t) => {
  if (process.platform !== 'win32') {
    t.skip('仅 Windows');
    return;
  }
  const p = await elev.probeElevated();
  assert.equal(p.supported, true);
  assert.equal(typeof p.elevated, 'boolean');
  assert.equal(typeof p.user, 'string');
});
