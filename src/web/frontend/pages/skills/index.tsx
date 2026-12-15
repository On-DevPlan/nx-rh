// Skill：订阅源健康、skill 清单与迁移状态、批量迁移 / 撤销、远程订阅。
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useStore, useWrite } from '../../store.js';
import { useToast } from '../../components/ui/index.js';

export default function SkillsPage() {
  const { boot } = useStore();
  const write = useWrite();
  const toast = useToast();
  const [data, setData] = useState<any>(null);
  const [remote, setRemote] = useState<any>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const d = await api<any>('/api/skills');
    setData(d);
    api<any>('/api/skills/remote').then(setRemote, () => setRemote(null));
  }, []);

  useEffect(() => {
    load().catch((e) => toast(String(e?.message || e)));
  }, [load, toast]);

  const rows: any[] = useMemo(() => {
    const list = data?.skills || [];
    return q ? list.filter((s: any) => s.name.toLowerCase().includes(q.toLowerCase())) : list;
  }, [data, q]);

  const toggle = (name: string) =>
    setSel((s) => (s.includes(name) ? s.filter((x) => x !== name) : [...s, name]));

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await write(fn);
      toast(`${label} 完成`);
      setSel([]);
      await load();
    } catch (e) {
      toast(`${label} 失败: ${String((e as Error)?.message || e)}`);
    } finally {
      setBusy('');
    }
  };

  const migrate = (to: 'user' | 'project') =>
    run(`迁移到${to === 'user' ? '用户级' : '项目级'}`, () =>
      api('/api/skills/migrate', { method: 'POST', body: { name: sel, to } }),
    );

  const unmigrate = (to: 'user' | 'project') =>
    run('撤销迁移', () => api('/api/skills/unmigrate', { method: 'POST', body: { name: sel, to } }));

  const refresh = () => run('刷新订阅源快照', () => api('/api/skills/refresh', { method: 'POST', body: {} }));

  if (!data) return <div className="empty">正在扫描订阅源…</div>;

  const enabledPlatforms: string[] = (boot?.settings.platforms as string[]) || [];
  const cellsOf = (row: any) => (row.cells || []).filter((c: any) => enabledPlatforms.includes(c.platform));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Skill</h1>
          <p className="muted">
            {data.sources.length} 个订阅源 · 主源 {data.hub?.path || '（未设置）'} · 冲突{' '}
            {data.summary?.conflicts ?? 0} · 重复 {data.summary?.duplicates ?? 0}
          </p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={refresh} disabled={!!busy}>
            {busy === '刷新订阅源快照' ? '刷新中…' : '刷新快照'}
          </button>
        </div>
      </div>

      {data.hubProblems?.length ? (
        <section className="card warn">
          <h2>订阅源问题</h2>
          {data.hubProblems.map((p: any) => (
            <div key={p.path + p.kind}>
              {p.reason} —— <span className="mono">{p.path}</span>
            </div>
          ))}
        </section>
      ) : null}

      <section className="card">
        <div className="row">
          <h2 style={{ flex: 1 }}>skill（{rows.length}）</h2>
          <input className="input" placeholder="搜索名称" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" disabled={!sel.length || !!busy} onClick={() => migrate('user')}>
            迁移到用户级（{sel.length}）
          </button>
          <button className="btn" disabled={!sel.length || !!busy} onClick={() => migrate('project')}>
            迁移到项目级
          </button>
          <button className="btn ghost" disabled={!sel.length || !!busy} onClick={() => unmigrate('user')}>
            撤销
          </button>
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 32 }} />
              <th>名称</th>
              <th>来源</th>
              <th>描述</th>
              <th>安装状态</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>
                  <input type="checkbox" checked={sel.includes(r.name)} onChange={() => toggle(r.name)} />
                </td>
                <td className="mono">
                  {r.name}
                  {r.conflict ? <span className="badge" style={{ marginLeft: 6 }}>{r.conflict.kind}</span> : null}
                  {r.upstream?.spec ? <span className="badge" style={{ marginLeft: 6 }}>remote</span> : null}
                </td>
                <td className="muted ellipsis" title={r.source}>
                  {short(r.source)}
                </td>
                <td className="muted ellipsis" title={r.description}>
                  {(r.description || '').slice(0, 80)}
                </td>
                <td>
                  {cellsOf(r).map((c: any) => (
                    <span key={c.platform + c.scope} className={'chip' + (c.on ? ' on' : '')}>
                      {c.platformName || c.platform}·{c.scope === 'user' ? 'U' : 'P'}
                      {c.on ? (c.linkType ? '⇢' : '●') : '○'}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={5} className="muted">
                  （订阅源里还没有 skill）
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>

      {data.orphans?.length ? (
        <section className="card">
          <h2>不在订阅源的平台副本（{data.orphans.length}）</h2>
          <p className="muted">提交到订阅源：nx-rh skill hub submit --all；逐个看：nx-rh skill show &lt;name&gt;</p>
          <table className="tbl">
            <thead>
              <tr>
                <th>名称</th>
                <th>所在目录</th>
              </tr>
            </thead>
            <tbody>
              {data.orphans.map((o: any) => (
                <tr key={o.name}>
                  <td className="mono">{o.name}</td>
                  <td className="muted mono ellipsis">
                    {(o.cells || []).map((c: any) => `${c.platform}·${c.scope}`).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="card">
        <h2>远程订阅（{remote?.skills?.length ?? 0}）</h2>
        {remote?.skills?.length ? (
          <table className="tbl">
            <thead>
              <tr>
                <th>名称</th>
                <th>上游</th>
                <th>版本</th>
              </tr>
            </thead>
            <tbody>
              {remote.skills.map((s: any) => (
                <tr key={s.name}>
                  <td className="mono">{s.name}</td>
                  <td className="muted mono">
                    {s.spec || s.upstream?.spec || '—'}
                    {s.ref ? '@' + s.ref : ''}
                  </td>
                  <td className="muted mono">{String(s.hash || '').slice(0, 8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">
            还没有导入外部 skill。导入：<code>nx-rh skill hub remote import owner/repo</code>
          </p>
        )}
        <p className="muted">
          检查更新：<code>nx-rh skill remote check</code>；更新：<code>nx-rh skill remote update</code>
        </p>
      </section>
    </div>
  );
}

function short(p: string): string {
  const parts = String(p || '').split(/[\\/]/).filter(Boolean);
  return parts.slice(-2).join('/');
}
