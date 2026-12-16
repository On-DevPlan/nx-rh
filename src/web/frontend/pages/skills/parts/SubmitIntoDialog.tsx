// 收进订阅源：选源弹窗（submit 的目标源可挑，缺省主源）。
import { useEffect, useState } from 'react';
import { api } from '../../../api/client.js';
import { useStore } from '../../../store.js';
import { Modal, useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx } from './state.js';
import { sourceLabel } from './shared.js';

interface SubmitIntoDialogProps {
  names: string[];
  onClose: () => void;
  onDone: () => void;
}

export function SubmitIntoDialog({ names, onClose, onDone }: SubmitIntoDialogProps) {
  const { boot } = useStore();
  const { afterWrite } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const { dialog, node: dlgNode } = useDialog();
  const sources = ((boot?.sources || []) as any[]).filter(Boolean);
  const [into, setInto] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!into && sources.length) {
      const cur = sources.find((s) => s.current) || sources[0];
      setInto(cur.path);
    }
  }, [into, sources]);

  const srcPaths = sources.map((s) => s.path);
  const srcLabel = (p: string) => sourceLabel(p, srcPaths);

  const ok = () =>
    guard(async () => {
      if (!into) {
        toast('请选择订阅源');
        return;
      }
      setBusy(true);
      try {
        let r: any = await api('/api/skills/submit', {
          method: 'POST',
          body: { name: names, to: 'all', platform: 'all', into },
        });
        if (r.status === 'conflict') {
          const go = await dialog({
            message: `订阅源里已有同名且内容不同（${(r.conflicts || []).length} 个 skill）。用这份覆盖？`,
            danger: true,
          });
          if (!go) return;
          r = await api('/api/skills/submit', {
            method: 'POST',
            body: { name: names, to: 'all', platform: 'all', into, force: true },
          });
        }
        toast(`已收进 ${srcLabel(into)}（${r.submitted} 个，跳过 ${r.skipped}）`);
        await afterWrite();
        onDone();
      } finally {
        setBusy(false);
      }
    });

  return (
    <Modal title={`收进订阅源（${names.length} 个 skill）`} onClose={onClose}>
      <div className="vlegend">收进后删除平台目录里的实文件，并改回指向订阅源的软链接。</div>
      <div className="list">
        {sources.length ? (
          sources.map((s) => (
            <label key={s.path} className="row src-row">
              <input
                type="radio"
                name="submit-into"
                checked={into === s.path}
                onChange={() => setInto(s.path)}
              />
              <span className="name">
                {srcLabel(s.path)}
                {s.current ? '（主源）' : ''}
              </span>
              <span className="desc mono" title={s.path}>
                {s.path}
              </span>
              {!s.exists ? <span className="tag bad">不存在</span> : null}
            </label>
          ))
        ) : (
          <div className="row muted">（还没有订阅源，先在总览页订阅一个目录）</div>
        )}
      </div>
      <div className="dlg-acts">
        <button className="btn ghost" onClick={onClose}>
          取消
        </button>
        <button className="btn" disabled={busy || !sources.length} onClick={ok}>
          {busy ? '提交中…' : '收进'}
        </button>
      </div>
      {dlgNode}
    </Modal>
  );
}
