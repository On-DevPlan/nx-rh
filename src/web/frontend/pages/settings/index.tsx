// 设置：订阅源、平台范围、项目目录候选等通用键值。
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useStore, useWrite } from '../../store.js';
import { useToast } from '../../components/ui/index.js';

const ARRAY_KEYS = ['platforms', 'skillHubSources', 'skillProjectCandidates'];

export default function SettingsPage() {
  const { boot } = useStore();
  const write = useWrite();
  const toast = useToast();
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  if (!boot) return <div className="empty">正在加载…</div>;

  const settings = boot.settings;
  const keys = ['skillHubPath', 'skillSyncMode', 'defaultPlatform', ...ARRAY_KEYS];
  const current = draft ?? Object.fromEntries(keys.map((k) => [k, format(settings[k])]));

  const save = async () => {
    const patch: Record<string, unknown> = {};
    for (const k of keys) {
      const v = current[k] ?? '';
      patch[k] = ARRAY_KEYS.includes(k) ? v.split(',').map((x) => x.trim()).filter(Boolean) : v;
    }
    await write(() => api('/api/settings', { method: 'POST', body: patch }));
    setDraft(null);
    toast('设置已保存');
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>设置</h1>
        <button className="btn" onClick={save}>
          保存
        </button>
      </div>

      <section className="card">
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 220 }}>键</th>
              <th>值</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k}>
                <td className="mono">{k}</td>
                <td>
                  <input
                    className="input"
                    value={current[k] ?? ''}
                    placeholder={ARRAY_KEYS.includes(k) ? '逗号分隔' : ''}
                    onChange={(e) => setDraft({ ...current, [k]: e.target.value })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          数组类键用逗号分隔。skillSyncMode 只接受 symlink / copy；platforms 的首个即默认平台。
        </p>
      </section>

      <section className="card">
        <h2>原样 JSON</h2>
        <pre className="code-block">{JSON.stringify(settings, null, 2)}</pre>
      </section>
    </div>
  );
}

function format(v: unknown): string {
  if (Array.isArray(v)) return v.join(', ');
  return v === undefined || v === null ? '' : String(v);
}
