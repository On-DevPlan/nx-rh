// MCP 调试工作台：配置 → 探查契约（MCP 版 Swagger）→ 触发调用 → 请求流。
//
// 三栏动线：左边服务器与配置，中间契约（tools / prompts / resources），右边调用结果与流。
// 「像 harness 一样真的跑一次」是这页的核心：任何工具/提示词都能带参数点一下，
// 返回原始 JSON，同时把这次往返记进右侧流（方法、参数、耗时、结果摘要）。
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/ui/index.js';

type Tab = 'tools' | 'prompts' | 'resources';

export default function McpPage() {
  const toast = useToast();
  const [servers, setServers] = useState<any[]>([]);
  const [config, setConfig] = useState('');
  const [active, setActive] = useState('');
  const [inspect, setInspect] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('tools');
  const [target, setTarget] = useState<any>(null);
  const [argsText, setArgsText] = useState('{}');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [flows, setFlows] = useState<any[]>([]);
  const [busy, setBusy] = useState('');

  const loadServers = useCallback(async () => {
    const list = await api<any[]>('/api/mcp/servers');
    setServers(list);
    if (!active && list.length) setActive(list[0].name);
  }, [active]);

  const loadConfig = useCallback(async () => {
    const cfg = await api<any>('/api/mcp/config');
    setConfig(JSON.stringify(cfg, null, 2));
  }, []);

  const loadFlows = useCallback(async () => {
    setFlows(await api<any[]>('/api/mcp/flow?limit=40'));
  }, []);

  useEffect(() => {
    loadServers().catch((e) => setError(String(e?.message || e)));
    loadConfig().catch(() => {});
    loadFlows().catch(() => {});
  }, [loadServers, loadConfig, loadFlows]);

  const saveConfig = async () => {
    let parsed: any;
    try {
      parsed = JSON.parse(config);
    } catch (e) {
      toast('配置不是合法 JSON: ' + String((e as Error)?.message || e));
      return;
    }
    try {
      await api('/api/mcp/config', { method: 'POST', body: parsed.mcpServers ? parsed : { mcpServers: parsed } });
      toast('配置已保存');
      setInspect(null);
      await loadServers();
    } catch (e) {
      toast(String((e as Error)?.message || e));
    }
  };

  const doInspect = async (server = active) => {
    if (!server) return;
    setBusy('inspect');
    setError('');
    try {
      const d = await api<any>('/api/mcp/inspect', { method: 'POST', body: { server } });
      setInspect(d);
      setTarget(null);
      setResult(null);
      await loadFlows();
    } catch (e) {
      setInspect(null);
      setError(String((e as Error)?.message || e));
    } finally {
      setBusy('');
      await loadServers().catch(() => {});
    }
  };

  const items = useMemo(() => {
    if (!inspect) return [];
    if (tab === 'tools') return inspect.tools || [];
    if (tab === 'prompts') return inspect.prompts || [];
    return inspect.resources || [];
  }, [inspect, tab]);

  const pick = (item: any) => {
    setTarget(item);
    setResult(null);
    setArgsText(JSON.stringify(sampleArgs(tab, item), null, 2));
  };

  const runTarget = async () => {
    if (!target) return;
    let args: any = {};
    if (argsText.trim()) {
      try {
        args = JSON.parse(argsText);
      } catch (e) {
        toast('参数不是合法 JSON: ' + String((e as Error)?.message || e));
        return;
      }
    }
    setBusy('run');
    setError('');
    try {
      let d: any;
      if (tab === 'tools') {
        d = await api<any>('/api/mcp/call', {
          method: 'POST',
          body: { server: active, tool: target.name, args },
        });
      } else if (tab === 'prompts') {
        d = await api<any>('/api/mcp/prompt', {
          method: 'POST',
          body: { server: active, prompt: target.name, args },
        });
      } else {
        d = await api<any>('/api/mcp/read', {
          method: 'POST',
          body: { server: active, uri: target.uri },
        });
      }
      setResult(d);
    } catch (e) {
      setResult({ error: String((e as Error)?.message || e) });
    } finally {
      setBusy('');
      await loadFlows().catch(() => {});
    }
  };

  const disconnect = async () => {
    await api('/api/mcp/disconnect', { method: 'POST', body: { server: active } });
    toast('已断开 ' + active);
    setInspect(null);
    await loadServers();
  };

  return (
    <div className="page mcp">
      <div className="page-head">
        <div>
          <h1>MCP 调试</h1>
          <p className="muted">
            用真实 MCP 客户端连接服务器，列出它提供的 tools / prompts / resources，并直接触发——
            相当于 MCP 版的 Swagger + 控制台。
          </p>
        </div>
        <button className="btn ghost" onClick={() => loadFlows()}>
          刷新流
        </button>
      </div>

      {error ? <div className="card error">{error}</div> : null}

      <div className="mcp-grid">
        <section className="card">
          <h2>服务器（{servers.length}）</h2>
          <ul className="mcp-list">
            {servers.map((s) => (
              <li key={s.name} className={s.name === active ? 'active' : ''}>
                <button className="link" onClick={() => { setActive(s.name); doInspect(s.name); }}>
                  <span className="mono">{s.name}</span>
                  <span className="muted">{s.transport}</span>
                  <span className={s.connected ? 'dot on' : 'dot'} />
                </button>
                <div className="muted ellipsis mono" title={s.target}>
                  {s.target}
                </div>
              </li>
            ))}
            {!servers.length ? <li className="muted">（还没有配置服务器）</li> : null}
          </ul>

          <h2 style={{ marginTop: 18 }}>配置（mcpServers）</h2>
          <textarea
            className="input mono code"
            rows={14}
            value={config}
            onChange={(e) => setConfig(e.target.value)}
            spellCheck={false}
          />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" onClick={saveConfig}>
              保存配置
            </button>
            <button className="btn ghost" disabled={!active} onClick={() => doInspect()}>
              {busy === 'inspect' ? '探查中…' : '探查'}
            </button>
            <button className="btn ghost" disabled={!active} onClick={disconnect}>
              断开
            </button>
          </div>
        </section>

        <section className="card">
          {!inspect ? (
            <div className="muted" style={{ padding: 24 }}>
              选择左侧服务器并点「探查」，这里会列出它的能力契约。
            </div>
          ) : (
            <>
              <h2>
                {inspect.server} <span className="muted">· {inspect.transport} · {inspect.elapsedMs}ms</span>
              </h2>
              <p className="muted mono">
                {inspect.serverInfo ? `${inspect.serverInfo.name}@${inspect.serverInfo.version}` : '（无 serverInfo）'}
                {' · capabilities: '}
                {Object.keys(inspect.capabilities || {}).join(', ') || '（无）'}
              </p>
              {inspect.instructions ? <pre className="code-block">{inspect.instructions}</pre> : null}

              <div className="tabs">
                {(
                  [
                    ['tools', `工具 ${inspect.tools.length}`],
                    ['prompts', `提示词 ${inspect.prompts.length}`],
                    ['resources', `资源 ${inspect.resources.length}`],
                  ] as Array<[Tab, string]>
                ).map(([id, label]) => (
                  <button key={id} className={'tab' + (tab === id ? ' active' : '')} onClick={() => { setTab(id); setTarget(null); }}>
                    {label}
                  </button>
                ))}
              </div>

              <ul className="mcp-list">
                {items.map((it: any) => (
                  <li key={it.name || it.uri} className={target === it ? 'active' : ''}>
                    <button className="link" onClick={() => pick(it)}>
                      <span className="mono">{it.name || it.uri}</span>
                      <span className="muted ellipsis">{String(it.description || it.title || '')}</span>
                    </button>
                  </li>
                ))}
                {!items.length ? <li className="muted">（这一类为空）</li> : null}
              </ul>
            </>
          )}
        </section>

        <section className="card">
          <h2>触发 / 结果</h2>
          {!target ? (
            <p className="muted">从中间选一个工具、提示词或资源。</p>
          ) : (
            <>
              <p className="mono">{target.name || target.uri}</p>
              <p className="muted">{target.description || ''}</p>
              {tab !== 'resources' ? (
                <>
                  <label className="muted">参数（JSON）</label>
                  <textarea
                    className="input mono code"
                    rows={8}
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    spellCheck={false}
                  />
                </>
              ) : null}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn" onClick={runTarget} disabled={busy === 'run'}>
                  {busy === 'run' ? '执行中…' : tab === 'tools' ? '调用工具' : tab === 'prompts' ? '渲染提示词' : '读取资源'}
                </button>
              </div>
              <pre className="code-block result">{result === null ? '（还没有结果）' : JSON.stringify(result, null, 2)}</pre>
            </>
          )}

          <h2 style={{ marginTop: 18 }}>请求流（{flows.length}）</h2>
          <table className="tbl dense">
            <tbody>
              {flows.map((f) => (
                <tr key={f.id}>
                  <td className="muted mono">{f.at.slice(11, 19)}</td>
                  <td className="mono ellipsis" title={f.server}>
                    {f.server}
                  </td>
                  <td className="mono">{f.method}</td>
                  <td>{f.ok ? '✓' : '✗'}</td>
                  <td className="muted">{f.durationMs}ms</td>
                  <td className="muted ellipsis" title={f.error || ''}>
                    {f.error || ''}
                  </td>
                </tr>
              ))}
              {!flows.length ? (
                <tr>
                  <td className="muted">（还没有请求）</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

// 参数草稿：tools 用 inputSchema 的 properties 生成空对象；prompts 用 arguments 列表。
function sampleArgs(tab: Tab, item: any): Record<string, unknown> {
  if (tab === 'tools') {
    const props = item?.inputSchema?.properties || {};
    const required: string[] = item?.inputSchema?.required || [];
    const out: Record<string, any> = {};
    for (const k of required) out[k] = sampleValue(props[k]);
    return out;
  }
  if (tab === 'prompts') {
    return Object.fromEntries((item?.arguments || []).map((a: any) => [a.name, '']));
  }
  return {};
}

function sampleValue(schema: any): unknown {
  if (!schema || typeof schema !== 'object') return '';
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  switch (schema.type) {
    case 'number':
    case 'integer':
      return 0;
    case 'boolean':
      return false;
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return '';
  }
}
