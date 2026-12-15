// Skill 模块的 CLI 人读渲染。只做「service 数据 → 终端文本」，不做任何 IO。
// 声明（index.js 的 actions）引用这里的函数；改文案只动本文件。
import { SCOPE_MARK, sourceLabel, sourceLabels } from './shared.js';

// index.js 内联 render 也会用到；从这里 re-export 保持单一 import 面。
export { SCOPE_MARK, sourceLabel, sourceLabels };

function cellText(cells: any) {
  if (!cells?.length) return '';
  const on = cells.filter((c: any) => c.on);
  if (!on.length) return '未安装';
  return on
    .map((c: any) => `${SCOPE_MARK[c.scope] || c.scope}·${c.platform}${c.linkType ? '(链接)' : '(副本)'}`)
    .join(' ');
}

export function renderSkillList(d: any, ctx: any) {
  const lines = [`订阅源: ${d.hub.path || '（未订阅）'}`];
  for (const s of d.sources || []) {
    lines.push(`  ${s.current ? '*' : ' '} ${s.path}  (${s.count} 个)`);
  }
  lines.push('');
  // 来源侧只认实文件；这里列出**订阅配置**的问题与跨源冲突（与目的仓库无关）
  for (const p of d.hubProblems || []) {
    lines.push(`! ${p.reason}  —— ${p.path}`);
  }
  for (const c of (d.conflicts || []).filter((x: any) => !x.same)) {
    lines.push(`! 同名 skill 在多个订阅源且内容不同: ${c.name}  —— ${sourceLabels(c.sources)}`);
  }
  for (const c of (d.conflicts || []).filter((x: any) => x.same)) {
    lines.push(`· 重复订阅（内容一致）: ${c.name}  —— ${sourceLabels(c.sources)}`);
  }
  if ((d.hubProblems || []).length || (d.conflicts || []).length) lines.push('');
  const srcAll = [...new Set(d.skills.map((s: any) => s.source))];
  const multi = srcAll.length > 1;
  if (!d.skills.length) lines.push('（订阅源里暂无 skill）');
  for (const s of d.skills) {
    if (ctx && ctx.long) {
      // 详细态：完整描述 + 目录 + 迁移现状，一个 skill 一块
      lines.push(s.name);
      lines.push(`  目录: ${s.dir}`);
      lines.push(`  来源: ${s.source}`);
      if (s.upstream?.spec) lines.push(`  上游: ${s.upstream.spec}${s.upstream.ref ? '@' + s.upstream.ref : ''}  ·  版本 ${String(s.upstream.hash).slice(0, 8)}`);
      if (s.alsoIn?.length) lines.push(`  同时存在于: ${s.alsoIn.join(', ')}`);
      lines.push(`  描述: ${s.description}`);
      lines.push(`  安装: ${cellText(s.cells) || '未安装'}`);
      lines.push('');
      continue;
    }
    const tag = multi ? `  [${sourceLabel(s.source, srcAll as string[])}]` : '';
    const up = s.upstream?.spec ? `  ↑${s.upstream.spec}` : '';
    lines.push(`${s.name.padEnd(28)} ${(s.description || '').slice(0, 48)}${tag}${up}`.trimEnd());
  }
  if (d.orphans?.length) {
    lines.push('');
    lines.push(`不在订阅源（${d.orphans.length} 个，可 skill submit 收进）:`);
    for (const o of d.orphans) lines.push(`  ${o.name.padEnd(26)} ${cellText(o.cells)}`);
  }
  if (!ctx || !ctx.long) {
    lines.push('');
    lines.push('（--long 看完整描述与目录；skill hub show <name> 看各平台安装状态）');
  }
  return lines.join('\n');
}

export function renderSources(d: any) {
  if (!d.sources.length) return '（暂无订阅源，用 nx-rh skill hub subscribe <path> 添加；外部 skill 走 skill hub remote import）';
  return d.sources
    .map((s: any) => {
      const remote = s.remote ? '  ← 远程订阅' : '';
      return `${s.current ? '*' : ' '} ${s.path}  (${s.count} 个)${s.exists ? '' : '  [目录不存在]'}${remote}`;
    })
    .join('\n');
}

