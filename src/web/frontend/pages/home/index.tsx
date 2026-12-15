// 总览：应用信息、当前项目、最近目录、订阅源、平台摘要。
import { useStore } from '../../store.js';
import { Copyable } from '../../components/ui/index.js';

export default function HomePage() {
  const { boot } = useStore();
  if (!boot) return <div className="empty">正在加载…</div>;

  const enabled = (boot.settings.platforms as string[]) || [];
  const recents = boot.recents || [];
  const sources = boot.sources || [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{boot.app.name}</h1>
          <p className="muted">{boot.app.description}</p>
        </div>
        <span className="badge">v{boot.version}</span>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>当前项目</h2>
          <dl className="kv">
            <dt>项目根</dt>
            <dd>
              <Copyable text={boot.projectRoot}>{boot.projectRoot}</Copyable>
            </dd>
            <dt>作用域键</dt>
            <dd className="mono muted">{boot.cwdScope}</dd>
            <dt>存储</dt>
            <dd>
              <Copyable text={boot.storePath}>{boot.storePath}</Copyable>
            </dd>
            <dt>命令表</dt>
            <dd>{boot.commands.length} 条（CLI 与 HTTP 同源）</dd>
          </dl>
        </section>

        <section className="card">
          <h2>订阅源与平台</h2>
          <dl className="kv">
            <dt>主订阅源</dt>
            <dd>{boot.hub?.path || '（未设置）'}</dd>
            <dt>订阅源</dt>
            <dd>{sources.length} 个</dd>
            <dt>启用平台</dt>
            <dd>{enabled.length ? enabled.join(', ') : '（无）'}</dd>
            <dt>默认平台</dt>
            <dd>{String(boot.settings.defaultPlatform || '—')}</dd>
            <dt>同步形态</dt>
            <dd>{String(boot.settings.skillSyncMode || 'symlink')}</dd>
          </dl>
        </section>
      </div>

      <section className="card">
        <h2>最近项目（{recents.length}）</h2>
        {recents.length ? (
          <table className="tbl">
            <thead>
              <tr>
                <th>路径</th>
                <th>最近使用</th>
              </tr>
            </thead>
            <tbody>
              {recents.map((r) => (
                <tr key={r.scope}>
                  <td className="mono">{r.path}</td>
                  <td className="muted">{r.lastUsedAt.slice(0, 19).replace('T', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">还没有最近项目。在某个项目目录里运行 nx-rh serve 即自动登记。</p>
        )}
      </section>

      <section className="card">
        <h2>平台适配器</h2>
        <table className="tbl">
          <thead>
            <tr>
              <th>平台</th>
              <th>项目级目录</th>
              <th>用户级目录</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {(boot.adapters || []).map((a) => (
              <tr key={String(a.id)}>
                <td>{String(a.name)}</td>
                <td className="mono">{String(a.dir)}</td>
                <td className="mono">{String(a.globalDir)}</td>
                <td>{enabled.includes(String(a.id)) ? '已启用' : <span className="muted">未启用</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
