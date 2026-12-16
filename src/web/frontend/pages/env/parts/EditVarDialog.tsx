// 变量写入弹窗：名称（新增时）/ 值 / 作用域 / 类型（expand）。点「预览改动」走 dry-run。
import { Modal } from '../../../components/ui/index.js';

export interface EnvEditState {
  name: string;
  scope: 'user' | 'system';
  value: string;
  kind: 'String' | 'ExpandString';
  isNew: boolean;
}

export const EXPAND_HINT =
  '展开（REG_EXPAND_SZ）：值里的 %USERPROFILE% 这类引用会被解析；' +
  '对已有的变量不会降级成 String，否则 %VAR% 会停止展开（PATH 写坏多半出在这里）。';

const SCOPE_LABEL: Record<string, string> = { user: '用户级', system: '系统级' };

interface EditVarDialogProps {
  edit: EnvEditState;
  setEdit: (next: EnvEditState) => void;
  onClose: () => void;
  sysWritable: boolean;
  busy: boolean;
  onPreview: (edit: EnvEditState) => void;
}

export function EditVarDialog({
  edit,
  setEdit,
  onClose,
  sysWritable,
  busy,
  onPreview,
}: EditVarDialogProps) {
  const editNeedsExpand = edit.kind !== 'ExpandString' && String(edit.value || '').includes('%');
  const title = edit.isNew
    ? edit.name
      ? `写入 ${edit.name} · ${SCOPE_LABEL[edit.scope]}`
      : '新增变量'
    : `编辑 ${edit.name} · ${SCOPE_LABEL[edit.scope]}`;

  return (
    <Modal title={title} onClose={onClose}>
      {edit.isNew ? (
        <div className="row-inline">
          <input
            placeholder="变量名"
            value={edit.name}
            spellCheck="false"
            autoFocus
            onChange={(e) => setEdit({ ...edit, name: e.target.value })}
          />
        </div>
      ) : null}
      <textarea
        className="dlg-input"
        rows={3}
        placeholder="值"
        value={edit.value}
        spellCheck="false"
        autoFocus={!edit.isNew}
        onChange={(e) => setEdit({ ...edit, value: e.target.value })}
      />
      <div className="row-inline" style={{ alignItems: 'center' }}>
        <span className="plats">
          {(['user', 'system'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={'pill' + (edit.scope === s ? ' on' : '')}
              disabled={s === 'system' && !sysWritable}
              onClick={() => setEdit({ ...edit, scope: s })}
            >
              {SCOPE_LABEL[s]}
            </button>
          ))}
        </span>
        <button
          type="button"
          className={'pill' + (edit.kind === 'ExpandString' ? ' on' : '')}
          title={EXPAND_HINT}
          onClick={() =>
            setEdit({ ...edit, kind: edit.kind === 'ExpandString' ? 'String' : 'ExpandString' })
          }
        >
          expand
        </button>
        <button
          className="btn"
          disabled={busy || !edit.name.trim()}
          onClick={() => onPreview(edit)}
        >
          预览改动
        </button>
      </div>
      <div className="muted vlegend">
        {editNeedsExpand
          ? '值里有 %：建议打开 expand，否则 %USERPROFILE% 这类引用会按字面量存进去、永不展开。'
          : EXPAND_HINT}{' '}
        点「预览改动」不会立刻写入——先给你看 diff，确认后才落盘。
      </div>
    </Modal>
  );
}
