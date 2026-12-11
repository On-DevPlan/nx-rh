// CLI 的交互承载：raw TTY ↔ 会话 driver。
//
// 不是 PTY：这里不 fork 子进程，也不透传字节流；用户按的是「语义键」，
// 画面是服务端 driver 产出的整帧。因此：
//   - 窗口尺寸变化 = 重新算渲染宽度（driver.setSize），不是 ioctl(TIOCSWINSZ)
//   - 断线重连在 CLI 侧不存在（stdin 就是本地）；Web 侧才需要 WS 重连
//   - 一个进程一个前台会话；要并行看多个会话请用 serve + 面板
// 需要真 PTY（vim/htop）是另一条链路的事，不在本文件伪造。
//
// 终端 UI 与参照实现（vercel-labs/skills）同源：
//   - 多选列表：两边都是自研 readline/raw 渲染（npx skills 的 searchMultiselect 并非 clack）
//   - 进度与结果：@clack/prompts 的 spinner / log / note / intro / outro
//   - 颜色：picocolors（与参照实现相同的色阶入口）
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { createSession, disposeSession } from '../core/interactive.js';
import { renderFrame } from './frame.js';

// 把一段 stdin 数据切成语义键。覆盖方向键（CSI/SS3）、回车、空格、tab、
// Backspace、Ctrl+C（当 esc），其余可见字符原样作为过滤输入。
export function parseKeys(input) {
  const keys = [];
  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    if (rest.startsWith('\x1b[A') || rest.startsWith('\x1bOA')) { keys.push({ key: 'up' }); i += 3; continue; }
    if (rest.startsWith('\x1b[B') || rest.startsWith('\x1bOB')) { keys.push({ key: 'down' }); i += 3; continue; }
    if (input[i] === '\x1b') { keys.push({ key: 'esc' }); i += 1; continue; }
    if (input[i] === '\r' || input[i] === '\n') { keys.push({ key: 'enter' }); i += 1; continue; }
    if (input[i] === ' ') { keys.push({ key: 'space' }); i += 1; continue; }
    if (input[i] === '\t') { keys.push({ key: 'tab' }); i += 1; continue; }
    if (input[i] === '\x03') { keys.push({ key: 'esc' }); i += 1; continue; }
    if (input[i] === '\x01') { keys.push({ key: 'all' }); i += 1; continue; }
    if (input[i] === '\x7f' || input[i] === '\b') { keys.push({ key: 'backspace' }); i += 1; continue; }
    const ch = [...rest][0];
    keys.push({ key: 'char', ch });
    i += ch.length;
  }
  return keys;
}

function mark(status) {
  if (status === 'ok') return pc.green('✓');
  if (status === 'skipped') return pc.dim('·');
  if (status === 'would') return pc.cyan('→');
  if (status === 'blocked') return pc.yellow('!');
  return pc.red('✖');
}

// 结果清单：按平台分组，每行一个 skill（状态 + 目标路径 / 失败原因）。
// 这是 apply 后写进终端 scrollback 的「可浏览结果」，与 Web 的清单同源（frame.result.items）。
function resultText(result, { limit = 200 } = {}) {
  if (!result) return '';
  if (result.cancelled) return '没有写入任何文件（勾选保留，下次进入还在）';
  const c = result.counts || {};
  const lines = [
    `${pc.green('成功 ' + (c.ok || 0))}  ${pc.dim('跳过 ' + (c.skipped || 0))}  ` +
      `${pc.yellow('阻塞 ' + (c.blocked || 0))}  ${pc.red('失败 ' + (c.failed || 0))}` +
      (c.would ? `  ${pc.cyan('将变更 ' + c.would)}` : ''),
  ];
  const groups = new Map();
  for (const it of result.items || []) {
    if (!groups.has(it.platform)) groups.set(it.platform, []);
    groups.get(it.platform).push(it);
  }
  for (const [platform, list] of groups) {
    lines.push('', pc.bold(platform) + pc.dim(`  ${list.length} 项`));
    for (const it of list.slice(0, limit)) {
      const where = it.status === 'failed' || it.status === 'blocked' ? it.reason : it.target;
      lines.push(`  ${mark(it.status)} ${it.skill}  ${pc.dim(where || '')}`);
    }
    if (list.length > limit) lines.push(pc.dim(`  … 还有 ${list.length - limit} 项（面板里可看完整清单）`));
  }
  const problems = (result.items || []).filter((i) => i.status === 'failed' || i.status === 'blocked');
  if (problems.length) {
    lines.push('', pc.bold('需要处理'));
    for (const it of problems.slice(0, 40)) {
      lines.push(`  ${mark(it.status)} ${it.skill} → ${it.platform}：${it.reason || '未知原因'}`);
    }
  }
  if (result.command) lines.push('', pc.dim('可重放: ' + result.command));
  return lines.join('\n');
}

