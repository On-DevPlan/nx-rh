// 帧 → 终端文本：CLI 真 TTY 使用，颜色走 picocolors（与参照实现 vercel-labs/skills 同一个包）。
//
// 同一帧在 Web 端由 modules/skillsync/parts/Console.jsx 渲染成等宽 DOM，
// 两边的符号语义保持一致（❯ 光标 / ◉ 勾选 / ○ 未选），差别只在颜色载体。
import pc from 'picocolors';

const PAINTERS = {
  dim: pc.dim,
  ok: pc.green,
  warn: pc.yellow,
  error: pc.red,
  accent: pc.cyan,
  bold: pc.bold,
};

function paint(text, tone, enabled) {
  if (!enabled || !tone || !PAINTERS[tone]) return text;
  return PAINTERS[tone](text);
}

// 中日韩字符按 2 列计：终端里用单字符宽度截断会把表格拉歪。
function charWidth(ch) {
  const cp = ch.codePointAt(0);
  return (cp >= 0x1100 && (
    cp <= 0x115f || cp === 0x2329 || cp === 0x232a ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) || (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6)
  )) ? 2 : 1;
}

export function displayWidth(text) {
  let n = 0;
  for (const ch of String(text)) n += charWidth(ch);
  return n;
}

export function truncate(text, max) {
  const s = String(text ?? '');
  if (!max || max <= 0) return '';
  if (displayWidth(s) <= max) return s;
  let out = '';
  let n = 0;
  for (const ch of s) {
    const w = charWidth(ch);
    if (n + w > max - 1) break;
    out += ch;
    n += w;
  }
  return out + '…';
}

function box(item) {
  if (item.disabled) return '×';
  return item.checked ? '◉' : '○';
}

function itemLine(item) {
  const cursor = item.cursor ? '❯' : ' ';
  const mark = box(item);
  const label = item.disabled ? `${item.label}（不可用）` : item.label;
  return { cursor, mark, label, hint: item.hint || '', detail: item.detail || '', disabled: item.disabled };
}

function renderItem(item, width, color) {
  const parts = itemLine(item);
  const detail = parts.detail ? `  ${paint(parts.detail, 'dim', color)}` : '';
  const hint = parts.hint ? `  ${paint(parts.hint, 'dim', color)}` : '';
  const body = `${parts.cursor} ${parts.mark} ${parts.label}${detail}${hint}`;
  return truncate(body, width);
}

function resultLines(result, color) {
  if (!result) return [];
  const lines = [];
  if (result.cancelled) {
    lines.push(paint('已取消：没有写入任何文件（勾选仍保留，下次进入还在）', 'warn', color));
    return lines;
  }
  lines.push(
    paint(`已同步 ${result.applied ?? 0} 处`, 'ok', color) +
      paint(` · 跳过 ${result.skipped ?? 0} · 阻塞 ${result.blocked?.length ?? 0}`, 'dim', color)
  );
  // 逐条清单（skill × 平台）：CLI 里用于结果回看
  for (const it of result.items || []) {
    const tone = it.status === 'ok' ? 'ok' : it.status === 'failed' ? 'error' : 'warn';
    const where = it.status === 'failed' || it.status === 'blocked' ? it.reason : it.target;
    lines.push(
      `  ${paint(it.status === 'ok' ? '✓' : it.status === 'failed' ? '✖' : '·', tone, color)} ` +
        `${it.skill} → ${it.platform}  ` + paint(where || '', 'dim', color)
    );
  }
  for (const r of result.results || []) {
    const tone = r.status === 'ok' ? 'ok' : 'warn';
    const name = r.source ? String(r.source).split(/[\\/]/).filter(Boolean).pop() : '';
    lines.push(
      `  ${paint('·', tone, color)} ${r.platform}${name ? ' ← ' + name : ''}  ` +
        paint(`${r.status} ${r.migrated || 0}`, 'dim', color)
    );
  }
  for (const b of result.blocked || []) {
    lines.push(`  ${paint('!', 'error', color)} ${b.name} → ${b.platform}: ${b.reason || 'blocked'}`);
  }
  if (result.command) lines.push(paint('可重放: ' + result.command, 'dim', color));
  return lines;
}

// 返回可直接 write 到 TTY 的整帧文本（不含末尾换行）。
export function renderFrame(frame, { color = false, width } = {}) {
  if (!frame) return '';
  const w = Math.max(40, Math.min(width || frame.width || 100, 200));
  const lines = [];
  const step = frame.step || { index: 1, total: frame.stepNames?.length || 1, name: '' };
  lines.push(
    paint('┌ ', 'dim', color) +
      paint(frame.title || frame.flow || '交互', 'bold', color) +
      paint(` · step ${step.index}/${step.total}${step.name ? ' · ' + step.name : ''}`, 'dim', color)
  );
  if (frame.prompt) lines.push('│ ' + truncate(frame.prompt, w - 2));
  if (frame.error) lines.push('│ ' + paint(truncate(frame.error, w - 2), 'error', color));

  for (const item of frame.items || []) {
    lines.push(renderItem(item, w, color));
  }
  if (frame.summary) lines.push('│ ' + truncate(frame.summary, w - 2));
  for (const line of resultLines(frame.result, color)) lines.push(line);
  if (frame.keys) lines.push(paint(truncate(frame.keys, w), 'dim', color));
  return lines.join('\n');
}

export { paint as paintAnsi };
