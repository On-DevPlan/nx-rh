// skill 编辑器（新建 / 编辑，弹窗）。
import { useState } from 'react';
import { api } from '../../../api/client.js';
import { useToast } from '../../../components/ui/index.js';

interface SkillEditorProps {
  mode: 'create' | 'edit';
  skill?: { name?: string; description?: string; content?: string };
  close: () => void;
  reload: () => Promise<void> | void;
}

export function SkillEditor({ mode, skill = {}, close, reload }: SkillEditorProps) {
  const toast = useToast();
  const isEdit = mode === 'edit';
  const [name, setName] = useState(skill.name || '');
  const [description, setDescription] = useState(skill.description || '');
  const [content, setContent] = useState(skill.content || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    setErr('');
    if (!isEdit && !name.trim()) {
      setErr('需要一个 skill 名（小写连字符）');
      return;
    }
    setBusy(true);
    try {
      if (isEdit) {
        await api('/api/skills/' + encodeURIComponent(skill.name || ''), {
          method: 'PATCH',
          body: { content },
        });
      } else {
        await api('/api/skills', {
          method: 'POST',
          body: { name: name.trim(), description, content },
        });
      }
      toast(isEdit ? '已保存' : '已创建');
      close();
      await reload();
    } catch (e) {
      setErr(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="skill-editor">
      {err ? (
        <div className="tag bad" style={{ marginBottom: 8, whiteSpace: 'pre-wrap' }}>
          {err}
        </div>
      ) : null}
      {!isEdit ? (
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="skill 名（小写连字符，如 my-skill）"
            value={name}
            spellCheck="false"
            onChange={(e) => setName(e.target.value)}
          />
          <input
            style={{ flex: 2 }}
            placeholder="一句话描述（写入 frontmatter）"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      ) : null}
      <textarea
        className="skill-editor-text"
        spellCheck="false"
        placeholder={
          isEdit
            ? ''
            : '正文（留空则自动生成 frontmatter 与标题）。\n也可以直接给完整 SKILL.md（以 --- 开头，name 须与上面一致）。'
        }
        value={content}
        onChange={(e) => setContent(e.target.value)}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={close}>
          取消
        </button>
        <button className="btn" disabled={busy} onClick={save}>
          {busy ? '保存中…' : '保存'}
        </button>
      </div>
    </div>
  );
}
