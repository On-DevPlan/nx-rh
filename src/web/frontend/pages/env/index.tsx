// 环境变量：Windows 持久化变量（用户级 / 系统级）的查看与编辑。
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/ui/index.js';

interface Row {
  name: string;
  scope?: string;
  shadow?: boolean;
  concat?: boolean;
  duplicate?: boolean;
  user?: { kind: string; value: string };
  system?: { kind: string; value: string };
}

export default function EnvPage() {
  const toast = useToast();
  const [status, setStatus] = useState<any>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [scope, setScope] = useState<'user' | 'system'>('user');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([
        api<any>('/api/env/status'),
        api<any>('/api/env').catch(() => ({ merged: [] })),
      ]);
      setStatus(s);
      setRows(d.merged || d.values || []);
      setError('');
    } catch (e) {
      setError(String((e as Error)?.message || e));
    }
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const save = async () => {
    if (!name.trim()) return;
    try {
      await api(`/api/env/${encodeURIComponent(name.trim())}`, {
        method: 'PUT',
        body: { value, scope },
      });
      toast(`已写入 ${name}`);
      setName('');
      setValue('');
      await load();
    } catch (e) {
      toast(String((e as Error)?.message || e));
    }
  };

  const remove = async (n: string) => {
    if (!window.confirm(`删除环境变量 ${n}（${scope} 级）？`)) return;
    try {
      await api(`/api/env/${encodeURIComponent(n)}?scope=${scope}`, { method: 'DELETE' });
      toast(`已删除 ${n}`);
      await load();
    } catch (e) {
      toast(String((e as Error)?.message || e));
    }
  };

  const filtered = rows.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>环境变量</h1>
          <p className="muted">
            {status?.supported
              ? `平台 ${status.platform} · ${status.elevated ? '已提权' : '未提权（系统级只读）'} · 快照 ${status.snapshotDir}`
              : status
                ? `只支持 Windows（当前: ${status.platform}）`
                : '正在探测驱动…'}
          </p>
        </div>
        <button className="btn ghost" onClick={() => load()}>
          刷新
        </button>
      </div>

      {error ? <div className="card error">{error}</div> : null}

      <section className="card">
        <h2>写入 / 覆盖</h2>
        <div className="row">
          <input className="input" placeholder="变量名" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="值" value={value} onChange={(e) => setValue(e.target.value)} />
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value as 'user' | 'system')}>
            <option value="user">用户级</option>
            <option value="system">系统级</option>
          </select>
          <button className="btn" onClick={save}>
            写入
          </button>
        </div>
      </section>

      <section className="card">
        <div className="row">
          <h2 style={{ flex: 1 }}>变量（{filtered.length}）</h2>
          <input className="input" placeholder="过滤名称" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th>名称</th>
              <th>来源</th>
              <th>类型</th>
              <th>值</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const v = r.user || r.system;
              const mark = r.shadow ? '遮蔽' : r.concat ? '拼接' : r.duplicate ? '相同' : '';
              return (
                <tr key={r.name}>
                  <td className="mono">{r.name}</td>
                  <td>
                    {r.user && r.system ? '用户 + 系统' : r.user ? '用户级' : '系统级'}
                    {mark ? <span className="badge" style={{ marginLeft: 6 }}>{mark}</span> : null}
                  </td>
                  <td className="muted">{v?.kind === 'ExpandString' ? 'expand' : 'string'}</td>
                  <td className="mono ellipsis" title={v?.value}>
                    {v?.value}
                  </td>
                  <td>
                    <button className="btn ghost" onClick={() => remove(r.name)}>
                      删除
                    </button>
                  </td>
                </tr>
              );
            })}
            {!filtered.length ? (
              <tr>
                <td colSpan={5} className="muted">
                  （没有变量 / 尚未读取）
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </section>
    </div>
  );
}
