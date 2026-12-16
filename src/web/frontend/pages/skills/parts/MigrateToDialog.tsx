// 迁移到某作用域：显式选平台（复选，缺省勾默认平台）+ 形态（跟随设置/软链接/实体复制）。
import { useState } from 'react';
import { api } from '../../../api/client.js';
import { useStore } from '../../../store.js';
import { Modal, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx } from './state.js';

interface MigrateToDialogProps {
  names: string[];
  to: 'user' | 'project';
  onClose: () => void;
  onDone: () => void;
}

export function MigrateToDialog({ names, to, onClose, onDone }: MigrateToDialogProps) {
  const { boot } = useStore();
  const { afterWrite } = useSkillsCtx();
  const single = names.length === 1;
  const toast = useToast();
  const guard = useGuard();
  const settings = ((boot?.settings || {}) as any);
  const adapters = ((boot?.adapters || []) as any[]);
  const enabledIds: string[] = settings.platforms?.length ? settings.platforms : ['claude-code'];
  const [ids, setIds] = useState<Set<string>>(
    () => new Set([settings.defaultPlatform || enabledIds[0] || 'claude-code']),
  );
  const [mode, setMode] = useState('auto');
  const [busy, setBusy] = useState(false);

  const platName = (id: string) => {
    const a = adapters.find((x) => x.id === id);
    return a ? a.name : id;
  };
  const toggle = (id: string) =>
    setIds((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const ok = () =>
    guard(async () => {
      if (!ids.size) {
        toast('至少勾选一个平台');
        return;
      }
      setBusy(true);
      try {
        const effMode = mode === 'auto' ? undefined : mode;
        const done: string[] = [];
        for (const pid of enabledIds.filter((id) => ids.has(id))) {
          const r: any = await api('/api/skills/migrate', {
            method: 'POST',
            body: {
              name: names,
              to,
              platform: pid,
              ...(effMode ? { mode: effMode } : {}),
            },
          });
          if (single) {
            if (r.status === 'blocked') {
              toast(`${platName(pid)}：跨源冲突，先解决订阅`);
              continue;
            }
            done.push(platName(pid));
          } else {
            if (r.blocked?.length) toast(`${platName(pid)}：${r.blocked.length} 个跨源冲突，先解决订阅`);
            if (r.migrated || r.skipped) {
              done.push(`${platName(pid)}（${r.migrated} 处${r.skipped ? `，跳过 ${r.skipped}` : ''}）`);
            }
          }
        }
        if (done.length) toast(`已迁移到${to === 'user' ? '用户' : '项目'}级：${done.join('、')}`);
        await afterWrite();
        onDone();
      } finally {
        setBusy(false);
      }
    });

  const how =
    mode === 'copy'
      ? '实体复制'
      : mode === 'symlink'
        ? '软链接'
        : `跟随设置（${settings.skillSyncMode === 'copy' ? '复制' : '软链接'}）`;
  return (
    <Modal
      title={`迁移到${to === 'user' ? '用户' : '项目'}级 · ${single ? names[0] : `${names.length} 个 skill`}`}
      onClose={onClose}
    >
      <div className="vlegend">勾选目标平台（可多选）；形态: {how}。</div>
      {!single ? (
        <div
          className="muted"
          style={{ fontSize: 12, maxHeight: 84, overflow: 'auto', marginBottom: 8 }}
          title={names.join('、')}
        >
          {names.join('、')}
        </div>
      ) : null}
      <div className="list">
        {enabledIds.map((id) => (
          <label key={id} className="row src-row">
            <input type="checkbox" checked={ids.has(id)} onChange={() => toggle(id)} />
            <span className="name">
              {platName(id)}
              {id === settings.defaultPlatform ? '（默认）' : ''}
            </span>
            <span className="desc mono">{id}</span>
          </label>
        ))}
      </div>
      <div className="row-inline" style={{ marginTop: 10 }}>
        <label style={{ color: 'var(--mid)' }}>形态</label>
        <select aria-label="迁移形态" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="auto">跟随设置</option>
          <option value="symlink">软链接</option>
          <option value="copy">实体复制</option>
        </select>
      </div>
      <div className="dlg-acts">
        <button className="btn ghost" onClick={onClose}>
          取消
        </button>
        <button className="btn" disabled={busy || !ids.size} onClick={ok}>
          {busy ? '迁移中…' : '迁移'}
        </button>
      </div>
    </Modal>
  );
}
