#!/usr/bin/env node
// nx-rh（npx-repo-hub）唯一入口。
// 设计约定：Web 面板上每个按钮，都对应这里的一条 CLI 命令——二者由同一份 action
// 声明派生（见 src/modules/*/actions/），不是靠人维护两份清单。
//
// 跑源码还是跑 dist？——**按「这个 bin 是不是在源码树里」判断，不按 dist 在不在**。
//
// 旧实现只看 dist 存在与否，于是本地开发时最坑的一幕发生了：仓库里只要留着一份
// 某天 build 出来的旧 dist，改完 src/ 再敲 `nx-rh ...` 跑的还是旧代码，而且
// 没有任何提示——「我改的没生效」被伪装成「我的改动有 bug」。
//
// 现在的规则：
//   1. 源码树（同级有 package.json + src/runtime/cli.ts）→ 默认 tsx 直跑源码
//   2. 非源码树（npm 安装后的 node_modules/nx-rh）→ 跑 dist
//   3. NX_RH_MODE=dist|src 显式覆盖（想验证构建产物时用）
//   4. 源码树里被 link:local 覆盖的全局启动器同样落到这里，所以改码即生效
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SRC_ENTRY = new URL('../src/runtime/cli.ts', import.meta.url);
const DIST_ENTRY = new URL('../dist/runtime/cli.js', import.meta.url);
const PKG_JSON = new URL('../package.json', import.meta.url);

const isSourceTree = existsSync(fileURLToPath(SRC_ENTRY)) && existsSync(fileURLToPath(PKG_JSON));
const hasDist = existsSync(fileURLToPath(DIST_ENTRY));

const mode = (process.env.NX_RH_MODE || '').toLowerCase();
const useSrc = mode === 'src' || (mode !== 'dist' && isSourceTree);

if (!useSrc && !hasDist) {
  console.error('找不到可运行的入口：既没有 src/runtime/cli.ts（源码），也没有 dist/runtime/cli.js（构建产物）。');
  console.error('源码树里先 pnpm install；安装包请重装 nx-rh。');
  process.exit(1);
}

if (useSrc) {
  // 开发期：tsx 直跑 TS 源码。源码树里的 `nx-rh` 永远是当前代码，不是某天的旧产物。
  const { register } = await import('tsx/esm/api');
  register();
  const { runCli } = await import(SRC_ENTRY.href);
  await runCli(process.argv.slice(2)).catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
} else {
  const { runCli } = await import(DIST_ENTRY.href);
  await runCli(process.argv.slice(2)).catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
}
