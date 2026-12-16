// ② 当前项目子页：cwd 作用域下各平台项目目录里实际存在的 skill。
import { useState } from 'react';
import { useStore } from '../../../store.js';
import { Copyable } from '../../../components/ui/index.js';
import { useSkillsCtx, useProjectSkills } from './state.js';
import { Crumbs, SkillCard, makeHit, shortLabel } from './shared.js';
import { SubmitIntoDialog } from './SubmitIntoDialog.js';
import { goOverview, goSkill } from './routes.js';

export function ProjectPage() {
  const { data } = useProjectSkills();
  const { boot } = useStore();
  const { sel, toggleSel, clearSel } = useSkillsCtx();
  const [q, setQ] = useState('');
  const [submitNames, setSubmitNames] = useState<string[] | null>(null);

  const adapters = (boot?.adapters || []) as any[];
  const skills: any[] = data?.skills || [];
  const hit = makeHit(q);
  const checkedOrphans = skills
    .filter((s) => !s.inHub && sel.has(s.name))
    .map((s) => s.name);

  return (
    <div className="legacy-page skills-page">
      <Crumbs trail={[{ label: '当前项目' }]} />
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div className="title-block">
          <h2>项目里的 skill</h2>
          <div className="sub-meta mono" style={{ marginTop: 2 }} title={data?.projectRoot}>
            {data?.projectRoot || '读取中…'}
          </div>
        </div>
      </div>

      <div className="toolzone">
        <button className="btn small ghost" onClick={goOverview}>
          ← 返回
        </button>
        <span className="sep" />
        <input
          className="search"
          placeholder="过滤名称 / 描述…"
          value={q}
          spellCheck="false"
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="tz-acts">
          {checkedOrphans.length ? (
            <button className="btn" onClick={() => setSubmitNames(checkedOrphans)}>
              收进订阅源…
            </button>
          ) : null}
        </div>
      </div>

      {data?.dirs?.length ? (
        <div className="section-label">
          项目目录
          <span className="hint">{data.dirs.length} 个平台目录 · * 为启用平台</span>
        </div>
      ) : null}
      {data?.dirs?.length ? (
        <div className="card">
          <div className="list">
            {data.dirs.map((dir: any) => (
              <div key={dir.platform} className="row">
                <span className="name">
                  {dir.enabled ? '* ' : ''}
                  {shortLabel(dir.platform, adapters)}
                </span>
                <Copyable className="desc mono" text={dir.dir} title="点击复制目录路径">
                  {dir.dir}
                </Copyable>
                <span className="tag">{dir.skills.length} 个</span>
                {!dir.enabled ? <span className="tag">未启用</span> : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="section-label">
        skill
        <span className="hint">勾选「不在订阅源」的项可批量收进</span>
      </div>
      <div className="skl-grid">
        {skills
          .filter((s) => hit(s.name, s.description))
          .map((s) => (
            <SkillCard
              key={s.name}
              name={s.name}
              description={s.description}
              checked={sel.has(s.name)}
              onToggle={() => toggleSel(s.name)}
              onClick={() => goSkill(s.name)}
            >
              {!s.inHub ? <span className="tag bad">不在订阅源</span> : <span className="tag">已在订阅源</span>}
              {(s.cells || []).map((c: any) => (
                <span key={c.platform} className="sc-mini" title={c.dir}>
                  {shortLabel(c.platform, adapters)}·{c.linkType ? '链接' : '副本'}
                </span>
              ))}
              <span className="spacer" />
              <span className="sc-mini" onClick={() => goSkill(s.name)}>
                详情
              </span>
            </SkillCard>
          ))}
        {data && !skills.length ? <div className="muted">（项目目录里还没有 skill）</div> : null}
        {!data ? <div className="muted">读取中…</div> : null}
      </div>

      {submitNames ? (
        <SubmitIntoDialog
          names={submitNames}
          onClose={() => setSubmitNames(null)}
          onDone={() => {
            setSubmitNames(null);
            clearSel();
          }}
        />
      ) : null}
    </div>
  );
}
