// 「Skill 同步」页：Hub → 平台 → apply 的交互承载。
//
// 不做通用终端：没有命令输入，也没有 flow 选择；页面只承载一个向导。
// 会话 id 存 localStorage：刷新页面直接续上；服务重启后会话没了，
// 新建会话时 driver 从 store 恢复勾选（这就是「下次进入勾选还在」）。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../web/frontend/api/client.js';
import { useStore } from '../../web/frontend/store.jsx';
import Console from './parts/Console.jsx';

const LS_KEY = 'nx-rh-skill-sync';

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  } catch {
    return null;
  }
}

export default function SkillSyncView() {
  const { afterWrite } = useStore();
  const [sessions, setSessions] = useState([]);
  const [active, setActive] = useState(null);
  const [err, setErr] = useState('');
  const restored = useRef(false);

  const refresh = useCallback(async () => {
    const s = await api('/api/skill-sync/sessions');
    setSessions(s);
    return s;
  }, []);

  const save = (next) => {
    setActive(next);
    try {
      if (next) localStorage.setItem(LS_KEY, JSON.stringify({ id: next.id, ws: next.ws }));
      else localStorage.removeItem(LS_KEY);
    } catch { /* 隐私模式：仅影响刷新续接 */ }
  };

  const open = useCallback(async () => {
    setErr('');
    try {
      const d = await api('/api/skill-sync/sessions', { method: 'POST', body: {} });
      save({ id: d.id, ws: d.ws });
      await refresh();
    } catch (e) {
      setErr(e.message);
    }
  }, [refresh]);

  const close = useCallback(async (id) => {
    await api(`/api/skill-sync/sessions/${id}`, { method: 'DELETE' }).catch(() => null);
    if (active?.id === id) save(null);
    await refresh().catch(() => null);
  }, [active, refresh]);

  // 刷新续接：先问服务端这个会话还在不在；不在就静默丢弃（勾选仍由 store 恢复）
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    refresh().catch((e) => setErr(e.message));
    const saved = readSaved();
    if (!saved?.id) return;
    api(`/api/skill-sync/sessions/${saved.id}`)
      .then((d) => setActive({ id: d.id, ws: d.ws }))
      .catch(() => { try { localStorage.removeItem(LS_KEY); } catch { /* noop */ } });
  }, [refresh]);

  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h2>Skill 同步</h2>
          <div className="page-desc">
            把 Skill Hub 里的 skills 同步到各用户平台：选来源 → 选平台 → apply 确认。
            勾选会持久化（下次进入仍在）；apply 之前不写任何文件，取消同样不落盘。
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={open}>新建同步会话</button>
          <button className="btn" onClick={() => refresh().catch((e) => setErr(e.message))}>刷新</button>
        </div>
      </div>

      {err ? <div className="card term-error">{err}</div> : null}

      <div className="term-layout">
        <aside className="term-side">
          <div className="colhead"><h3>会话 {sessions.length}</h3></div>
          {sessions.length === 0 ? <div className="muted">（没有活动会话，点右上角新建）</div> : null}
          {sessions.map((s) => (
            <div key={s.id} className={'term-session' + (active?.id === s.id ? ' active' : '')}>
              <button className="linkish" onClick={() => save({ id: s.id, ws: s.ws })}>
                {s.cols}×{s.rows}
                <span className="muted"> {s.clients} 端 · {s.finished ? '已结束' : '进行中'}</span>
              </button>
              <button className="linkish danger" title="关闭会话（不影响已持久化的勾选）" onClick={() => close(s.id)}>关闭</button>
            </div>
          ))}
          <div className="term-hintbox">
            同一会话可多端同时查看；按键串行处理，apply 只会执行一次。
            空闲 30 分钟自动回收（勾选不受影响）。
          </div>
        </aside>

        <section className="term-main">
          {active ? (
            <Console
              key={active.id}
              sessionId={active.id}
              wsPath={active.ws}
              onDone={() => { afterWrite(); refresh().catch(() => null); }}
            />
          ) : (
            <div className="card muted">新建同步会话后开始：选 Hub → 选平台 → apply。</div>
          )}
        </section>
      </div>
    </>
  );
}
