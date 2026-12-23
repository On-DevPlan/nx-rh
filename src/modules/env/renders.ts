// CLI 人读渲染：环境变量模块（面板不用——面板拿 data 走 JSON）。

const KIND_OUT: Record<string, string> = { String: 'string', ExpandString: 'expand' };

const truncate = (v: string, n = 64): string => (v.length > n ? v.slice(0, n - 1) + '…' : v);

export function renderStatus(s: any): string {
  if (!s.supported) {
    return `平台: ${s.platform}\n环境变量模块目前只支持 Windows。${s.reason ? '\n' + s.reason : ''}`;
  }
  return [
    `平台:   ${s.platform}`,
    `提权:   ${s.elevated ? '是' : '否 —— 系统级只可读（以管理员身份运行 nx-rh 后可写：nx-rh serve --admin / nx-rh --admin <命令>）'}`,
    `用户级: ${s.scopeWritable.user ? '可写' : '不可写'}`,
    `系统级: ${s.scopeWritable.system ? '可写' : '只读（需管理员）'}`,
    `快照:   ${s.snapshotDir}`,
    '',
    s.note,
  ].join('\n');
}

function renderMerged(merged: any[]): string {
  if (!merged.length) return '（没有任何环境变量）';
  const w = Math.max(...merged.map((m) => m.name.length));
  const rows = merged.map((m) => {
    const mark = m.shadow ? ' *' : m.concat ? ' +' : m.duplicate ? ' =' : '  ';
    const src = m.scope === 'user' ? 'user' : 'sys ';
    const v = m.user || m.system;
    return `  ${m.name.padEnd(w)}  ${src}${mark} ${(KIND_OUT[v.kind] || v.kind).padEnd(6)} ${truncate(v.value)}`;
  });
  return [
    `用户级 / 系统级变量（共 ${merged.length} 条）`,
    '  标记: * 用户级遮蔽了系统级（两边值不同）',
    '        + PATH 为拼接（系统在前、用户在后），不是遮蔽',
    '        = 两边都有且值相同',
    '',
    ...rows,
  ].join('\n');
}

function renderScoped(d: any): string {
  if (!d.values.length) return `（${d.scope} 级没有任何环境变量）`;
  const w = Math.max(...d.values.map((v: any) => v.name.length));
  return d.values
    .map((v: any) => `  ${v.name.padEnd(w)}  ${(KIND_OUT[v.kind] || v.kind).padEnd(6)} ${truncate(v.value)}`)
    .join('\n');
}

export function renderList(d: any): string {
  if (d.scope) return renderScoped(d);
  const parts = [renderMerged(d.merged)];
  if (d.path && d.path.length) {
    parts.push(
      '',
      `生效 PATH（系统 ${d.path.filter((p: any) => p.scope === 'system').length} 条 + 用户 ${
        d.path.filter((p: any) => p.scope === 'user').length
      } 条，按此顺序）:`,
      ...d.path.map(
        (p: any, i: number) =>
          `  ${String(i).padStart(3)}. [${p.scope === 'user' ? 'user' : 'sys '}] ${p.path}${p.duplicate ? '   (重复)' : ''}`,
      ),
    );
  }
  return parts.join('\n');
}

export function renderGet(d: any): string {
  if (d.pathEntries) {
    return [
      `Path` + (d.user ? ' （用户级）' : ' （系统级）'),
      '',
      `生效 PATH 由系统级与用户级**拼接**而成，不是覆盖 —— 共 ${d.pathEntries.length} 条:`,
      ...d.pathEntries.map(
        (p: any, i: number) =>
          `  ${String(i).padStart(3)}. [${p.scope === 'user' ? 'user' : 'sys '}] ${p.path}${p.duplicate ? '   (重复)' : ''}`,
      ),
    ].join('\n');
  }
  const lines = [d.name];
  if (d.user) lines.push(`  用户级: [${KIND_OUT[d.user.kind] || d.user.kind}] ${d.user.value}`);
  if (d.system) lines.push(`  系统级: [${KIND_OUT[d.system.kind] || d.system.kind}] ${d.system.value}`);
  if (d.shadow) lines.push('  ⚠ 用户级遮蔽了系统级 —— 新进程看到的是用户级的值');
  return lines.join('\n');
}

export function renderPathList(d: any): string {
  const section = (scope: string, entries: string[]): string[] => {
    if (!entries.length) return [`${scope} 级 PATH: （空）`];
    return [`${scope} 级 PATH（${entries.length} 条）:`, ...entries.map((e, i) => `  ${String(i).padStart(3)}. ${e}`)];
  };
  if (d.scope) return section(d.scope, d.entries).join('\n');
  return [
    ...section('用户', d.user),
    '',
    ...section('系统', d.system),
    '',
    '生效顺序 = 系统级条目在前，用户级条目在后。',
  ].join('\n');
}

export function renderWrite(d: any): string {
  if (d.status === 'skipped') return `已跳过：${d.reason}`;
  const head = d.dryRun
    ? `[dry-run] ${d.reason} —— 以下改动**未**落盘`
    : `${d.reason} —— 已写入（写入前快照: ${d.snapshot}）`;
  const lines = [head, ''];
  if (!d.changed && d.dryRun) lines.push('（没有实际变化）');
  lines.push(d.diff);
  if (!d.dryRun) {
    lines.push('', '已广播 WM_SETTINGCHANGE：新开的终端会读到新值；已启动的进程不会。');
  }
  return lines.join('\n');
}

export function renderSnapshotList(list: any[]): string {
  if (!list.length) return '（还没有快照。每次写操作前都会自动生成一份）';
  return list
    .map((s) => `${s.id}  ${s.createdAt}  user:${s.userCount} sys:${s.systemCount}  ${s.reason}`)
    .join('\n');
}

export { KIND_OUT };
