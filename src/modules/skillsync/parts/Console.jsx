// 终端面板：WS 承载 + 帧渲染 + 键位 + 尺寸上报。
//
// 协议（与 core/interactive.js 一致）：
//   收 ready / frame / pong / error；发 hello / key / resize / ping。
// 画面永远是服务端整帧重推，前端不维护增量状态——重连后第一帧就是全量，
// 因此「断线重连」不需要补丁逻辑，只需要把会话 id 重新接上。
import { useCallback, useEffect, useRef, useState } from 'react';

const KEYMAP = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ' ': 'space',
  Enter: 'enter',
  Escape: 'esc',
  Tab: 'tab',
  Backspace: 'backspace',
};

const STATUS_TEXT = {
  connecting: '连接中…',
  open: '已连接',
  lost: '连接已断开',
  gone: '会话已结束（服务可能重启过，请新建会话）',
};

const ITEM_MARK = { ok: '✓', skipped: '·', would: '→', blocked: '!', failed: '✖' };

// 逐条清单：按平台分组，每行「状态 · skill · 目标路径 / 失败原因」。
// apply 过程中和结束后都用同一个组件，保证「过程」与「结果」是同一种读法。
function ItemList({ items }) {
  const groups = new Map();
  for (const it of items || []) {
    if (!groups.has(it.platform)) groups.set(it.platform, []);
    groups.get(it.platform).push(it);
  }
  return [...groups].map(([platform, list]) => (
    <div key={platform} className="term-res-group">
      <div className="term-res-grouphead">
        {platform} <span className="muted">{list.length} 项</span>
      </div>
      {list.map((it, i) => {
        const where = it.status === 'failed' || it.status === 'blocked' ? it.reason : it.target;
        return (
          <div key={`${platform}-${i}`} className={'term-res-row ' + it.status}>
            <span className="term-res-mark">{ITEM_MARK[it.status] || '·'}</span>
            <span className="term-res-skill">{it.skill}</span>
            <span className="term-res-plat">{it.platform}</span>
            <span className="term-res-where" title={where || ''}>{where || ''}</span>
          </div>
        );
      })}
    </div>
  ));
}

function Counts({ counts }) {
  const c = counts || {};
  return (
    <div className="term-counts">
      <span className="ok">成功 {c.ok ?? 0}</span>
      <span className="skipped">跳过 {c.skipped ?? 0}</span>
      <span className="blocked">阻塞 {c.blocked ?? 0}</span>
      <span className="failed">失败 {c.failed ?? 0}</span>
      {c.would ? <span className="would">将变更 {c.would}</span> : null}
    </div>
  );
}

function ResultBlock({ result }) {
  if (!result) return null;
  if (result.cancelled) return <div className="term-summary">已取消：没有写入任何文件（勾选保留，下次进入还在）</div>;
  return (
    <div className="term-result">
      <div className="term-result-head">
        {result.dryRun ? '预演（未落盘）' : '已写入'}
        <Counts counts={result.counts} />
      </div>
      <ItemList items={result.items} />
      {result.command ? <div className="muted">可重放: {result.command}</div> : null}
    </div>
  );
}

// 上次 apply 的结果：进入会话即可回看，不用重跑（数据来自 store.wizards，不是会话内存）。
function PreviousBlock({ previous }) {
  if (!previous) return null;
  return (
    <details className="term-prev">
      <summary>
        上次 apply · {previous.at || '未知时间'} {previous.dryRun ? '（预演）' : ''}
        <Counts counts={previous.counts} />
      </summary>
      <ItemList items={previous.items} />
    </details>
  );
}