function previousText(prev) {
  const c = prev.counts || {};
  const lines = [
    `${prev.at || '未知时间'}${prev.dryRun ? '（预演）' : ''}`,
    `${pc.green('成功 ' + (c.ok || 0))}  ${pc.dim('跳过 ' + (c.skipped || 0))}  ` +
      `${pc.yellow('阻塞 ' + (c.blocked || 0))}  ${pc.red('失败 ' + (c.failed || 0))}`,
  ];
  const problems = (prev.items || []).filter((i) => i.status === 'failed' || i.status === 'blocked');
  for (const it of problems.slice(0, 10)) {
    lines.push(`  ${mark(it.status)} ${it.skill} → ${it.platform}：${it.reason || '未知原因'}`);
  }
  if (problems.length > 10) lines.push(pc.dim(`  … 还有 ${problems.length - 10} 条，Web 面板可看完整清单`));
  return lines.join('\n');
}

export async function runTtyFlow(flowId, ctx = {}) {
  const stdout = process.stdout;
  const stdin = process.stdin;
  const cols = stdout.columns || 100;
  const rows = stdout.rows || 30;

  const { session } = await createSession({
    flow: flowId,
    ctx: { ...ctx, cols, rows },
    cols,
    rows,
  });
  const driver = session.driver;

  const canRaw = typeof stdin.setRawMode === 'function';
  const prevRaw = stdin.isRaw;
  let prevLines = 0;
  let applying = false;

  const clearFrame = () => {
    if (prevLines) {
      stdout.write(`\x1b[${prevLines}A\x1b[J`);
      prevLines = 0;
    }
  };

  const draw = () => {
    if (applying) return;
    const width = stdout.columns || cols;
    driver.setSize(width, stdout.rows || rows);
    const text = renderFrame(driver.frame(), { color: true, width });
    clearFrame();
    stdout.write(text + '\n');
    prevLines = text.split('\n').length;
  };

  const onResize = () => draw();

  // 语义键队列：一个 chunk 里可能连着多个键，按到达顺序逐个消费。
  const queue = [];
  let waiting = null;
  const flush = () => {
    while (waiting && queue.length) {
      const resolve = waiting;
      waiting = null;
      resolve(queue.shift());
    }
  };
  const feed = (chunk) => {
    queue.push(...parseKeys(String(chunk)));
    flush();
  };
  const nextKey = () => new Promise((resolve) => {
    waiting = resolve;
    flush();
  });

  const first = driver.frame();
  p.intro(pc.bold('nx-rh') + pc.dim(' · ' + (first.title || first.flow || '交互')));
  if (first.previous) p.note(previousText(first.previous), '上次 apply');

  if (canRaw) stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  stdin.on('data', feed);
  stdout.on('resize', onResize);

  draw();

  let outcome = null;
  let cancelled = false;
  try {
    for (;;) {
      const f = driver.frame();
      if (f.mode === 'done' || f.mode === 'error') {
        outcome = f;
        break;
      }

      // 第 3 步不再画自定义帧：交给 clack 的 confirm，和参照实现一样「确认后才落盘」。
      if (f.mode === 'confirm') {
        clearFrame();
        if (canRaw) stdin.setRawMode(false);
        stdin.off('data', feed);
        const ok = await p.confirm({
          message: `${f.summary}\n  确认写入平台目录？`,
          initialValue: true,
        });
        if (p.isCancel(ok) || !ok) {
          cancelled = true;
          outcome = (await driver.handleKey('esc')).frame;
          break;
        }

        applying = true;
        const spinner = p.spinner();
        let total = 0;
        spinner.start('准备同步…');
        driver.onProgress = (it, st) => {
          total = st.total;
          spinner.message(`${st.done}/${st.total}  ${it.skill} → ${it.platform}  ${mark(it.status)}`);
          if (it.status === 'failed') p.log.error(`${it.skill} → ${it.platform}：${it.reason || '未知原因'}`);
          else if (it.status === 'blocked') p.log.warn(`${it.skill} → ${it.platform}：${it.reason || '阻塞'}`);
        };
        const out = await driver.handleKey('enter');
        applying = false;
        spinner.stop(
          out.frame.mode === 'error'
            ? pc.red('同步失败')
            : `${pc.green('完成')}${total ? pc.dim(` · ${total} 项`) : ''}`
        );
        if (out.frame.error) p.log.error(out.frame.error);
        if (out.frame.result) {
          p.note(resultText(out.frame.result), out.frame.result.dryRun ? '预演结果（未落盘）' : '同步结果');
        }
        outcome = out.frame;
        break;
      }

      draw();
      const k = await nextKey();
      const out = await driver.handleKey(k.key, k.ch || '');
      if (out.done) {
        outcome = out.frame;
        break;
      }
      // 第 3 步交给 clack confirm，不把确认帧画出来再擦掉
      if (out.frame?.mode !== 'confirm') draw();
    }
  } finally {
    clearFrame();
    stdin.off('data', feed);
    stdout.off('resize', onResize);
    if (canRaw) stdin.setRawMode(!!prevRaw);
    stdin.pause();
    await disposeSession(session.id, 'cli exit').catch(() => {});
  }

  const result = outcome?.result;
  if (cancelled || result?.cancelled) {
    p.outro('已取消：没有写入任何文件（勾选保留，下次进入还在）');
  } else if (outcome?.mode === 'error') {
    p.outro(pc.red('同步失败：' + (outcome.error || '未知错误')));
  } else {
    p.outro(pc.green('完成') + pc.dim(' · 结果已写入 scrollback，可上下翻阅'));
  }
  return outcome;
}
