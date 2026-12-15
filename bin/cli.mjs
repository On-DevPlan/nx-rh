#!/usr/bin/env node
// nx-rh（npx-repo-hub）唯一入口。
// 设计约定：Web 面板上每个按钮，都对应这里的一条 CLI 命令——二者由同一份 action
// 声明派生（见 src/modules/*/actions/），不是靠人维护两份清单。
//
// 发布形态跑 dist（tsc 产物）；本地源码树（dist 不存在）自动退回 tsx 直跑源码。
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const distEntry = new URL('../dist/runtime/cli.js', import.meta.url);
if (existsSync(fileURLToPath(distEntry))) {
  const { runCli } = await import(distEntry.href);
  await runCli(process.argv.slice(2)).catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
} else {
  // 开发期：没有构建产物时用 tsx 直跑 TS 源码（`npx tsx` 场景）
  const { register } = await import('tsx/esm/api');
  register();
  const { runCli } = await import(new URL('../src/runtime/cli.ts', import.meta.url).href);
  await runCli(process.argv.slice(2)).catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
}