function ProgressBlock({ progress }) {
  if (!progress) return null;
  const pct = progress.total ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  const current = progress.items?.[progress.items.length - 1];
  return (
    <div className="term-progress">
      <div className="term-progress-head">
        {progress.phase === 'running' ? '同步中' : progress.phase === 'done' ? '同步结束' : '同步失败'}
        {' · '}
        {progress.done}/{progress.total || '?'}
        {current ? <span className="muted"> · {current.skill} → {current.platform}</span> : null}
      </div>
      <div className="term-bar"><i style={{ width: pct + '%' }} /></div>
      <div className="term-progress-list">
        {(progress.items || []).slice(-6).map((it, i) => {
          const where = it.status === 'failed' || it.status === 'blocked' ? it.reason : it.target;
          return (
            <div key={i} className={'term-res-row ' + it.status}>
              <span className="term-res-mark">{ITEM_MARK[it.status] || '·'}</span>
              <span className="term-res-skill">{it.skill}</span>
              <span className="term-res-plat">{it.platform}</span>
              <span className="term-res-where" title={where || ''}>{where || ''}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Console({ sessionId, wsPath, onDone }) {
  const [frame, setFrame] = useState(null);
  const [status, setStatus] = useState('connecting');
  const [note, setNote] = useState('');
  const wsRef = useRef(null);
  const wrapRef = useRef(null);
  const probeRef = useRef(null);
  const lastSize = useRef({ cols: 0, rows: 0 });
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const measure = useCallback(() => {
    const box = wrapRef.current;
    const probe = probeRef.current;
    if (!box || !probe) return null;
    const cw = probe.getBoundingClientRect().width / 10 || 8;
    const cols = Math.max(40, Math.min(200, Math.floor((box.clientWidth - 32) / cw)));
    const rows = Math.max(12, Math.min(60, Math.floor((box.clientHeight - 140) / 20)));
    return { cols, rows };
  }, []);

  // 连接 + 断线重连（指数退避，最多 5 次）；会话没了就不再重试
  useEffect(() => {
    let disposed = false;
    let ws = null;
    let timer = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
      setStatus(attempt ? `重连中 (${attempt}/5)` : 'connecting');
      ws = new WebSocket(proto + window.location.host + wsPath);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setStatus('open');
        const size = measure();
        if (size) {
          lastSize.current = size;
          ws.send(JSON.stringify({ v: 1, type: 'hello', ...size }));
        }
      };
      ws.onmessage = (evt) => {
        let msg;
        try { msg = JSON.parse(evt.data); } catch { return; }
        if (msg.type === 'ready') setStatus('open');
        else if (msg.type === 'frame') {
          setFrame(msg.frame);
          setStatus('open');
          if (msg.frame?.mode === 'done') onDoneRef.current?.();
        } else if (msg.type === 'error') {
          setNote(msg.message || msg.code || '错误');
          if (msg.code === 'SESSION_GONE') {
            disposed = true;
            setStatus('gone');
          }
        }
      };
      ws.onclose = () => {
        wsRef.current = null;
        if (disposed) return;
        if (attempt >= 5) { setStatus('lost'); return; }
        attempt += 1;
        setStatus(`重连中 (${attempt}/5)`);
        timer = setTimeout(connect, Math.min(8000, 500 * 2 ** attempt));
      };
      ws.onerror = () => { /* 交给 onclose 统一重试 */ };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      try { ws?.close(); } catch { /* noop */ }
    };
  }, [wsPath, measure]);

  // 尺寸变化：测量 → 上报。服务端只改渲染宽度（不重排内容），"窗口变化"在语义层就是这一件事。
  useEffect(() => {
    const box = wrapRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    let t = null;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        const size = measure();
        if (!size) return;
        if (size.cols === lastSize.current.cols && size.rows === lastSize.current.rows) return;
        lastSize.current = size;
        const ws = wsRef.current;
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ v: 1, type: 'resize', ...size }));
      }, 150);
    });
    ro.observe(box);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [measure]);

  const send = useCallback((msg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ v: 1, ...msg }));
  }, []);

  const onKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.ctrlKey && (e.key === 'c' || e.key === 'C')) {
      e.preventDefault();
      send({ type: 'key', key: 'esc' });
      return;
    }
    const named = KEYMAP[e.key];
    if (named) {
      e.preventDefault();
      send({ type: 'key', key: named });
      return;
    }
    if (e.ctrlKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      send({ type: 'key', key: 'all' });
      return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      send({ type: 'key', key: 'char', ch: e.key });
    }
  };

  const step = frame?.step;
  const confirm = frame?.mode === 'confirm';
  const done = frame?.mode === 'done' || frame?.mode === 'error';

  return (
    <div
      className="term-panel"
      ref={wrapRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onClick={(e) => e.currentTarget.focus()}
    >
      <span className="term-probe" ref={probeRef} aria-hidden="true">MMMMMMMMMM</span>

      <div className="term-head">
        <span className={'term-dot ' + status} />
        <span>{frame?.title || '终端'}</span>
        {step ? <span className="muted">step {step.index}/{step.total} · {step.name}</span> : null}
        <span className="term-status">{STATUS_TEXT[status] || status}</span>
        <span className="muted term-sid">{sessionId}</span>
      </div>

      <div className="term-screen">
        {!frame ? <div className="muted">等待服务端首帧…</div> : null}
        {frame?.prompt ? <div className="term-prompt">{frame.prompt}</div> : null}
        {frame?.error ? <div className="term-errorline">{frame.error}</div> : null}
        {frame?.previous ? <PreviousBlock previous={frame.previous} /> : null}

        {(frame?.items || []).map((item, i) => (
          <div
            key={item.id}
            className={'term-item' + (item.cursor ? ' on' : '') + (item.disabled ? ' off' : '')}
            onClick={(e) => {
              e.stopPropagation();
              send({ type: 'key', key: 'cursor', ch: String(i) });
              wrapRef.current?.focus?.();
            }}
          >
            <span className="term-cursor">{item.cursor ? '❯' : ' '}</span>
            <button
              type="button"
              className="term-box"
              title={confirm ? 'enter 确认' : '空格切换'}
              onClick={(e) => {
                e.stopPropagation();
                if (!item.disabled && !confirm) send({ type: 'key', key: 'toggle', ch: String(i) });
              }}
            >
              {item.disabled ? '×' : item.checked ? '◉' : '○'}
            </button>
            <span className="term-label">{item.label}</span>
            {item.detail ? <span className="term-detail">{item.detail}</span> : null}
            {item.hint ? <span className="term-hint">{item.hint}</span> : null}
          </div>
        ))}

        {frame?.summary ? <div className="term-summary">{frame.summary}</div> : null}
        {frame?.progress ? <ProgressBlock progress={frame.progress} /> : null}
        {frame?.result ? <ResultBlock result={frame.result} /> : null}
        {note ? <div className="term-errorline">{note}</div> : null}
        {status === 'gone' ? (
          <div className="term-errorline">会话已结束。回左侧新建会话即可，之前的勾选会从本地 store 恢复。</div>
        ) : null}
      </div>

      <div className="term-foot">
        <span className="muted">{frame?.keys || ''}</span>
        {done ? <span className="muted">· 可直接关闭此会话</span> : null}
      </div>
    </div>
  );
}
