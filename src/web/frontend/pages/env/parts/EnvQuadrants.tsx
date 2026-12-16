// 四象限看板的四个象限外壳与内容：
//   用户环境变量 / 用户 PATH / 系统环境变量 / 系统 PATH。
import type { ReactNode } from 'react';
import { Copyable } from '../../../components/ui/index.js';

const SCOPE_LABEL: Record<string, string> = { user: '用户级', system: '系统级' };

const kindLabel = (k?: string) => (k === 'ExpandString' ? 'expand' : 'string');
const truncate = (v: unknown, n = 56) => {
  const s = String(v);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

interface QuadrantProps {
  title: string;
  tag: ReactNode;
  children: ReactNode;
}

export function Quadrant({ title, tag, children }: QuadrantProps) {
  return (
    <div className="card quadrant">
      <div className="colhead">
        <h3>{title}</h3>
        {tag}
      </div>
      {children}
    </div>
  );
}

interface ShadowInfo {
  shadow?: boolean;
  duplicate?: boolean;
}

interface VarQuadrantProps {
  scope: 'user' | 'system';
  values: any[];
  shadowMap: Map<string, ShadowInfo>;
  writable: boolean;
  busy: boolean;
  onEdit: (v: any) => void;
  onDelete: (v: any) => void;
  onAdd: () => void;
}

export function VarQuadrant({
  scope,
  values,
  shadowMap,
  writable,
  busy,
  onEdit,
  onDelete,
  onAdd,
}: VarQuadrantProps) {
  return (
    <>
      <div className="list quadrant-list">
        {values.length ? (
          values.map((v) => {
            const lower = String(v.name).toLowerCase();
            const sh = shadowMap.get(lower);
            const canWrite = scope === 'user' || writable;
            return (
              <div className="row" key={v.name} title={`[${kindLabel(v.kind)}] ${v.value}`}>
                <span className="name">
                  <Copyable text={v.name} />
                </span>
                <Copyable className="desc mono" text={v.value}>
                  {truncate(v.value)}
                </Copyable>
                {sh?.shadow ? (
                  <span
                    className="tag strong"
                    title={scope === 'user' ? '用户级覆盖了系统级' : '系统级被用户级覆盖'}
                  >
                    覆盖
                  </span>
                ) : sh?.duplicate ? (
                  <span className="tag" title="两个 scope 都有且值相同">
                    相同
                  </span>
                ) : null}
                <span className="acts">
                  <button
                    className="btn small ghost"
                    disabled={busy || !canWrite}
                    title={canWrite ? '编辑' : '需要管理员身份'}
                    onClick={() => onEdit(v)}
                  >
                    编辑
                  </button>
                  <button
                    className="btn small danger-quiet"
                    disabled={busy || !canWrite}
                    title={canWrite ? '删除' : '需要管理员身份'}
                    onClick={() => onDelete(v)}
                  >
                    删除
                  </button>
                </span>
              </div>
            );
          })
        ) : (
          <div className="row muted">（{SCOPE_LABEL[scope] || scope}没有变量）</div>
        )}
      </div>
      <div className="row-inline quadrant-foot">
        <button
          className="btn small ghost"
          disabled={busy || (scope === 'system' && !writable)}
          onClick={onAdd}
        >
          ＋ 新增变量
        </button>
      </div>
    </>
  );
}

interface PathQuadrantProps {
  scope: 'user' | 'system';
  entries: any[];
  writable: boolean;
  busy: boolean;
  onRemove: (dir: string) => void;
  onAdd: () => void;
  onAddText: (text: string) => void;
  addText: string;
}

export function PathQuadrant({
  scope,
  entries,
  writable,
  busy,
  onRemove,
  onAdd,
  onAddText,
  addText,
}: PathQuadrantProps) {
  const canWrite = scope === 'user' || writable;
  return (
    <>
      <div className="list quadrant-list">
        {entries.length ? (
          entries.map((p, i) => (
            <div className="row" key={scope + i} title={p.path}>
              <span className="mono muted path-idx">{String(i + 1).padStart(2, '0')}</span>
              <Copyable className="desc mono" text={p.path}>
                {truncate(p.path)}
              </Copyable>
              {p.duplicate ? (
                <span className="tag" title="与另一条目重复">
                  重复
                </span>
              ) : null}
              <span className="acts">
                <button
                  className="btn small danger-quiet"
                  disabled={busy || !canWrite}
                  title={canWrite ? '从 PATH 移除' : '需要管理员身份'}
                  onClick={() => onRemove(p.path)}
                >
                  移除
                </button>
              </span>
            </div>
          ))
        ) : (
          <div className="row muted">（{SCOPE_LABEL[scope] || scope} PATH 为空）</div>
        )}
      </div>
      <div className="row-inline quadrant-foot">
        <input
          className="grow"
          placeholder="要追加的目录，如 C:\\tools\\bin"
          value={addText}
          spellCheck="false"
          onChange={(e) => onAddText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && canWrite) onAdd();
          }}
        />
        <button className="btn small ghost" disabled={busy || !canWrite} onClick={onAdd}>
          追加
        </button>
      </div>
    </>
  );
}
