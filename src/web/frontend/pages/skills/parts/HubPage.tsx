// ② 订阅源子页：某个订阅源里的 skill 卡片网格 + 批量迁移。
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client.js';
import { useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx, useSkillsData } from './state.js';
import { Crumbs, SkillCard, makeHit, samePathLoose, sourceLabel } from './shared.js';
import { MigrateToDialog } from './MigrateToDialog.js';
import { BatchPurgeDialog } from './BatchPurgeDialog.js';
import { goOverview, goSkill } from './routes.js';

export function HubPage({ hubPath }: { hubPath: string }) {
  const { data } = useSkillsData({ source: hubPath });
  const { sel, toggleSel, setSelNames, clearSel, afterWrite } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const [q, setQ] = useState('');
  const [migrateTo, setMigrateTo] = useState<'project' | 'user' | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);

  const skills: any[] = data?.skills || [];
  const srcPaths: string[] = (data?.sources || []).map((s: any) => s.path);
  const isCurrent = samePathLoose((data?.sources || []).find((s: any) => s.current)?.path, hubPath);

  const hit = makeHit(q);
  const visible = skills.filter((s) => hit(s.name, s.description));
  const checked = skills.filter((s) => sel.has(s.name)).map((s) => s.name);

  const allOn = visible.length > 0 && visible.every((s) => sel.has(s.name));
  const someOn = !allOn && visible.some((s) => sel.has(s.name));
  const allRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = someOn;
  }, [someOn]);

  const selectAll = () =>
    setSelNames((cur) => {
      const set = new Set(cur);
      for (const s of visible) {
        if (allOn) set.delete(s.name);
        else set.add(s.name);
      }
      return [...set];
    });

  const makeMain = () =>
    guard(async () => {
      // skill.hub 只走 CLI；HTTP 侧用设置接口设主源
      await api('/api/settings', { method: 'POST', body: { skillHubPath: hubPath } });
      await afterWrite();
      toast('已设为主源');
    });

  return (
    <div className="legacy-page skills-page">
      <Crumbs trail={[{ label: sourceLabel(hubPath, srcPaths) }]} />
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div className="title-block">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2>{sourceLabel(hubPath, srcPaths)}</h2>
            {isCurrent ? <span className="tag strong">主源</span> : null}
          </div>
          <div className="sub-meta mono" style={{ marginTop: 2 }} title={hubPath}>
            {hubPath}
          </div>
        </div>
      </div>

      <div className="toolzone">
        <button className="btn small ghost" onClick={goOverview}>
          ← 返回
        </button>
        <span className="sep" />
        <label className="chk-all" title="勾选当前过滤结果里的全部 skill（多选用于批量迁移）">
          <input
            ref={allRef}
            type="checkbox"
            checked={allOn}
            disabled={!visible.length}
            onChange={selectAll}
          />
          全选{visible.length ? `（${visible.length}）` : ''}
        </label>
        <input
          className="search"
          placeholder="过滤名称 / 描述…"
          value={q}
          spellCheck="false"
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="tz-acts">
          {!isCurrent ? (
            <button className="btn ghost" onClick={makeMain}>
              设为主源
            </button>
          ) : null}
          {checked.length ? (
            <>
              <span className="tag strong" title={checked.join('、')}>
                已选 {checked.length}
              </span>
              <button className="btn ghost" onClick={clearSel}>
                清空勾选
              </button>
              <button className="btn" onClick={() => setMigrateTo('project')}>
                迁移勾选 → 项目…
              </button>
              <button className="btn ghost" onClick={() => setMigrateTo('user')}>
                迁移勾选 → 用户…
              </button>
              <button
                className="btn danger-quiet"
                title="连各平台安装位置与订阅源实文件一起删，不可恢复（先预演再确认）"
                onClick={() => setPurgeOpen(true)}
              >
                彻底删除…
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="skl-grid">
        {visible.map((s) => {
          const on = (s.cells || []).filter((c: any) => c.on).length;
          return (
            <SkillCard
              key={s.name}
              name={s.name}
              description={s.description}
              checked={sel.has(s.name)}
              onToggle={() => toggleSel(s.name)}
              onClick={() => goSkill(s.name)}
            >
              <span
                className={
                  'tag' + (on === (s.cells || []).length && (s.cells || []).length ? ' strong' : '')
                }
              >
                {(s.cells || []).length ? `已安装 ${on}/${s.cells.length}` : '未安装'}
              </span>
              <span className="spacer" />
              <span className="sc-mini" onClick={() => goSkill(s.name)}>
                详情
              </span>
            </SkillCard>
          );
        })}
        {!skills.length ? <div className="muted">（这个订阅源里暂无 skill）</div> : null}
      </div>

      {migrateTo ? (
        <MigrateToDialog
          names={checked}
          to={migrateTo}
          onClose={() => setMigrateTo(null)}
          onDone={() => {
            setMigrateTo(null);
            clearSel();
          }}
        />
      ) : null}

      {purgeOpen ? (
        <BatchPurgeDialog
          names={checked}
          onClose={() => setPurgeOpen(false)}
          onDone={() => {
            setPurgeOpen(false);
            clearSel();
          }}
        />
      ) : null}
    </div>
  );
}
