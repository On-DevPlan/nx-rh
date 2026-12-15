// API 文档：从 action 声明派生的 OpenAPI 契约（无手写清单）。
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';

interface Doc {
  openapi: string;
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, any>>;
}

export default function ApiDocsPage() {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Doc>('/api/api-docs').then(setDoc, (e) => setError(String(e?.message || e)));
  }, []);

  if (error) return <div className="empty">加载失败：{error}</div>;
  if (!doc) return <div className="empty">正在生成文档…</div>;

  const rows: Array<{ method: string; path: string; summary: string; params: any[] }> = [];
  for (const [path, ops] of Object.entries(doc.paths || {})) {
    for (const [method, op] of Object.entries(ops || {})) {
      rows.push({ method, path, summary: String(op.summary || ''), params: op.parameters || [] });
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>API 文档</h1>
          <p className="muted">
            OpenAPI {doc.openapi} · {doc.info.title} v{doc.info.version} · 共 {rows.length} 个操作
          </p>
        </div>
      </div>

      <section className="card">
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 80 }}>方法</th>
              <th style={{ width: 280 }}>路径</th>
              <th>说明</th>
              <th>参数</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.method + r.path}>
                <td className="mono">{r.method.toUpperCase()}</td>
                <td className="mono">{r.path}</td>
                <td>{r.summary}</td>
                <td className="muted">
                  {r.params.map((p) => `${p.in}:${p.name}${p.required ? '' : '?'}`).join(', ') || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>原始文档</h2>
        <pre className="code-block">{JSON.stringify(doc, null, 2)}</pre>
      </section>
    </div>
  );
}
