// 请求流：一行一次 MCP 往返，点开看完整往返（参数 + 返回 / 错误）。
//
// 为什么要点开：表格只能放时间/服务器/方法/耗时，而排查时真正要看的是
// 「我当时传了什么」「它到底返回了什么」。之前表格把这两样都丢了——错误被
// 截成「fetch fai…」，成功的返回只剩一个 ✓，等于没有信息。
//
// 数据分两步取：列表（listFlows）只有元信息，正文按需 `GET /api/mcp/flow/:id`。
// 这样 SSE 触发的列表刷新始终很小，正文只在用户真正点开那一条时传输。
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client.js';
import { Copyable, Modal, useToast } from '../../../components/ui/index.js';
import { useLiveTopic } from '../../../api/live.js';

export interface FlowEntry {
  id: number;
  at: string;
  server: string;
  transport: string;
  method: string;
  ok: boolean;
  durationMs: number;
  error?: string;
  resultSummary?: unknown;
  /** 返回正文超过上限，服务端没有保留全量 */
  truncated?: boolean;
}

interface Props {
  flows: FlowEntry[];
  onRefresh: () => void | Promise<void>;
  onClear: () => void | Promise<void>;
}

/** 流里那条「这次到底成了什么」的一句话摘要（成功的流也要有东西可看）。 */
function outcomeOf(f: FlowEntry): string {
  if (!f.ok) return f.error || '（失败，无错误信息）';
  const s = f.resultSummary;
  if (s && typeof s === 'object' && !Array.isArray(s)) {
    const bits = Object.entries(s as Record<string, unknown>)
      .filter(([k]) => k !== 'serverInfo')
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
    if (bits.length) return bits.join(' · ');
  }
  return '成功';
}

export function FlowList({ flows, onRefresh, onClear }: Props) {
  const toast = useToast();
  const [openId, setOpenId] = useState<number | null>(null);

  // 别的通道（CLI / 另一个面板标签页）也会写流：SSE 一到就刷新，
  // 不再要求用户手点「刷新」才发现新记录。
  // 一次探查会连发多条（每个方法一条），300ms 合并成一次请求。
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useRef(onRefresh);
  useEffect(() => {
    refresh.current = onRefresh;
  }, [onRefresh]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // 稳定引用：useLiveTopic 的 effect 依赖它，每次渲染换新函数会反复退订/重订
  const onLive = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh.current(), 300);
  }, []);
  useLiveTopic('mcp', onLive);

  const clear = useCallback(async () => {
    await onClear();
    setOpenId(null);
    toast('请求流已清空');
  }, [onClear, toast]);

  return (
    <>
      <div className="row mcp-flow-head">
        <h2>请求流（{flows.length}）</h2>
        <div className="row">
          <button className="btn ghost small" onClick={() => void onRefresh()}>
            刷新
          </button>
          <button className="btn ghost small" onClick={() => void clear()} disabled={!flows.length}>
            清空
          </button>
        </div>
      </div>
      <table className="tbl dense mcp-flows">
        <thead>
          <tr>
            <th>时间</th>
            <th>服务器 / 方法</th>
            <th>结果</th>
            <th>耗时</th>
            <th>摘要</th>
          </tr>
        </thead>
        <tbody>
          {flows.map((f) => (
            <tr
              key={f.id}
              className={'mcp-flow-row' + (openId === f.id ? ' active' : '')}
              tabIndex={0}
              role="button"
              title="点开看这次往返的参数与返回"
              onClick={() => setOpenId(f.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setOpenId(f.id);
                }
              }}
            >
              <td className="muted mono">{f.at.slice(11, 19)}</td>
              {/* 服务器与方法合成一列：这栏只有 ~490px，六列时方法名会被截成
                  `resources/templates…`，而排查时方法名恰恰是最该完整显示的。 */}
              <td>
                <div className="mcp-flow-target">
                  <span className="mono">{f.method}</span>
                  <span className="muted">{f.server}</span>
                </div>
              </td>
              <td>{f.ok ? '✓' : '✗'}</td>
              <td className="muted">{f.durationMs}ms</td>
              <td className={f.ok ? 'muted' : 'bad'} title={outcomeOf(f)}>
                {outcomeOf(f)}
              </td>
            </tr>
          ))}
          {!flows.length ? (
            <tr>
              <td className="muted" colSpan={5}>
                （还没有请求）
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>

      {openId !== null ? <FlowDetail id={openId} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

// ─── 单次往返的完整内容 ────────────────────────────────────────────────

/** 点开时才取正文：失败就地显示（记录可能已被清空或超出保留上限）。 */
function FlowDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    setD(null);
    setErr('');
    void api<any>('/api/mcp/flow/' + id)
      .then((r) => {
        if (alive) setD(r);
      })
      .catch((e) => {
        if (alive) setErr(String((e as Error)?.message || e));
      });
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <Modal title={d ? `${d.method} · ${d.server}` : `流 #${id}`} onClose={onClose}>
      {err ? <div className="mcp-alert error">{err}</div> : null}
      {!d && !err ? <p className="muted">读取中…</p> : null}
      {d ? (
        <>
          <dl className="kv mcp-facts mcp-flow-facts">
            <Fact k="时间" v={String(d.at).replace('T', ' ').slice(0, 19)} />
            <Fact k="服务器" v={`${d.server}（${d.transport}）`} />
            <Fact k="方法" v={d.method} />
            <Fact k="结果" v={d.ok ? `✓ 成功 · ${d.durationMs}ms` : `✗ 失败 · ${d.durationMs}ms`} />
          </dl>

          <Block title="参数" text={jsonText(d.params)} />
          {d.ok ? (
            <Block title="返回" text={jsonText(d.result)} />
          ) : (
            <Block title="错误" text={d.error || '（没有错误信息）'} tone="bad" />
          )}
        </>
      ) : null}
    </Modal>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: 'contents' }}>
      <dt className="muted">{k}</dt>
      <dd className="mono">{v}</dd>
    </div>
  );
}

function Block({ title, text, tone }: { title: string; text: string; tone?: 'bad' }) {
  return (
    <div className="mcp-flow-block">
      <div className="row mcp-flow-block-head">
        <span className="muted">{title}</span>
        <Copyable text={text} className="btn small ghost">
          复制
        </Copyable>
      </div>
      <pre className={'code-block' + (tone === 'bad' ? ' bad' : '')}>{text}</pre>
    </div>
  );
}

function jsonText(v: unknown): string {
  if (v === undefined) return '（无）';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v, null, 2) ?? '（无）';
  } catch {
    return String(v);
  }
}
