// 基础冲突算法：LCS 行级 diff + 统一格式输出 + diff3-lite 三方合并。
// 用途：skill 同步时两侧文本差异的展示与选择；merge3 原语供 agent 编排。
// 仓库自己的 git 冲突交给 git 自己的 3-way 机制。

export type DiffTag = '=' | '-' | '+';

export interface DiffOp {
  t: DiffTag;
  /** a 侧行号 */
  bi: number;
  /** b 侧行号 */
  oi: number;
  text: string;
}

function lcsDp(a: string[], b: string[]): Uint32Array[] {
  const n = a.length;
  const m = b.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  return dp;
}

// 行级 diff：[{t:'='|'-'|'+', bi, oi, text}]，bi/oi 为两侧行号
export function diffOps(aText: unknown, bText: unknown): DiffOp[] {
  const a = String(aText ?? '').split('\n');
  const b = String(bText ?? '').split('\n');
  const dp = lcsDp(a, b);
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      ops.push({ t: '=', bi: i, oi: j, text: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ t: '-', bi: i, oi: j, text: a[i]! });
      i++;
    } else {
      ops.push({ t: '+', bi: i, oi: j, text: b[j]! });
      j++;
    }
  }
  while (i < a.length) {
    ops.push({ t: '-', bi: i, oi: j, text: a[i++]! });
  }
  while (j < b.length) {
    ops.push({ t: '+', bi: i, oi: j, text: b[j++]! });
  }
  return ops;
}

export function diffLines(aText: unknown, bText: unknown): { t: DiffTag; text: string }[] {
  return diffOps(aText, bText).map((o) => ({ t: o.t, text: o.text }));
}

// 统一 diff 文本（带近似行号定位）
export function unifiedDiff(aText: unknown, bText: unknown, aName = 'a', bName = 'b'): string {
  const ops = diffOps(aText, bText);
  const lines = [`--- ${aName}`, `+++ ${bName}`];
  let ai = 0;
  let bi = 0;
  let idx = 0;
  while (idx < ops.length) {
    if (ops[idx]!.t === '=') {
      ai++;
      bi++;
      idx++;
      continue;
    }
    const startAi = ai + 1;
    const startBi = bi + 1;
    let end = idx;
    let del = 0;
    let add = 0;
    while (end < ops.length && ops[end]!.t !== '=') {
      if (ops[end]!.t === '-') {
        del++;
        ai++;
      } else {
        add++;
        bi++;
      }
      end++;
    }
    lines.push(`@@ -${startAi},${del} +${startBi},${add} @@`);
    for (let k = Math.max(0, idx - 2); k < idx; k++) {
      if (ops[k]!.t === '=') lines.push('  ' + ops[k]!.text);
    }
    for (let k = idx; k < end; k++) {
      lines.push((ops[k]!.t === '-' ? '- ' : '+ ') + ops[k]!.text);
    }
    for (let k = end; k < Math.min(ops.length, end + 2); k++) {
      if (ops[k]!.t !== '=') break;
      lines.push('  ' + ops[k]!.text);
    }
    idx = end;
  }
  return lines.join('\n');
}

export interface MergeConflict {
  start: number;
  end: number;
}

export interface MergeResult {
  merged: string;
  conflicts: MergeConflict[];
}

interface Hunk {
  start: number;
  end: number;
  replacement: string[];
}

interface SidedHunk extends Hunk {
  side: 'a' | 'b';
}

interface Cluster {
  start: number;
  end: number;
  items: SidedHunk[];
}

// diff3-lite 三方合并：
// 仅单侧变更的区域自动采用该侧；两侧同时变更且结果相同则取其一；
// 两侧同时变更且不同 -> 输出 <<<<<<< / ======= / >>>>>>> 冲突块。
export function merge3(
  baseText: unknown,
  aText: unknown,
  bText: unknown,
  labels: { a: string; b: string } = { a: 'ours', b: 'theirs' },
): MergeResult {
  const base = String(baseText ?? '').split('\n');

  const hA = hunksAgainst(diffOps(baseText, aText));
  const hB = hunksAgainst(diffOps(baseText, bText));

  const all: SidedHunk[] = [
    ...hA.map((h) => ({ ...h, side: 'a' as const })),
    ...hB.map((h) => ({ ...h, side: 'b' as const })),
  ].sort((x, y) => x.start - y.start);

  // 聚类：重叠（半开区间 [start,end) 相交）的变更合并为一个决策单元。
  const clusters: Cluster[] = [];
  for (const h of all) {
    const last = clusters[clusters.length - 1];
    if (last && h.start < last.end) {
      last.end = Math.max(last.end, h.end);
      last.items.push(h);
    } else {
      clusters.push({ start: h.start, end: h.end, items: [h] });
    }
  }

  const out: string[] = [];
  const conflicts: MergeConflict[] = [];
  let pos = 0;
  for (const c of clusters) {
    out.push(...base.slice(pos, c.start));
    const repA = applySide(base, c, c.items.filter((i) => i.side === 'a'));
    const repB = applySide(base, c, c.items.filter((i) => i.side === 'b'));
    const hasA = c.items.some((i) => i.side === 'a');
    const hasB = c.items.some((i) => i.side === 'b');
    if (!hasB) out.push(...repA);
    else if (!hasA) out.push(...repB);
    else if (JSON.stringify(repA) === JSON.stringify(repB)) out.push(...repA);
    else {
      conflicts.push({ start: c.start, end: c.end });
      out.push(`<<<<<<< ${labels.a}`, ...repA, '=======', ...repB, `>>>>>>> ${labels.b}`);
    }
    pos = c.end;
  }
  out.push(...base.slice(pos));
  return { merged: out.join('\n'), conflicts };
}

// 将一侧的若干 hunk 应用到 base 的 [cluster.start, cluster.end) 区间
function applySide(base: string[], cluster: Cluster, items: SidedHunk[]): string[] {
  if (!items.length) return base.slice(cluster.start, cluster.end);
  const out: string[] = [];
  let i = cluster.start;
  for (const h of [...items].sort((x, y) => x.start - y.start)) {
    out.push(...base.slice(i, h.start));
    out.push(...h.replacement);
    i = Math.max(i, h.end);
  }
  out.push(...base.slice(i, cluster.end));
  return out;
}

// 把 diff ops 折叠为 base 坐标上的替换块 {start, end, replacement}
function hunksAgainst(ops: DiffOp[]): Hunk[] {
  const hunks: Hunk[] = [];
  let cur: Hunk | null = null;
  for (const op of ops) {
    if (op.t === '=') {
      cur = null;
      continue;
    }
    if (!cur) {
      cur = { start: op.bi, end: op.bi, replacement: [] };
      hunks.push(cur);
    }
    if (op.t === '-') cur.end = op.bi + 1;
    else cur.replacement.push(op.text);
  }
  return hunks;
}