// 当前项目目录里的 skill：目录清单 + 每 skill 一行（· 前缀 = 不在订阅源）
export function renderProjectList(d: any) {
  const lines = [`项目目录: ${d.projectRoot}`];
  for (const dir of d.dirs) {
    lines.push(`  ${dir.enabled ? '*' : ' '} ${dir.dir}  (${dir.skills.length} 个${dir.enabled ? '' : '，平台未启用'})`);
  }
  if (!d.skills.length) lines.push('', '（项目目录里没有 skill）');
  for (const s of d.skills) {
    lines.push(`${s.inHub ? '  ' : '· '}${s.name.padEnd(28)} ${(s.description || '').slice(0, 48)}`.trimEnd());
    lines.push(`    安装于: ${s.cells.map((c: any) => c.platformName || c.platform).join(' / ')}`);
  }
  if (d.skills.some((s: any) => !s.inHub)) {
    lines.push('', '（· 开头 = 不在订阅源，可用 nx-rh skill submit <name> 收进）');
  }
  return lines.join('\n');
}

export function renderMigrate(d: any) {
  if (!d.dryRun && d.status === 'blocked') {
    const lines = [`已阻止: ${d.blocked.length} 处无法迁移 —— 同名 skill 在多个订阅源且内容不同（来源冲突）`];
    const seen = new Set();
    for (const b of d.blocked) {
      if (seen.has(b.name)) continue;
      seen.add(b.name);
      const all = b.sources.map((s: any) => s.source);
      lines.push(`  ${b.name.padEnd(28)} ${b.sources.map((s: any) => `${sourceLabel(s.source, all)}(${s.md5.slice(0, 6)})`).join('  ')}`);
    }
    lines.push('先解决订阅（删掉多余来源），或用 --source <路径> 指定用哪一份。');
    return lines.join('\n');
  }
  const mark = (r: any) => {
    const where = `${SCOPE_MARK[r.scope] || r.scope}·${r.platform}`;
    if (r.skipped) return `${where} 已是最新`;
    if (d.dryRun) return `${where} ${r.wouldCreate ? '将创建' : '将覆盖'}`;
    const how = r.mode === 'symlink' ? `软链接 ${r.linkType || ''}`.trim() : '复制';
    return `${where} ${how}${r.degraded ? '（链接失败已降级复制）' : ''}`;
  };
  const multi = (d.selected || []).length > 1;
  const head = d.dryRun
    ? `预演（--dry-run，未改动磁盘）: 选中 ${d.selected.length} 个 · 将变更 ${d.wouldChange} 处 · 已是最新 ${d.skipped} 处`
    : `已迁移 ${d.migrated} 处（跳过 ${d.skipped}）· 选中 ${d.selected.length} 个`;
  const lines = [head];
  for (const r of d.results) lines.push(multi ? `  ${String(r.name || '').padEnd(28)} ${mark(r)}` : `  ${mark(r)}`);
  return lines.join('\n');
}

export function renderUnmigrate(d: any) {
  if (d.dryRun) {
    const lines = [`预演（--dry-run，未改动磁盘）: 选中 ${d.selected.length} 个 · 将移除 ${d.plan.length} 处`];
    for (const x of d.plan) lines.push(`  ${String(x.name).padEnd(28)} ${SCOPE_MARK[x.scope]}·${x.platform} ${x.linkType ? '链接' : '实体副本'}`);
    if (!d.plan.length) lines.push('  （这些目标本就没有该 skill）');
    return lines.join('\n');
  }
  if (d.status === 'blocked') {
    const list = d.needForce.map((x: any) => `  ${SCOPE_MARK[x.scope]}·${x.platform} ${x.path}`).join('\n');
    return `已阻止: ${d.reason}\n${list}`;
  }
  if (!d.removed.length) return '（这些目标本就没有该 skill）';
  const multi = (d.selected || []).length > 1;
  return `已撤销 ${d.removed.length} 处（选中 ${d.selected.length} 个）:\n${d.removed
    .map((x: any) => (multi
      ? `  ${String(x.name).padEnd(28)} ${SCOPE_MARK[x.scope]}·${x.platform} ${x.linkType ? '链接' : '副本'}`
      : `  ${SCOPE_MARK[x.scope]}·${x.platform} ${x.linkType ? '链接' : '副本'}`))
    .join('\n')}`;
}

