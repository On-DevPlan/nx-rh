// MCP 调试工作台：配置 → 探查契约（MCP 版 Swagger）→ 触发调用 → 请求流。
//
// 三栏动线：左边服务器与配置，中间契约（tools / prompts / resources），右边调用结果与流。
// 「像 harness 一样真的跑一次」是这页的核心：任何工具/提示词都能带参数点一下，
// 返回原始 JSON，同时把这次往返记进右侧流（方法、参数、耗时、结果摘要）。
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/ui/index.js';

type Tab = 'tools' | 'prompts' | 'resources';

// MCP 往返比普通接口慢得多：后端给 tools/call 的上限是 120s（service.ts 的
// CALL_TIMEOUT_MS），前端若用默认的 30s，就会出现「服务器 30s 才返回、页面先说超时」
// 这种自相矛盾的结果——流里记着 ✓，结果区却是红字。这里跟着后端的上限走。
const MCP_CALL_TIMEOUT_MS = 130_000;
const MCP_INSPECT_TIMEOUT_MS = 60_000;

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
  const [warnings, setWarnings] = useState<Array<{ method: string; error: string; unsupported: boolean }>>([]);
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
    // 进页面就自动探查第一台服务器：中间一栏「选一台点探查」的空白态
    // 让每次打开都要多点一次，而契约页本来就是这页的主体。
    void (async () => {
      try {
        const list = await api<any[]>('/api/mcp/servers');
        setServers(list);
        if (list.length) {
          setActive(list[0].name);
          await doInspect(list[0].name);
        }
      } catch (e) {
        setError(String((e as Error)?.message || e));
      }
    })();
    loadConfig().catch(() => {});
    loadFlows().catch(() => {});
    // 只跑一次：doInspect 用参数拿服务器名，不依赖 active。
    // 项目没有启用 react-hooks 插件，所以依赖数组写空是有意的。
  }, []);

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
      const d = await api<any>('/api/mcp/inspect', {
        method: 'POST',
        timeoutMs: MCP_INSPECT_TIMEOUT_MS,
        body: { server },
      });
      setInspect(d);
      setWarnings(d.warnings || []);
      setTarget(null);
      setResult(null);
      await loadFlows();
    } catch (e) {
      setInspect(null);
      setWarnings([]);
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
          timeoutMs: MCP_CALL_TIMEOUT_MS,
          body: { server: active, tool: target.name, args },
        });
      } else if (tab === 'prompts') {
        d = await api<any>('/api/mcp/prompt', {
          method: 'POST',
          timeoutMs: MCP_CALL_TIMEOUT_MS,
          body: { server: active, prompt: target.name, args },
        });
      } else {
        d = await api<any>('/api/mcp/read', {
          method: 'POST',
          timeoutMs: MCP_CALL_TIMEOUT_MS,
          body: { server: active, uri: target.uri },
        });
      }
      setResult(d);
    } catch (e) {
      // 失败也照常刷流：这次往返在服务端已经记下了，用户要能在右侧看到它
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
          {/* 探查的失败/残缺属于「这一栏的契约」，就地显示，不再占页面顶部一整条 */}
          {error ? <div className="mcp-alert error">{error}</div> : null}
          {warnings.length ? (
            <div className="mcp-alert warn">
              <strong>部分能力没查成</strong>
              <ul className="mcp-warn">
                {warnings.map((w) => (
                  <li key={w.method}>
                    <span className="mono">{w.method}</span>{' '}
                    {w.unsupported ? (
                      <span className="muted">服务器声明了该能力但未实现——这一类显示为空</span>
                    ) : (
                      <span className="muted">{w.error}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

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
                      <span className="muted ellipsis" title={String(it.description || it.title || '')}>
                        {String(it.description || it.title || '')}
                      </span>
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
              <p className="mono mcp-target-name">{target.name || target.uri}</p>
              <p className="muted mcp-target-desc">{target.description || '（没有说明）'}</p>

              {tab === 'tools' ? <SchemaFields schema={target.inputSchema} /> : null}
              {tab === 'prompts' ? <PromptArgs args={target.arguments} /> : null}
              {tab === 'resources' ? <ResourceFacts item={target} /> : null}

              {tab !== 'resources' ? (
                <>
                  <label className="muted">参数（JSON，只需要填必填字段就能先跑一次）</label>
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

          <div className="row mcp-flow-head">
            <h2>请求流（{flows.length}）</h2>
            <button className="btn ghost small" onClick={() => loadFlows()}>
              刷新
            </button>
          </div>
          <table className="tbl dense mcp-flows">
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

// ─── 契约字段表 ─────────────────────────────────────────────────────────
//
// 中栏列表只放得下一行描述，看不懂一个工具要什么参数。选中后在这里把
// inputSchema 的每个字段摊开：路径、类型、必填、含义，嵌套对象再展开两层。
// 原始 schema 收在折叠块里，要抠细节时不用回头翻服务器。

interface FieldRow {
  path: string;
  type: string;
  required: boolean;
  description: string;
  meta: string;
}

function SchemaFields({ schema }: { schema: any }) {
  const rows = schemaRows(schema);
  if (!rows.length) return <p className="muted">这个工具没有声明输入参数。</p>;
  return (
    <>
      {/* 字段多到 25 行时不能让「调用工具」被顶到屏幕外：表格内部滚动，表头吸顶 */}
      <div className="mcp-fields-wrap">
      <table className="tbl dense mcp-fields">
        <thead>
          <tr>
            <th>字段</th>
            <th>类型</th>
            <th>必填</th>
            <th>含义</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.path}>
              <td className="mono">
                {r.path.split('.').map((seg, i) => (
                  <span key={i}>
                    {i ? '.' : ''}
                    <wbr />
                    {seg}
                  </span>
                ))}
              </td>
              <td className="mono muted">{r.type}</td>
              <td>{r.required ? <span className="chip on">必填</span> : <span className="muted">可选</span>}</td>
              <td>
                {r.description || <span className="muted">（无说明）</span>}
                {r.meta ? <div className="muted mcp-field-meta">{r.meta}</div> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <details className="mcp-raw">
        <summary className="muted">inputSchema（原始 JSON）</summary>
        <pre className="code-block">{JSON.stringify(schema, null, 2)}</pre>
      </details>
    </>
  );
}

function PromptArgs({ args }: { args: any }) {
  if (!Array.isArray(args) || !args.length) return <p className="muted">这个提示词没有参数。</p>;
  return (
    <table className="tbl dense mcp-fields">
      <thead>
        <tr>
          <th>参数</th>
          <th>必填</th>
          <th>含义</th>
        </tr>
      </thead>
      <tbody>
        {args.map((a: any) => (
          <tr key={a.name}>
            <td className="mono">{a.name}</td>
            <td>{a.required ? <span className="chip on">必填</span> : <span className="muted">可选</span>}</td>
            <td>{a.description || <span className="muted">（无说明）</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResourceFacts({ item }: { item: any }) {
  const facts: Array<[string, string]> = [
    ['uri', String(item.uri || '')],
    ['mimeType', String(item.mimeType || '（未声明）')],
    ['size', item.size !== undefined ? `${item.size} bytes` : '（未声明）'],
  ];
  return (
    <dl className="kv mcp-facts">
      {facts.map(([k, v]) => (
        <div key={k} style={{ display: 'contents' }}>
          <dt className="muted">{k}</dt>
          <dd className="mono">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function schemaRows(schema: any, prefix = '', depth = 0): FieldRow[] {
  const root = schema;
  const node = deref(schema, root);
  const props = node?.properties;
  if (!props || typeof props !== 'object') return [];
  const required = new Set<string>(Array.isArray(node.required) ? node.required : []);
  const rows: FieldRow[] = [];
  for (const [key, raw] of Object.entries<unknown>(props)) {
    const sub = deref(raw, root);
    const path = prefix ? `${prefix}.${key}` : key;
    rows.push({
      path,
      type: typeLabel(sub),
      required: required.has(key),
      description: String(sub?.description || sub?.title || ''),
      meta: fieldMeta(sub),
    });
    // 嵌套对象展开两层：再多就不是「扫一眼」而是一棵树了
    if (depth < 2 && sub?.properties) rows.push(...schemaRows(sub, path, depth + 1));
  }
  return rows;
}

/** 解析本地 $ref（#/$defs/... 或 #/definitions/...），不解析外部引用。 */
function deref(node: any, root: any): any {
  let cur = node;
  for (let i = 0; i < 5 && cur && typeof cur === 'object' && typeof cur.$ref === 'string'; i++) {
    if (!cur.$ref.startsWith('#/')) return cur;
    let target = root;
    for (const seg of cur.$ref.slice(2).split('/')) target = target?.[seg];
    cur = target;
  }
  return cur;
}

function typeLabel(schema: any): string {
  if (!schema || typeof schema !== 'object') return 'any';
  const variants = schema.anyOf || schema.oneOf;
  if (Array.isArray(variants)) {
    const labels = [...new Set(variants.map((v: any) => typeLabel(v)))];
    return labels.join(' | ') || 'any';
  }
  if (Array.isArray(schema.enum)) return schema.type ? `${schema.type} · enum` : 'enum';
  if (schema.const !== undefined) return schema.type ? `${schema.type} · const` : 'const';
  if (Array.isArray(schema.type)) return schema.type.join(' | ');
  if (schema.type === 'array') return `array<${typeLabel(schema.items || {})}>`;
  if (schema.type) return String(schema.type);
  if (schema.properties) return 'object';
  return 'any';
}

function fieldMeta(schema: any): string {
  if (!schema || typeof schema !== 'object') return '';
  const bits: string[] = [];
  if (Array.isArray(schema.enum)) bits.push('可选值: ' + schema.enum.map((v: unknown) => JSON.stringify(v)).join(' / '));
  if (schema.const !== undefined) bits.push('固定值: ' + JSON.stringify(schema.const));
  if (schema.default !== undefined) bits.push('默认: ' + JSON.stringify(schema.default));
  if (schema.format) bits.push('format: ' + schema.format);
  if (schema.minimum !== undefined || schema.maximum !== undefined) {
    bits.push(`范围: ${schema.minimum ?? '-∞'} ~ ${schema.maximum ?? '+∞'}`);
  }
  return bits.join(' · ');
}

// 参数草稿：tools 用 inputSchema 的 properties 生成空对象；prompts 用 arguments 列表。
function sampleArgs(tab: Tab, item: any): Record<string, unknown> {
  if (tab === 'tools') {
    const schema = item?.inputSchema;
    const props = schema?.properties || {};
    const required: string[] = schema?.required || [];
    const out: Record<string, any> = {};
    for (const k of required) out[k] = sampleValue(deref(props[k], schema));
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
