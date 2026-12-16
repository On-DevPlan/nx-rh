// Skill 域设置的完整弹窗：订阅源 / 项目目录候选 / 迁移形态 / 默认平台 / 平台范围。
import { useState } from 'react';
import { api } from '../../../api/client.js';
import { useStore } from '../../../store.js';
import { Modal, useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx } from './state.js';
import { samePathLoose } from './shared.js';

interface SkillSettingsDialogProps {
  onClose: () => void;
  settings?: any;
}

export function SkillSettingsDialog({ onClose, settings: liveSettings }: SkillSettingsDialogProps) {
  const { boot } = useStore();
  const { afterWrite } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const { dialog, node: dlgNode } = useDialog();
  const [hubInput, setHubInput] = useState('');
  const [projectInput, setProjectInput] = useState('');

  const s: any = {
    ...((boot?.settings || {}) as any),
    ...(liveSettings?.platforms ? { platforms: liveSettings.platforms } : {}),
    ...(liveSettings?.defaultPlatform ? { defaultPlatform: liveSettings.defaultPlatform } : {}),
    ...(liveSettings?.syncMode ? { skillSyncMode: liveSettings.syncMode } : {}),
  };
  const adapters = ((boot?.adapters || []) as any[]);
  const scope = new Set<string>(s.platforms || []);

  const patch = (body: Record<string, unknown>) =>
    guard(async () => {
      await api('/api/settings', { method: 'POST', body });
      await afterWrite();
    });

  const addSource = () =>
    guard(async () => {
      const p = hubInput.trim();
      if (!p) {
        toast('请输入订阅源目录');
        return;
      }
      await api('/api/skills/sources', { method: 'POST', body: { path: p } });
      setHubInput('');
      await afterWrite();
    });

  const addProject = () =>
    guard(async () => {
      const p = projectInput.trim();
      if (!p) {
        toast('请输入项目根目录');
        return;
      }
      await api('/api/skills/project', { method: 'POST', body: { path: p } });
      setProjectInput('');
      await afterWrite();
    });

  const removeCandidate = (kind: 'hub' | 'project', p: string) =>
    guard(async () => {
      const ok = await dialog({
        message: `移除${kind === 'hub' ? '订阅源' : '项目目录候选'}？\n${p}`,
        danger: true,
      });
      if (!ok) return;
      await api(kind === 'hub' ? '/api/skills/sources' : '/api/skills/project', {
        method: 'DELETE',
        body: { path: p },
      });
      await afterWrite();
    });

  const togglePlatform = (id: string) => {
    const next = scope.has(id) ? [...scope].filter((x) => x !== id) : [...scope, id];
    if (!next.length) {
      toast('平台范围至少保留一个');
      return;
    }
    let def = s.defaultPlatform;
    if (!next.includes(def)) def = next[0];
    void patch({ platforms: next, defaultPlatform: def }).then(() => toast('已保存'));
  };

  const setDefaultPlatform = (id: string) =>
    void patch({
      defaultPlatform: id,
      platforms: [id, ...[...scope].filter((x) => x !== id)],
    }).then(() => toast('已保存'));

  const candidateRows = (list: string[] | undefined, kind: 'hub' | 'project') =>
    (list || []).length ? (
      (list || []).map((p) => (
        <div key={p} className="row">
          <span
            className="name mono"
            title={p}
            style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {p}
          </span>
          {kind === 'hub' && samePathLoose(s.skillHubPath, p) ? <span className="tag strong">主源</span> : null}
          <span className="acts">
            <button className="btn small danger-quiet" onClick={() => removeCandidate(kind, p)}>
              移除
            </button>
          </span>
        </div>
      ))
    ) : (
      <div className="row muted">（暂无）</div>
    );

  return (
    <Modal title="Skill 设置" onClose={onClose}>
      <div className="section-label">
        订阅源<span className="hint">目录下直接是各 skill；订阅源是唯一可信源（新增即设为主源）</span>
      </div>
      <div className="list boxed">
        {candidateRows(s.skillHubSources, 'hub')}
        <div className="row-inline" style={{ padding: 8 }}>
          <input
            aria-label="skill 目录绝对路径"
            placeholder="skill 目录绝对路径"
            spellCheck="false"
            value={hubInput}
            onChange={(e) => setHubInput(e.target.value)}
          />
          <button className="btn small ghost" onClick={addSource}>
            订阅
          </button>
        </div>
      </div>

      <div className="section-label">
        项目目录候选<span className="hint">迁移目标所在的仓库根</span>
      </div>
      <div className="list boxed">
        {candidateRows(s.skillProjectCandidates, 'project')}
        <div className="row-inline" style={{ padding: 8 }}>
          <input
            aria-label="项目根目录"
            placeholder="项目根目录"
            spellCheck="false"
            value={projectInput}
            onChange={(e) => setProjectInput(e.target.value)}
          />
          <button className="btn small ghost" onClick={addProject}>
            添加
          </button>
        </div>
      </div>

      <div className="section-label">
        平台与迁移<span className="hint">默认平台必须留在范围内</span>
      </div>
      <div className="row-inline">
        <label style={{ color: 'var(--mid)', flex: '0 0 66px' }}>迁移形态</label>
        <select
          aria-label="迁移形态"
          value={s.skillSyncMode === 'copy' ? 'copy' : 'symlink'}
          onChange={(e) =>
            void patch({ skillSyncMode: e.target.value }).then(() => toast('已保存'))
          }
        >
          <option value="symlink">软链接（随订阅源实时变）</option>
          <option value="copy">复制（独立副本）</option>
        </select>
      </div>
      <div className="row-inline">
        <label style={{ color: 'var(--mid)', flex: '0 0 66px' }}>默认平台</label>
        <select
          aria-label="默认平台"
          value={s.defaultPlatform || 'claude-code'}
          onChange={(e) => setDefaultPlatform(e.target.value)}
        >
          {[...(scope.size ? scope : new Set(['claude-code']))].map((id) => {
            const a = adapters.find((x) => x.id === id);
            return (
              <option key={id} value={id}>
                {a ? a.name : id}
              </option>
            );
          })}
        </select>
      </div>
      <div className="row-inline">
        <label style={{ color: 'var(--mid)', flex: '0 0 66px' }}>平台范围</label>
        <span className="plats">
          {adapters.map((a) => (
            <button
              key={a.id}
              type="button"
              className={'pill' + (scope.has(a.id) ? ' on' : '')}
              onClick={() => togglePlatform(a.id)}
            >
              {(a.name || a.id)
                .replace(/\s*\(.*\)$/, '')
                .split(/[\s-]/)[0]
                .toLowerCase()}
            </button>
          ))}
        </span>
      </div>

      {dlgNode}
      <div className="dlg-acts">
        <button className="btn ghost" onClick={onClose}>
          关闭
        </button>
      </div>
    </Modal>
  );
}