export function renderSubmit(d: any) {
  if (!d.dryRun && d.status === 'conflict') {
    const c = d.conflicts[0];
    return `订阅源里已存在同名 skill 且内容不同（${c.files.length} 个文件）: ${c.path}\n用 --force 覆盖`;
  }
  // 批量形状（count 字段是新增的；单个提交走旧形状）
  if (d.count !== undefined) {
    if (d.dryRun) {
      const lines = [`预演（--dry-run，未改动磁盘）: 选中 ${d.selected.length} 个 · 将提交 ${d.wouldSubmit} 个`];
      for (const r of d.results) {
        lines.push(`  ${String(r.name).padEnd(28)} ${r.status === 'ok' ? '将收进订阅源并改回链接' : r.reason || r.status}`);
      }
      return lines.join('\n');
    }
    const lines = [`已提交 ${d.submitted} 个到订阅源（跳过 ${d.skipped} · 目标缺失 ${d.missing}）`];
    for (const r of d.results) {
      lines.push(`  ${String(r.name).padEnd(28)} ${r.status === 'ok' ? `→ ${r.sourceDir}` : r.reason || r.status}`);
    }
    return lines.join('\n');
  }
  if (d.skipped) return d.reason;
  return `已提交到订阅源: ${d.sourceDir}\n目标实文件已删除${d.relinked ? `，改回链接（${d.relinked}）` : '（未重建链接）'}`;
}

export function renderShow(d: any) {
  const lines = [d.name];
  lines.push(`  来源: ${d.source || '（不在订阅源，可 skill submit）'}`);
  if (d.dir) lines.push(`  目录: ${d.dir}`);
  if (d.alsoIn?.length) lines.push(`  同时存在于: ${d.alsoIn.join(', ')}`);
  lines.push(`  描述: ${d.description}`);
  // 上游（远程订阅仓库里的 skill 才有）：来源 / 版本 / 导入与更新时间
  if (d.upstream) {
    const u = d.upstream;
    lines.push(`  上游: ${u.spec || '（无，手写定义或软链）'}${u.ref ? '@' + u.ref : ''}`);
    if (u.hash) lines.push(`  版本: ${String(u.hash).slice(0, 8)}`);
    if (u.updatedAt) lines.push(`  导入: ${u.importedAt || '—'}  ·  更新: ${u.updatedAt}`);
    if (u.link) lines.push(`  软链: ${u.link}`);
  }
  if (d.outline?.length) {
    lines.push(`  结构（${d.stats?.sections ?? d.outline.length} 节 · ${d.stats?.lines ?? '?'} 行）:`);
    for (const h of d.outline) lines.push(`    ${'  '.repeat(h.level - 1)}${'#'.repeat(h.level)} ${h.text}`);
  }
  if (d.conflict && !d.conflict.same) {
    lines.push(`  ! 跨源冲突: 同名 skill 在多个订阅源且内容不同（${sourceLabels(d.conflict.sources)}）`);
    lines.push('    迁移会 blocked，先解决订阅或用 --source <路径> 指定用哪一份。');
  } else if (d.conflict) {
    lines.push(`  · 重复订阅（内容一致）: ${sourceLabels(d.conflict.sources)}`);
  }
  lines.push('  平台安装状态（skill hub migrate <name> --platform <id> --to user|global|project）：');
  for (const c of d.cells) {
    const head = `${SCOPE_MARK[c.scope] || c.scope}·${c.platformName || c.platform}`;
    lines.push(`    ${head.padEnd(22)} ${c.on ? c.linkType || '实体副本' : '未安装'}  ${c.dir}`);
  }
  if (d.alsoIn?.length) {
    lines.push('');
    lines.push('  提示：同名 skill 出现在多个订阅源里，迁移以「当前主源」为准。');
  }
  return lines.join('\n');
}

