// skill 文件查看器：左树 / 右内容 / 右缘结构大纲（点标题跳行并短暂高亮）。
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client.js';

function OutlinePanel({ outline, onJump }: { outline: any[]; onJump: (line: number) => void }) {
  if (!outline?.length) return null;
  return (
    <div className="skl-outline" data-testid="skl-outline">
      <div className="skl-ol-head">结构</div>
      {outline.map((h) => (
        <button
          key={h.line + h.text}
          type="button"
          className={`skl-ol-item l${h.level}`}
          title={h.text}
          onClick={() => onJump(h.line)}
        >
          <span className="t">{h.text}</span>
          <span className="n">{h.line}</span>
        </button>
      ))}
    </div>
  );
}

export function SkillFiles({ name }: { name: string }) {
  const [files, setFiles] = useState<any[] | null>(null);
  const [cur, setCur] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [outline, setOutline] = useState<any[]>([]);
  const [hlLine, setHlLine] = useState(0);
  const [err, setErr] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    api<any>('/api/skills/detail?name=' + encodeURIComponent(name))
      .then((d) => {
        if (!alive) return;
        const fl: any[] = d.files || [];
        setFiles(fl);
        setCur(
          fl.find((f) => String(f.path).toLowerCase() === 'skill.md')?.path || fl[0]?.path || '',
        );
      })
      .catch((e: unknown) => {
        if (alive) setErr(String((e as Error)?.message || e));
      });
    return () => {
      alive = false;
    };
  }, [name]);

  useEffect(() => {
    if (!cur) return undefined;
    let alive = true;
    setText(null);
    setOutline([]);
    setErr('');
    api<any>(
      `/api/skills/content?name=${encodeURIComponent(name)}&ref=${encodeURIComponent(cur)}`,
    )
      .then((d) => {
        if (!alive) return;
        setText(d.content);
        setOutline(/\.md$/i.test(cur) ? d.outline || [] : []);
      })
      .catch((e: unknown) => {
        if (alive) setErr(String((e as Error)?.message || e));
      });
    return () => {
      alive = false;
    };
  }, [name, cur]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const jump = (line: number) => {
    document.getElementById(`skl-ln-${line}`)?.scrollIntoView({ block: 'start' });
    setHlLine(line);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHlLine(0), 1200);
  };

  if (err) return <div className="dlg-msg">读取失败：{err}</div>;
  if (!files) return <div className="muted">读取中…</div>;
  if (!files.length) return <div className="muted">（这个 skill 目录里没有文件）</div>;
  const lines = typeof text === 'string' ? text.split('\n') : null;
  return (
    <div className={'skl-files' + (outline.length ? ' has-outline' : '')}>
      <div className="skl-tree">
        {files.map((f) => (
          <button
            key={f.path}
            type="button"
            className={'skl-file' + (f.path === cur ? ' on' : '')}
            title={f.path}
            onClick={() => setCur(f.path)}
          >
            <span className="p">{f.path}</span>
            <span className="b">{f.bytes < 1024 ? `${f.bytes} B` : `${Math.round(f.bytes / 1024)} KB`}</span>
          </button>
        ))}
      </div>
      <div className="skl-body">
        {lines === null ? (
          <div className="muted">读取中…</div>
        ) : (
          <pre>
            {lines.map((ln, i) => (
              <span key={i} id={`skl-ln-${i + 1}`} className={hlLine === i + 1 ? 'hl' : undefined}>
                {ln + '\n'}
              </span>
            ))}
          </pre>
        )}
      </div>
      <OutlinePanel outline={outline} onJump={jump} />
    </div>
  );
}
