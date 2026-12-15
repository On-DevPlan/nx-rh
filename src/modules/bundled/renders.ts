// 内置 skill 包的 CLI 人读渲染。

// `skill list` 的人读渲染
export function renderList(d: any): string {
  const def = d.defaultGroup ? d.groupSkills[d.defaultGroup] || [] : [];
  const w = Math.max(0, ...d.skills.map((s: string) => s.length));
  const lines = ['可装的 skill:'];
  for (const s of d.skills) {
    lines.push(def.includes(s) ? `  * ${s.padEnd(w)}  （默认 install）` : `  * ${s}`);
  }
  lines.push('可装的 group:');
  for (const g of d.groups) {
    lines.push(d.summaries[g] ? `  * ${g.padEnd(w)}  ${d.summaries[g]}` : `  * ${g}`);
  }
  if (d.source === 'assets-dirs') {
    lines.push('', '（assets/groups.json 缺失或损坏，已降级为目录扫描：每个内置 skill 各成一组）');
  }
  return lines.join('\n');
}

// get 的三段拼接（顺序固定）：prefix 在最前告诉 agent 文件位置；
// sentinel 让 agent 知道正文从哪行开始。--json 不走这里。
export function renderContent(d: any): string {
  const i = d.install;
  const inst =
    i.status === 'conflict'
      ? `冲突: ${i.path}（${i.count} 个文件不同）—— 需要覆盖时用 nx-rh skill install --force`
      : i.skipped
        ? `已是最新: ${i.path}（无差异）`
        : i.replaced
          ? `已替换: ${i.path}`
          : `已安装: ${i.path}`;
  return [
    `# === ${d.skillName} skill context ===`,
    `# 以下内容来自 nx-rh skill \`${d.skillName}\` 的 ${d.ref}。`,
    '# 建议：把 sentinel 之后的正文完整复制到你自己可访问的路径，再按其内容操作。',
    '# --- begin skill content (do not modify this line) ---',
    '',
    String(d.content).replace(/\s*$/, ''),
    '',
    '-- install 状态 --',
    inst,
  ].join('\n');
}