export function renderPurge(d: any) {
  // 批量形状（<name...> 多个）：逐条一行，成功/阻塞/失败各自如实标注
  if (d.results) {
    const lines: any[] = [];
    if (d.dryRun) lines.push(`预演（--dry-run，未改动磁盘）: 共 ${d.results.length} 个 skill`);
    else lines.push(`已彻底删除 ${d.purged}/${d.results.length} 个`);
    for (const r of d.results) {
      if (r.status === 'ok') {
        lines.push(r.dryRun
          ? `  预演    ${r.name}（安装 ${r.plan.targets.length} 处 · 订阅源 ${r.plan.sources.length} 份）`
          : `  已删除  ${r.name}（${r.removed.length} 处）`);
      }
      else if (r.status === 'blocked') lines.push(`  已阻止  ${r.name}: ${r.reason}`);
      else if (r.status === 'error') lines.push(`  失败    ${r.name}: ${r.reason}`);
      else lines.push(`  ${r.name}: ${r.status}`);
    }
    if (d.status === 'partial') lines.push('部分完成——被阻止的多含实体副本，确认后加 --force 重跑那几个。');
    return lines.join('\n');
  }
  const lines: any[] = [];
  if (d.status === 'blocked') lines.push(`已阻止: ${d.reason}`);
  else if (d.dryRun) lines.push(`预演（--dry-run，未改动磁盘）: 将彻底删除 ${d.plan.name}`);
  else lines.push(`已彻底删除 ${d.name}（${d.removed.length} 处）`);
  lines.push(d.dryRun || d.status === 'blocked' ? '  将删除:' : '  已删除:');
  for (const s of d.plan.sources) lines.push(`    订阅源  ${s.source}  →  ${s.dir}`);
  for (const c of d.plan.targets) {
    lines.push(`    安装位置  ${SCOPE_MARK[c.scope] || c.scope}·${c.platform}  ${c.path}${c.linkType ? '（链接）' : '（实体副本）'}`);
  }
  if (!d.plan.sources.length && !d.plan.targets.length) lines.push('    （无）');
  if (d.status === 'blocked') lines.push('', '确认无误后加 --force 执行。');
  return lines.join('\n');
}

// 唯一化（dedupe）：跨源重复/冲突收敛为「一份实文件（准份）+ 其余删除或转链接」
export function renderDedupe(d: any) {
  const lines: any[] = [];
  if (d.status === 'blocked') lines.push(`已阻止: ${d.reason}`);
  else if (d.dryRun) lines.push(`预演（--dry-run，未改动磁盘）: 唯一化 ${d.plan.name}`);
  else if (d.note) lines.push(`${d.note}: ${d.name}`);
  else lines.push(`已唯一化 ${d.name}（--as ${d.as}）`);
  lines.push(`  准份  ${d.plan.winner.md5.slice(0, 8)}  ${d.plan.winner.dir}`);
  const pending = d.dryRun || d.status === 'blocked';
  lines.push(pending ? `  其余将 --as ${d.plan.as}:` : `  其余已处理:`);
  for (const o of d.plan.others) {
    const hit = !pending && (d.linked.find((x: any) => x.dir === o.dir) || d.removed.find((x: any) => x.dir === o.dir));
    const mark = hit?.linkType ? `（${hit.linkType}）`
      : hit?.degraded ? `（建链失败，已回填副本: ${hit.reason}）`
        : hit ? '' : '';
    lines.push(`    ${o.md5.slice(0, 8)}  ${o.dir}${mark}`);
  }
  if (!d.plan.others.length) lines.push('    （无）');
  if (d.status === 'blocked') lines.push('', '确认无误后加 --force 执行。');
  return lines.join('\n');
}

// 批量唯一化（dedupe-all）：全部重复/冲突组一次收敛，主源实文件为准
export function renderDedupeAll(d: any) {
  if (d.note) return d.note;
  const lines: any[] = [];
  if (d.status === 'blocked') lines.push(`已阻止: ${d.reason}`);
  else if (d.dryRun) lines.push('预演（--dry-run，未改动磁盘）: 批量唯一化计划');
  else lines.push(`已批量唯一化 ${d.totals.groups} 组（--as ${d.as}）`);

  const pending = d.status === 'blocked' || d.dryRun;
  for (const g of d.groups) {
    lines.push(`  ${g.name}${g.noPrimary ? '（无主源实文件，取第一份为准）' : ''}`);
    lines.push(`    准份  ${g.winner.md5.slice(0, 8)}  ${g.winner.dir}`);
    if (pending) {
      for (const o of g.others) lines.push(`    其余将 --as ${d.as}  ${o.md5.slice(0, 8)}  ${o.dir}`);
      continue;
    }
    for (const l of g.linked) lines.push(`    → 链接（${l.linkType}）  ${l.dir}`);
    for (const r of g.removed) lines.push(`    → 删除${r.degraded ? `（建链失败，已回填副本: ${r.reason}）` : ''}  ${r.dir}`);
    for (const s of g.skipped) lines.push(`    → 跳过（${s.reason}）  ${s.dir}`);
  }
  if (!d.groups.length) lines.push('    （无）');
  if (d.ignored?.length) lines.push(`  点名但已不在重复/冲突里（跳过）: ${d.ignored.join(' , ')}`);
  if (!pending && d.totals) {
    lines.push(`  合计：${d.totals.groups} 组，转链接 ${d.totals.linked}，删除 ${d.totals.removed}，跳过 ${d.totals.skipped}`);
  }
  if (d.status === 'blocked') lines.push('', '确认无误后加 --force 执行。');
  return lines.join('\n');
}

