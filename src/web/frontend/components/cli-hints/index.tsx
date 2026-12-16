// CLI 等价提示：列出当前模块的同类命令（与 CLI 实际注册的命令同源）。
// 默认折叠成一行，需要核对命令时再展开；`only` 可只展示某个前缀子集。
import { Fragment, useState } from 'react';
import { useStore } from '../../store.js';
import { Copyable } from '../ui/index.js';

interface CliHintsProps {
  module: string;
  only?: string[];
}

export function CliHints({ module: moduleId, only }: CliHintsProps) {
  const { boot } = useStore();
  const [open, setOpen] = useState(false);
  const prefixes = Array.isArray(only) ? only : null;
  const cmds = ((boot?.commands || []) as any[]).filter(
    (c) =>
      (c.module || 'platform') === moduleId &&
      (!prefixes || prefixes.some((p) => String(c.id || '').startsWith(p))),
  );
  if (!cmds.length) return null;

  return (
    <details className="cli-hint" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>等价 CLI 命令（{cmds.length}）</summary>
      <div className="cli-hint-body">
        {cmds.map((c, i) => (
          <Fragment key={c.id}>
            {i > 0 ? <span className="muted">·</span> : null}
            <Copyable className="cli-cmd" text={c.command} title={`点击复制：${c.usage}`}>
              {c.command}
            </Copyable>
          </Fragment>
        ))}
        <span className="muted">
          加 <code className="cli-hint-flag">--json</code> 得机器可读输出。
        </span>
      </div>
    </details>
  );
}
