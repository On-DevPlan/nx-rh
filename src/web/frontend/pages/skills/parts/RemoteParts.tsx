// 远程订阅页的子件：内容卡片行 + 按地址安装区的写法示例 + 版本徽标。
import { SkillCard } from './shared.js';
import { goSkill } from './routes.js';

const ago = (iso?: string) => {
  if (!iso) return '—';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
};

export const VERSION_TAG: Record<string, [string, string] | null> = {
  latest: ['最新', 'tag strong'],
  outdated: ['待更新', 'tag upd'],
  removed: ['上游已删', 'tag bad'],
  none: null,
};

interface RepoRowProps {
  s: any;
  version: string;
  checked: boolean;
  busy: boolean;
  onToggle: () => void;
  onUpdate: (s: any) => void;
  onRemove: (s: any) => void;
}

export function RepoRow({ s, version, checked, busy, onToggle, onUpdate, onRemove }: RepoRowProps) {
  const kind = s.linkType ? '软链' : s.manual ? '手写定义' : '导入';
  const on = (s.cells || []).filter((c: any) => c.on).length;
  const vt = VERSION_TAG[version] || null;
  return (
    <SkillCard
      name={s.name}
      description={s.description || ''}
      checked={checked}
      onToggle={onToggle}
      onClick={() => goSkill(s.name)}
    >
      <span className="tag">{kind}</span>
      {!s.manual && s.spec ? (
        <span className="tag" title={s.spec}>
          {`↑${s.spec.split('/').slice(-1)[0]}@${String(s.hash).slice(0, 6)}`}
        </span>
      ) : null}
      {vt ? <span className={vt[1]}>{vt[0]}</span> : null}
      <span className={'tag' + (s.cells?.length && on === s.cells.length ? ' strong' : '')}>
        {s.cells?.length ? `已安装 ${on}/${s.cells.length}` : '未安装'}
      </span>
      <span className="muted" title={s.updatedAt}>
        {ago(s.updatedAt)}
      </span>
      <span className="spacer" />
      {s.manual ? null : (
        <span
          className="sc-mini"
          onClick={(e) => {
            e.stopPropagation();
            onUpdate(s);
          }}
        >
          {busy ? '更新中…' : '更新'}
        </span>
      )}
      <span
        className="sc-mini danger"
        onClick={(e) => {
          e.stopPropagation();
          onRemove(s);
        }}
      >
        移除
      </span>
    </SkillCard>
  );
}

const SPEC_SAMPLES: Array<[string, string, string, string]> = [
  ['GitHub 仓库', 'owner/repo', 'vercel-labs/agent-skills', 'vercel-labs/agent-skills'],
  ['指定分支 / 标签', 'owner/repo#分支', 'vercel-labs/agent-skills#main', '…#main'],
  ['只取仓库里的子目录', 'owner/repo/子目录', 'vercel-labs/agent-skills/skills', '…/skills'],
  ['完整 git URL', 'https://github.com/owner/repo.git', 'https://github.com/vercel-labs/agent-skills.git', 'https://…'],
  ['SSH 地址', 'git@github.com:owner/repo.git', 'git@github.com:vercel-labs/agent-skills.git', 'git@…'],
  ['归档 / 单文件', 'https://host/path.zip', 'https://example.com/skills.zip', 'https://…'],
];

export function ByUrlSamples({ onFill }: { onFill: (spec: string) => void }) {
  return (
    <>
      <div className="section-label">
        按地址安装
        <span className="hint">贴来源地址 → 看清里面有什么 → 勾选要装的 → 装到平台目录</span>
      </div>
      <div className="card">
        <div className="list">
          {SPEC_SAMPLES.map(([label, form, spec, shown]) => (
            <div key={label} className="row">
              <span className="name" style={{ width: 150 }}>
                {label}
              </span>
              <span className="desc mono">{form}</span>
              <span className="acts">
                <span
                  className="spec-sample"
                  title="点击填入上方输入框"
                  onClick={() => onFill(spec)}
                >
                  {shown}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="muted" style={{ marginTop: 10, fontSize: 11 }}>
        填好后点右上「查看内容」——会先拉一份清单（名称 / 描述 / 版本指纹），确认无误再安装。
        私有仓库需要本机已配好 SSH 密钥或 git 凭据。
      </div>
    </>
  );
}