// 适配器总表：每个平台的两个安装位置都打绝对路径——「把 skill 变成 .claude / .workbuddy / .cursor」
// 在终端里直接可抄，不需要先起面板。
export function renderAdapters(list: any) {
  const w = Math.max(...list.map((a: any) => a.id.length));
  return list
    .map((a: any) => {
      const tag = (a.enabled ? '[启用]' : '[   ]') + (a.isDefault ? ' [默认]' : '');
      return [
        `${a.id.padEnd(w)}  ${tag}  ${a.name}`,
        `  ${' '.repeat(w)}  项目  ${a.projectDir}`,
        `  ${' '.repeat(w)}  用户  ${a.userDir}`,
      ].join('\n');
    })
    .join('\n');
}

// skill hub sync 的结果：每源一节，+ 新增 / - 移除 / ~ 变更。
// 软链迁移的副本换入后自动指向新内容；copy 形态的旧副本不自动跟，需要时重迁移。

// skill hub search：每行 name@source + 安装量，尾部给可直接回填的 subscribe 命令。
export function renderSearch(d: any) {
  if (!d.results.length) {
    return `（没有匹配「${d.query}」的结果${d.owner ? `，owner=${d.owner}` : ''}）`;
  }
  const lines = [`skills.sh 搜索「${d.query}」${d.owner ? `（owner: ${d.owner}）` : ''}，${d.results.length} 条:`];
  for (const r of d.results) {
    lines.push(`${String(r.name).padEnd(32)} ${r.source.padEnd(44)} ${r.installs} 次安装`);
  }
  lines.push('', '导入到远程订阅：nx-rh skill hub remote import <上面任意 source>');
  return lines.join('\n');
}

// 远程订阅清单：skill 名 + 版本指纹（8 位）+ 来源/形态 + 更新时间
export function renderRemoteHub(d: any) {
  if (!d.skills.length) {
    return [
      `远程订阅还是空的: ${d.dir}`,
      '导入: nx-rh skill hub remote import <owner/repo|git URL>',
      '导入并安装: nx-rh skill hub remote install <owner/repo|git URL>',
      '手写定义: nx-rh skill hub remote add <name>',
    ].join('\n');
  }
  const lines = [`远程订阅: ${d.dir}  (${d.skills.length} 个 skill)`];
  for (const s of d.skills) {
    const from = s.linkType ? `软链 → ${s.dir}` : s.manual ? '（手写定义）' : `${s.spec}${s.ref ? '@' + s.ref : ''}`;
    const ver = s.folderHash ? `  ${String(s.folderHash).slice(0, 8)}` : '';
    lines.push(`${s.name.padEnd(28)} ${String(s.hash).slice(0, 8)}${ver}  ${from}  ·  更新于 ${s.updatedAt || '—'}`);
  }
  return lines.join('\n');
}

// 远程订阅 版本检查结果：逐 skill 一行状态。
// 状态语义（与 svc/version.js 的 VERSION_STATUS 一一对应）：
//   up-to-date 已是最新 / outdated 上游有更新 / removed 上游已删
//   unknown 缺少基准（需重新导入）/ skipped 没有上游 / error 上游不可访问
const CHECK_MARK = {
  'up-to-date': '=',
  outdated: '~',
  removed: '-',
  unknown: '?',
  skipped: '·',
  error: '!',
};

export function renderRemoteCheck(d: any) {
  if (!d.results.length) return '（远程订阅里还没有可检查的 skill）';
  const lines = [
    `版本检查: 共 ${d.results.length} 个 · 待更新 ${d.outdated} · 最新 ${d.upToDate} · 上游已删 ${d.removed}` +
    (d.errored ? ` · 失败 ${d.errored}` : '') + (d.skipped ? ` · 无上游 ${d.skipped}` : ''),
  ];
  for (const r of d.results) {
    const mark = (CHECK_MARK as any)[r.status] || '?';
    const cur = r.currentHash ? String(r.currentHash).slice(0, 8) : '—';
    const next = r.latestHash ? String(r.latestHash).slice(0, 8) : '—';
    const detail = r.detail ? `  (${r.detail})` : '';
    lines.push(`  ${mark} ${r.name.padEnd(28)} ${cur} → ${next}${detail}`);
  }
  if (d.outdated) {
    lines.push('');
    lines.push(`更新: nx-rh skill hub remote update ${d.results.filter((r: any) => r.status === 'outdated').map((r: any) => r.name).join(' ')}`);
  }
  return lines.join('\n');
}

