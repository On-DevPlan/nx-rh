// ① 总览页：远程订阅管理 + 订阅源 + 当前项目 + 全部平台入口。
// 版面顺序即重要性：远程订阅是「外部 skill 的入口」，放在最前面。
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api/client.js';
import { Copyable, useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { CliHints } from '../../../components/cli-hints/index.js';
import { useSkillsCtx, useSkillsData } from './state.js';
import { sourceLabel, lastSeg } from './shared.js';
import { goPlatform, goHub, goProject, goRemote, goRemoteSeg, goOverview } from './routes.js';
import { SkillSettingsDialog } from './SkillSettingsDialog.js';
import { HubCheckDialog } from './HubCheckDialog.js';

const ago = (iso: string) => {
  if (!iso) return '—';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
};

interface RemoteBlockProps {
  remote: any;
  onCheck: () => void;
  checking: boolean;
  onManage: () => void;
  onFind: () => void;
}

function RemoteBlock({ remote, onCheck, checking, onManage, onFind }: RemoteBlockProps) {
  const skills: any[] = remote?.skills || [];
  const last = remote?.lastCheck || null;
  const outdated: string[] = (last?.outdated || []).filter((n: string) =>
    skills.some((s) => s.name === n),
  );
  const installed = skills.filter((s) => (s.cells || []).some((c: any) => c.on)).length;

  if (!remote) {
    return (
      <div className="card">
        <div className="colhead">
          <span className="muted">读取中…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="colhead">
        <span className="stat-group">
          <span>
            <b>{skills.length}</b> 个已导入
          </span>
          <span>
            <b>{installed}</b> 个已装到平台
          </span>
          <span>{last?.at ? `${ago(last.at)}检查过上游` : '尚未检查上游'}</span>
        </span>
        {outdated.length ? <span className="tag strong">{outdated.length} 个待更新</span> : null}
        <span style={{ flex: 1 }} />
        <button
          className="btn small ghost"
          onClick={onCheck}
          disabled={checking}
          title="比对上游有没有新版本（只读，不改磁盘）"
        >
          {checking ? '检查中…' : '检查更新'}
        </button>
        <button className="btn small ghost" onClick={onManage} title="打开远程订阅管理页（查看全部、安装、更新、移除）">
          管理…
        </button>
      </div>

      {outdated.length ? (
        <div className="list">
          {outdated.map((name) => {
            const s = skills.find((x) => x.name === name);
            return (
              <div key={name} className="row">
                <span className="name">{name}</span>
                <Copyable className="desc mono" text={s?.spec || ''} title="点击复制来源">
                  {s?.spec}
                </Copyable>
                <span className="acts">
                  <button className="btn small ghost" onClick={onManage}>
                    去更新
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      ) : !skills.length ? (
        <div className="row">
          <span className="desc">远程订阅是外部 skill 的唯一入口——搜到想要的，导入后装到各平台目录。</span>
          <span className="acts">
            <button className="btn small ghost" onClick={onFind}>
              去搜索
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function Overview() {
  const { data } = useSkillsData({});
  const { openEditor, afterWrite } = useSkillsCtx();
  const guard = useGuard();
  const toast = useToast();
  const { dialog, node: dialogNode } = useDialog();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [remote, setRemote] = useState<any>(null);
  const [checking, setChecking] = useState(false);
  const sources: any[] = data?.sources || [];
  const srcPaths = sources.map((s) => s.path);
  const summary: any[] = data?.platformSummary || [];

  const loadRemote = useCallback(async () => {
    setRemote(await api<any>('/api/skills/remote').catch(() => null));
  }, []);

  useEffect(() => {
    void loadRemote();
  }, [loadRemote]);

  const subscribe = () =>
    guard(async () => {
      const p = (await dialog({
        title: '订阅 skill 目录',
        input: true,
        placeholder: '本地目录（目录下直接是各 skill）',
        message: '外部 skill 走「远程订阅」页（搜索导入 / 添加定义 / 版本更新）。',
      })) as string | null;
      if (!p) return;
      await api('/api/skills/sources', {
        method: 'POST',
        body: { path: p },
        timeoutMs: 120000,
      });
      await afterWrite();
      goOverview();
    });

  const checkRemote = () =>
    guard(async () => {
      if (checking) return;
      setChecking(true);
      try {
        const r: any = await api('/api/skills/remote/check', { timeoutMs: 300000 });
        await loadRemote();
        await afterWrite();
        const n = r.outdated || 0;
        if (n) toast(`检查完成：${n} 个待更新（上游提交未变的 ${r.upToDate || 0} 个）`);
        else toast(`检查完成：${r.checked || 0} 个都是最新的`);
      } finally {
        setChecking(false);
      }
    });

  return (
    <div className="legacy-page skills-page">
      <div className="page-head">
        <div className="title-block">
          <h2>Skill</h2>
          <div className="page-desc">
            订阅源是唯一可信源；从远程订阅导入外部 skill，再铺到各平台目录。
          </div>
        </div>
      </div>

      <div className="toolzone">
        <div className="tz-filter">
          <span className="muted">外部 skill 从远程订阅进来，铺到各平台目录</span>
        </div>
        <div className="tz-acts">
          <button className="btn ghost" onClick={() => setCheckOpen(true)}>
            检查订阅源…
          </button>
          <button className="btn ghost" onClick={() => setSettingsOpen(true)}>
            Skill 设置
          </button>
          {data?.hub?.path ? (
            <button className="btn" onClick={() => openEditor({ mode: 'create' })}>
              ＋ 新建
            </button>
          ) : null}
        </div>
      </div>

      <div className="section-label">
        远程订阅
        <span className="hint">外部 skill 的唯一入口</span>
      </div>
      <RemoteBlock
        remote={remote}
        checking={checking}
        onCheck={checkRemote}
        onManage={goRemote}
        onFind={() => goRemoteSeg('find')}
      />

      <div className="section-label">
        订阅源
        <span className="hint">{sources.length} 个 · 点进去看 / 迁移该源的 skill</span>
      </div>
      <div className="entry-grid">
        {sources.map((s) => (
          <div key={s.path} className="entry-card" onClick={() => goHub(s.path)}>
            <div className="ec-top">
              <span className="ec-name">{s.remote ? '远程订阅' : sourceLabel(s.path, srcPaths)}</span>
              {s.current ? <span className="tag strong">主源</span> : null}
              {s.remote ? <span className="tag">外部 skill</span> : null}
              {!s.exists ? <span className="tag bad">不存在</span> : null}
            </div>
            <div className="ec-path" title={s.path}>
              {s.path}
            </div>
            <div className="ec-stats">
              <span>
                <b>{s.count}</b> 个 skill
              </span>
            </div>
          </div>
        ))}
        <div className="entry-card add-tile" onClick={subscribe}>
          ＋ 订阅新目录
        </div>
      </div>

      <div className="section-label">
        当前项目
        <span className="hint">项目目录里实际存在的 skill（cwd 作用域）</span>
      </div>
      <div className="entry-grid">
        {(() => {
          const ps = data?.projectSummary;
          if (!ps?.count) {
            return (
              <div className="entry-card off" onClick={goProject}>
                <div className="ec-top">
                  <span className="ec-name">{lastSeg(ps?.root || '') || '当前项目'}</span>
                </div>
                <div className="ec-path" title={ps?.root || ''}>
                  {ps?.root || '（读取中…）'}
                </div>
                <div className="ec-stats">
                  <span>项目目录里还没有 skill</span>
                </div>
              </div>
            );
          }
          return (
            <div className="entry-card" onClick={goProject}>
              <div className="ec-top">
                <span className="ec-name">{lastSeg(ps.root)}</span>
              </div>
              <div className="ec-path mono" title={ps.root}>
                {ps.root}
              </div>
              <div className="ec-stats">
                <span>
                  有 <b>{ps.count}</b> skill
                </span>
                {ps.orphan ? (
                  <span style={{ color: 'var(--ink)' }} title="只在项目目录里，订阅源里没有——点进去可收进 Hub">
                    ，其中 <b>{ps.orphan}</b> 独立未入 Hub
                  </span>
                ) : null}
              </div>
            </div>
          );
        })()}
      </div>

      <div className="section-label">
        平台
        <span className="hint">
          {summary.length} 个 Agent 平台 · 统计该平台目录里的 skill（用户级 + 当前项目级，同名只计一次）
        </span>
      </div>
      <div className="entry-grid">
        {summary.map((p) => (
          <div
            key={p.id}
            className={'entry-card' + (p.enabled ? '' : ' off')}
            onClick={() => goPlatform(p.id)}
          >
            <div className="ec-top">
              <span className="ec-name">{p.name}</span>
              {p.isDefault ? (
                <span className="tag strong">默认</span>
              ) : p.enabled ? (
                <span className="tag">已启用</span>
              ) : (
                <span className="tag">未启用</span>
              )}
            </div>
            <div className="ec-path mono">{p.id}</div>
            <div className="ec-stats">
              <span>
                有 <b>{p.managed + p.orphan}</b> skill
              </span>
              {p.orphan ? (
                <span style={{ color: 'var(--ink)' }} title="只在平台目录里，订阅源里没有——点进去可收进 Hub">
                  ，其中 <b>{p.orphan}</b> 独立未入 Hub
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <CliHints module="skills" />
      {settingsOpen ? (
        <SkillSettingsDialog onClose={() => setSettingsOpen(false)} settings={data?.settings} />
      ) : null}
      {checkOpen ? <HubCheckDialog onClose={() => setCheckOpen(false)} /> : null}
      {dialogNode}
    </div>
  );
}
