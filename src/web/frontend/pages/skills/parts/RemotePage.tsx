// ② 远程管理页（#/skills/remote）——外部 skill 的唯一管理面。
// 两个区段：① 内容（已导入远程订阅的 skill，带版本徽标，可批量更新/移除）
//          ② 发现导入：搜 skills.sh / 按地址安装 → 预演清单 → 导入并装到平台目录
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client.js';
import { useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { CliHints } from '../../../components/cli-hints/index.js';
import { useSkillsCtx } from './state.js';
import { Crumbs, makeHit } from './shared.js';
import { goOverview } from './routes.js';
import { RemoteInstallDialog } from './RemoteInstallDialog.js';
import { ByUrlSamples, RepoRow } from './RemoteParts.js';

const ago = (iso?: string) => {
  if (!iso) return '—';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
};

export function RemotePage({ initialSeg }: { initialSeg: string }) {
  const { sel, toggleSel, setSelNames, clearSel, afterWrite } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const { dialog, node: dlgNode } = useDialog();
  const [filter, setFilter] = useState('');
  const hit = makeHit(filter);
  const [prune, setPrune] = useState(false);
  const [checking, setChecking] = useState(false);

  const [hub, setHub] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [urlSpec, setUrlSpec] = useState('');
  const [limit, setLimit] = useState('20');
  const SEG_IDS = ['content', 'byurl', 'find'];
  const [seg, setSeg] = useState(SEG_IDS.includes(initialSeg) ? initialSeg : 'content');
  useEffect(() => {
    setSeg(SEG_IDS.includes(initialSeg) ? initialSeg : 'content');
    // 深链区段只在参数变化时跟随
  }, [initialSeg]);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<any[] | null>(null);
  const [importing, setImporting] = useState('');
  const [preview, setPreview] = useState<any>(null);

  const load = useCallback(async () => {
    const d = await api<any>('/api/skills/remote').catch(() => null);
    setHub(d);
    if (!d) setErr('读取失败');
  }, []);

  useEffect(() => {
    let alive = true;
    void load().then(() => {
      if (!alive) return;
    });
    return () => {
      alive = false;
    };
  }, [load]);

  const refresh = async () => {
    await afterWrite();
    await load();
  };

  const versionOf = (name: string) => {
    const s = (hub?.skills || []).find((x: any) => x.name === name);
    if (!s) return 'none';
    if (s.manual || !s.spec) return 'none';
    const last = hub?.lastCheck;
    if (!last?.at) return 'none';
    if ((last.outdated || []).includes(name)) return 'outdated';
    if ((last.removed || []).includes(name)) return 'removed';
    return 'latest';
  };

  const checkAll = () =>
    guard(async () => {
      if (checking) return;
      setChecking(true);
      try {
        const r: any = await api('/api/skills/remote/check', { timeoutMs: 300000 });
        await refresh();
        const n = r.outdated || 0;
        if (n) toast(`检查完成：${n} 个待更新（${r.upToDate || 0} 个最新）`);
        else toast(`检查完成：${r.checked || 0} 个都是最新的`);
      } finally {
        setChecking(false);
      }
    });

  const updateOne = (s: any) =>
    guard(async () => {
      if (busy) return;
      setBusy(s.name);
      try {
        const res: any = await api('/api/skills/remote/update', {
          method: 'POST',
          body: { name: [s.name] },
          timeoutMs: 300000,
        });
        const one = (res.results || []).find((x: any) => x.name === s.name);
        if (one?.status === 'updated') toast(`${s.name} 已更新到 ${String(one.hash).slice(0, 8)}`);
        else if (one?.status === 'unchanged') toast(`${s.name} 无变化`);
        else if (one?.status === 'removed') toast(`${s.name} 上游已删除（Hub 里还留着）`);
        else if (one?.status === 'error') toast(`${s.name} 更新失败: ${one.error || one.reason}`);
        else toast(`${s.name} 未更新`);
        await refresh();
      } finally {
        setBusy('');
      }
    });

  const updateAll = () =>
    guard(async () => {
      if (busy) return;
      setBusy('*');
      try {
        const res: any = await api('/api/skills/remote/update', {
          method: 'POST',
          body: prune ? { prune: true } : {},
          timeoutMs: 300000,
        });
        const list: any[] = res.results || [];
        const changed = list.filter((x) => x.status === 'updated').length;
        const pruned = list.filter((x) => x.status === 'removed').length;
        toast(
          `已检查 ${list.length} 个，${changed} 个有更新${
            pruned ? `，${pruned} 个上游已删${prune ? '并已清理' : '（Hub 里还留着）'}` : ''
          }`,
        );
        await refresh();
      } finally {
        setBusy('');
      }
    });

  const updateSelected = () =>
    guard(async () => {
      const names = (hub?.skills || []).filter((s: any) => sel.has(s.name)).map((s: any) => s.name);
      if (!names.length) return;
      setBusy('*');
      try {
        const res: any = await api('/api/skills/remote/update', {
          method: 'POST',
          body: { name: names },
          timeoutMs: 300000,
        });
        const changed = (res.results || []).filter((x: any) => x.status === 'updated').length;
        toast(`更新勾选的 ${names.length} 个：${changed} 个有更新`);
        await refresh();
      } finally {
        setBusy('');
      }
    });

  const removeOne = (s: any) =>
    guard(async () => {
      const ok = await dialog({
        title: '从远程订阅 移除',
        message: `${s.name}\n${s.dir}\n\n只动远程订阅里的这一份；平台目录里的副本请另行 purge。`,
        danger: true,
        okText: '移除',
      });
      if (!ok) return;
      await api('/api/skills/remote/remove', { method: 'POST', body: { name: [s.name] } });
      toast(`已移除 ${s.name}`);
      await refresh();
    });

  const removeSelected = () =>
    guard(async () => {
      const names = (hub?.skills || []).filter((s: any) => sel.has(s.name)).map((s: any) => s.name);
      if (!names.length) return;
      const ok = await dialog({
        title: '从远程订阅 移除',
        message: `移除勾选的 ${names.length} 个：\n${names.join('、')}\n\n只动远程订阅里的这些份；平台目录里的副本请另行 purge。`,
        danger: true,
        okText: '移除',
      });
      if (!ok) return;
      await api('/api/skills/remote/remove', { method: 'POST', body: { name: names } });
      toast(`已移除 ${names.length} 个`);
      clearSel();
      await refresh();
    });

  const addDefinition = () =>
    guard(async () => {
      const name = (await dialog({
        title: '添加定义',
        input: true,
        placeholder: 'skill 名（目录名）',
      })) as string | null;
      if (!name) return;
      const description = (await dialog({
        title: '这个 skill 做什么？',
        input: true,
        placeholder: 'description',
      })) as string | null;
      await api('/api/skills/remote', {
        method: 'POST',
        body: { name, description: description || '' },
      });
      toast(`已添加定义: ${name}`);
      await refresh();
    });

  const doSearch = () =>
    guard(async () => {
      if (searching) return;
      if (!q.trim()) {
        toast('先输入关键词');
        return;
      }
      setSearching(true);
      try {
        const qs = new URLSearchParams({ query: q });
        if (owner.trim()) qs.set('owner', owner.trim());
        if (limit) qs.set('limit', String(limit));
        const r: any = await api('/api/skills/search?' + qs.toString(), { timeoutMs: 30000 });
        setResults(r.results || []);
      } finally {
        setSearching(false);
      }
    });

  const confirmImport = (r: any) =>
    guard(async () => {
      setImporting(r.source);
      let pre: any;
      try {
        pre = await api('/api/skills/remote/import', {
          method: 'POST',
          body: { spec: r.source, 'dry-run': true },
          timeoutMs: 300000,
        });
      } finally {
        setImporting('');
      }
      const skills: any[] = pre.skills || [];
      setPreview({ source: r.source, skills, picked: new Set(skills.map((s) => s.name)) });
    });

  const previewBySpec = () =>
    guard(async () => {
      const spec = urlSpec.trim();
      if (!spec) {
        toast('先填来源地址');
        return;
      }
      await confirmImport({ source: spec });
    });

  const fillSpec = (spec: string) => {
    setUrlSpec(spec);
    setSeg('byurl');
  };

  const togglePick = (name: string) =>
    setPreview((p: any) => {
      if (!p) return p;
      const picked = new Set<string>(p.picked);
      if (picked.has(name)) picked.delete(name);
      else picked.add(name);
      return { ...p, picked };
    });

  const skills: any[] = hub?.skills || [];
  const visible = skills.filter((s) => hit(s.name, s.description));
  const checked = skills.filter((s) => sel.has(s.name)).map((s) => s.name);
  const allOn = visible.length > 0 && visible.every((s) => sel.has(s.name));
  const someOn = !allOn && visible.some((s) => sel.has(s.name));
  const allRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = someOn;
  }, [someOn]);

  const segTabs = (
    <div className="seg">
      <button className={seg === 'content' ? 'active' : ''} onClick={() => setSeg('content')}>
        内容
      </button>
      <button className={seg === 'byurl' ? 'active' : ''} onClick={() => setSeg('byurl')}>
        按地址安装
      </button>
      <button className={seg === 'find' ? 'active' : ''} onClick={() => setSeg('find')}>
        发现导入
      </button>
    </div>
  );

  return (
    <div className="legacy-page skills-page">
      <Crumbs trail={[{ label: '远程订阅' }]} />
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div className="title-block">
          <h2>远程订阅</h2>
          <div className="sub-meta mono" style={{ marginTop: 2 }}>
            {hub?.dir || '~/.nx-rh/远程订阅/'} · 外部 skill 都在这里，版本可比可更
          </div>
        </div>
      </div>

      <div className="toolzone">
        <button className="btn small ghost" onClick={goOverview}>
          ← 返回
        </button>
        <span className="sep" />
        {seg === 'content' ? (
          <div className="tz-filter">
            <label className="chk-all" title="全选（用于批量操作）">
              <input
                ref={allRef}
                type="checkbox"
                title="全选（用于批量操作）"
                checked={allOn}
                disabled={!visible.length}
                onChange={(e) =>
                  setSelNames((cur) => {
                    const set = new Set(cur);
                    for (const s of visible) {
                      if (e.target.checked) set.add(s.name);
                      else set.delete(s.name);
                    }
                    return [...set];
                  })
                }
              />
              全选
            </label>
            <input
              className="search"
              placeholder="过滤名称 / 描述…"
              value={filter}
              spellCheck="false"
              onChange={(e) => setFilter(e.target.value)}
            />
            <label className="chk-all" title="上游已删除的条目，一并从台账里清掉（--prune）">
              <input type="checkbox" checked={prune} onChange={(e) => setPrune(e.target.checked)} />
              清理上游已删
            </label>
          </div>
        ) : seg === 'byurl' ? (
          <div className="tz-filter">
            <input
              className="search"
              placeholder="owner/repo 或 git URL（如 vercel-labs/agent-skills）…"
              value={urlSpec}
              spellCheck="false"
              onChange={(e) => setUrlSpec(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') previewBySpec();
              }}
            />
          </div>
        ) : (
          <div className="tz-filter">
            <input
              className="search"
              placeholder="关键词（至少 2 个字符）…"
              value={q}
              spellCheck="false"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') doSearch();
              }}
            />
            <input
              placeholder="owner（可选）"
              value={owner}
              spellCheck="false"
              onChange={(e) => setOwner(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') doSearch();
              }}
            />
            <select value={limit} onChange={(e) => setLimit(e.target.value)} title="最多返回条数（默认 20）">
              <option value="10">条数 10</option>
              <option value="20">条数 20</option>
              <option value="50">条数 50</option>
            </select>
          </div>
        )}
        <div className="tz-acts">
          {seg === 'content' ? (
            <>
              <button className="btn ghost" onClick={checkAll} disabled={checking || !skills.length}>
                {checking ? '检查中…' : '检查更新'}
              </button>
              <button className="btn" onClick={updateAll} disabled={!!busy || !skills.length}>
                {busy === '*' ? '更新中…' : '全部更新'}
              </button>
            </>
          ) : seg === 'byurl' ? (
            <button className="btn" onClick={previewBySpec} disabled={!!importing || !urlSpec.trim()}>
              {importing ? '读取中…' : '查看内容'}
            </button>
          ) : (
            <button className="btn" onClick={doSearch} disabled={searching}>
              {searching ? '搜索中…' : '搜索'}
            </button>
          )}
        </div>
      </div>

      {segTabs}

      {seg === 'content' ? (
        <>
          {checked.length ? (
            <div className="toolzone">
              <span className="tag strong" title={checked.join('、')}>
                已选 {checked.length}
              </span>
              <button className="btn small ghost" onClick={clearSel}>
                清空勾选
              </button>
              <div className="tz-acts">
                <button className="btn small ghost" onClick={updateSelected} disabled={!!busy}>
                  更新勾选
                </button>
                <button className="btn small danger-quiet" onClick={removeSelected}>
                  移除勾选…
                </button>
              </div>
            </div>
          ) : null}

          <div className="section-label">
            远程订阅内容
            <span className="hint">
              {skills.length} 个 · 导入的才有上游可更新
              {hub?.lastCheck?.at ? ` · 上次检查 ${ago(hub.lastCheck.at)}` : ''}
            </span>
            <span style={{ flex: 1 }} />
            <button className="btn small ghost" onClick={addDefinition}>
              ＋ 定义
            </button>
          </div>
          <div className="skl-grid">
            {visible.map((s) => (
              <RepoRow
                key={s.name}
                s={s}
                version={versionOf(s.name)}
                checked={sel.has(s.name)}
                busy={busy === s.name}
                onToggle={() => toggleSel(s.name)}
                onUpdate={updateOne}
                onRemove={removeOne}
              />
            ))}
            {hub && !skills.length ? <div className="muted">（远程订阅还是空的——切到「发现导入」区段搜索）</div> : null}
            {hub && skills.length && !visible.length ? <div className="muted">（没有匹配过滤条件的 skill）</div> : null}
            {!hub && !err ? <div className="muted">读取中…</div> : null}
            {err ? <div className="dlg-msg">{err}</div> : null}
          </div>
        </>
      ) : null}

      {seg === 'byurl' ? <ByUrlSamples onFill={fillSpec} /> : null}

      {seg === 'find' ? (
        <>
          <div className="section-label">
            发现
            <span className="hint">搜 skills.sh · 确认后导入并装到平台目录</span>
          </div>
          <div className="card">
            <div className="list">
              {(results || []).map((r) => (
                <div key={r.slug || r.name} className="row">
                  <div className="name">{r.name}</div>
                  <div className="desc mono" title={r.source}>
                    {r.source}
                  </div>
                  <div className="acts">
                    <span className="muted">{r.installs} 次安装</span>
                    <button
                      className="btn small ghost"
                      onClick={() => fillSpec(r.source)}
                      title="把这个地址填进「按地址安装」"
                    >
                      按地址装
                    </button>
                    <button
                      className="btn small ghost"
                      onClick={() => confirmImport(r)}
                      disabled={importing === r.source}
                    >
                      {importing === r.source ? '导入中…' : '导入'}
                    </button>
                  </div>
                </div>
              ))}
              {results && !results.length ? <div className="row muted">（没有匹配的结果）</div> : null}
              {results === null ? (
                <div className="row muted">
                  （在上方工具区输入关键词搜 skills.sh，或用 CLI：nx-rh skill hub remote install owner/repo）
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      <CliHints module="skills" only={['skill.hub.remote.', 'skill.hub.search', 'skill.hub.refresh']} />

      {preview ? (
        <RemoteInstallDialog
          source={preview.source}
          skills={preview.skills}
          picked={preview.picked}
          onTogglePick={togglePick}
          onClose={() => setPreview(null)}
          onDone={(msg: string) => {
            setPreview(null);
            toast(msg);
            void refresh();
          }}
        />
      ) : null}
      {dlgNode}
    </div>
  );
}