// 远程订阅 install 结果：导入了哪些 + 装到了哪些目标
export function renderRemoteInstall(d: any) {
  if (d.dryRun) {
    const lines = [`预演（--dry-run，未导入也未安装）: ${d.spec} 共 ${d.count} 个 skill:`];
    for (const s of d.skills || []) lines.push(`  ${s.name.padEnd(32)} ${String(s.hash).slice(0, 8)}  ${(s.description || '').slice(0, 56)}`);
    return lines.join('\n');
  }
  const lines = [`已导入 ${d.count} 个到远程订阅: ${d.imported.join(', ')}`];
  const ins = d.install;
  if (!ins) {
    lines.push('（没有需要安装的 skill）');
    return lines.join('\n');
  }
  if (ins.status === 'blocked') {
    lines.push('已阻止: 同名 skill 在多个订阅源且内容不同（跨源冲突）');
    for (const b of ins.blocked || []) lines.push(`  ${b.name}  ${b.sources.map((s: any) => s.source).join(' , ')}`);
    return lines.join('\n');
  }
  lines.push(`已安装 ${ins.migrated} 处（跳过 ${ins.skipped}）`);
  for (const r of ins.results || []) {
    const where = `${SCOPE_MARK[r.scope] || r.scope}·${r.platform}`;
    lines.push(`  ${String(r.name || '').padEnd(28)} ${where}  ${r.skipped ? '已是最新' : r.mode === 'symlink' ? '软链接' : '复制'}${r.degraded ? '（链接失败已降级复制）' : ''}`);
  }
  return lines.join('\n');
}

// 远程订阅 更新结果：变了 / 没变 / 上游没了 / 跳过 / 失败
export function renderRemoteUpdate(d: any) {
  if (d.note) return d.note;
  const lines = ['远程订阅 更新:'];
  for (const r of d.results) {
    if (r.status === 'updated') lines.push(`  ~ ${r.name}  ${String(r.from).slice(0, 8)} → ${String(r.hash).slice(0, 8)}`);
    else if (r.status === 'unchanged') lines.push(`  = ${r.name}  无变化`);
    else if (r.status === 'removed') lines.push(`  - ${r.name}  ${r.reason}`);
    else if (r.status === 'skipped') lines.push(`  · ${r.name}  ${r.reason}`);
    else lines.push(`  ! ${r.name}  失败: ${r.error}`);
  }
  if (!d.results.length) lines.push('  （没有可更新的 skill）');
  return lines.join('\n');
}

// skill hub refresh：每源一节，+ 新增 / - 移除 / ~ 变更；远程订阅仓库只报对齐数。
export function renderRefresh(d: any) {
  if (d.note) return d.note;
  const lines = ['订阅源更新检查:'];
  for (const r of d.results) {
    if (r.error) {
      lines.push(`  ! ${r.source}  ${r.error}`);
      continue;
    }
    if (r.remote) {
      lines.push(`  ${r.clean ? '=' : '~'} ${r.source}  ${r.clean ? '（无变化）' : `台账已对齐 ${r.aligned} 个`}`);
      continue;
    }
    if (r.firstTime) {
      lines.push(`  + ${r.source}  首次记录基准（${Object.keys(r.added || {}).length || 0} 处起记）`.replace('  处起记）', ' 个 skill）'));
      continue;
    }
    const mark = r.clean ? '（无变化）' : '';
    lines.push(`  ${r.clean ? '=' : '~'} ${r.source}  ${mark}`);
    if (r.added?.length) lines.push(`    + 新增: ${r.added.join(', ')}`);
    if (r.removed?.length) lines.push(`    - 移除: ${r.removed.join(', ')}`);
    if (r.changed?.length) lines.push(`    ~ 变更: ${r.changed.join(', ')}`);
  }
  if (!d.results.length) lines.push('  （没有可检查的订阅源）');
  return lines.join('\n');
}
