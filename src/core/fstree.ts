// 文件系统原语：存在性判定、内容摘要、目录树遍历与逐文件差异。
// 零业务语义——skill 同步（两侧目录比较）与内置包安装（包内目录比较）共用同一套。
import { join } from 'node:path';
import fsp from 'node:fs/promises';
import { createHash } from 'node:crypto';

// access 判存在。**是否穿透链接由操作系统决定**，不是一个可靠的判据：
// POSIX 上悬空 symlink 返回 false，而 Windows 上悬空 junction 返回 true。
// 因此凡是「必须认出悬空链接」的场合一律用 pathExists，不要用这个。
export async function exists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

// lstat 判存在：不跟随链接，看的是链接本身。悬空链接也算「存在」。
export async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.lstat(p);
    return true;
  } catch {
    return false;
  }
}

export function md5Of(buf: Buffer): string {
  return createHash('md5').update(buf).digest('hex');
}

export interface FileInfo {
  abs: string;
  md5: string;
  size: number;
}

// 递归收集目录下所有文件：rel 路径 -> { abs, md5, size }
export async function walkFiles(root: string): Promise<Map<string, FileInfo>> {
  const files = new Map<string, FileInfo>();
  async function walk(dir: string, rel: string): Promise<void> {
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const abs = join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(abs, r);
      else if (e.isFile()) {
        const buf = await fsp.readFile(abs).catch(() => null);
        if (buf === null) continue;
        files.set(r, { abs, md5: md5Of(buf), size: buf.length });
      }
    }
  }
  await walk(root, '');
  return files;
}

export type TreeDiffSide = 'only-central' | 'only-project' | 'both-differ';

export interface TreeDiffEntry {
  file: string;
  side: TreeDiffSide;
}

// 两棵目录树的差异：逐文件 md5 比较。
// side 语义固定为 a 侧视角（a=基准侧）。bRoot 不存在时视为空树。
export async function diffTrees(aRoot: string, bRoot: string): Promise<TreeDiffEntry[]> {
  const [a, b] = await Promise.all([walkFiles(aRoot), walkFiles(bRoot)]);
  const out: TreeDiffEntry[] = [];
  for (const [rel, fa] of a) {
    const fb = b.get(rel);
    if (!fb) out.push({ file: rel, side: 'only-central' });
    else if (fa.md5 !== fb.md5) out.push({ file: rel, side: 'both-differ' });
  }
  for (const [rel] of b) {
    if (!a.has(rel)) out.push({ file: rel, side: 'only-project' });
  }
  return out;
}
