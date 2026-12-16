// ② 平台子页：某个平台目录下的 skill（不在订阅源 / 已在订阅源两组）。
import { useState } from 'react';
import { api } from '../../../api/client.js';
import { useStore } from '../../../store.js';
import { useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx, useSkillsData } from './state.js';
import { Crumbs, SkillCard, SCOPE_SHORT, makeHit } from './shared.js';
import { SubmitIntoDialog } from './SubmitIntoDialog.js';
import { goOverview, goSkill } from './routes.js';

export function PlatformPage({ platformId }: { platformId: string }) {
  const { data } = useSkillsData({ platform: platformId });
  const { boot } = useStore();
  const { sel, toggleSel, clearSel, afterWrite } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const { node: dialogNode } = useDialog();
  const [q, setQ] = useState('');
  const [submitNames, setSubmitNames] = useState<string[] | null>(null);

  const settings: any = { ...((boot?.settings || {}) as any), ...((data?.settings || {}) as any) };
  const enabled = ((settings.platforms as string[]) || []).includes(platformId);
  const hit = makeHit(q);

  const managed: any[] = (data?.skills || []).filter((s: any) =>
    (s.cells || []).some((c: any) => c.on),
  );
  const orphans: any[] = data?.orphans || [];

  const toggleEnabled = () =>
    guard(async () => {
      const scope = new Set<string>((settings.platforms as string[]) || []);
      let next: string[];
      let def: string = settings.defaultPlatform || '';
      if (enabled) {
        next = [...scope].filter((x) => x !== platformId);
        if (!next.length) {
          toast('平台范围至少保留一个');
          return;
        }
        if (def === platformId) def = next[0]!;
      } else {
        next = [...scope, platformId];
        if (!def) def = platformId;
      }
      await api('/api/settings', {
        method: 'POST',
        body: { platforms: next, defaultPlatform: def },
      });
      await afterWrite();
    });

  const platName =
    (((boot?.adapters || []) as any[]).find((a) => a.id === platformId) || {}).name || platformId;

  return (
    <div className="legacy-page skills-page">
      <Crumbs trail={[{ label: platName }]} />
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div className="title-block">
          <h2>{platName}</h2>
          <div className="sub-meta" style={{ marginTop: 2 }}>
            {managed.length} 个已在订阅源 · {orphans.length} 个不在订阅源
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
          <button className="btn ghost" onClick={toggleEnabled}>
            {enabled ? '移出启用范围' : '加入启用范围'}
          </button>
          {orphans.some((o) => sel.has(o.name)) ? (
            <button
              className="btn"
              onClick={() => setSubmitNames(orphans.map((o) => o.name).filter((n) => sel.has(n)))}
            >
              收进订阅源…
            </button>
          ) : null}
        </div>
      </div>

      {orphans.length ? (
        <>
          <div className="section-label">
            不在订阅源
            <span className="hint">这些只在平台目录里；勾选后可收进订阅源</span>
          </div>
          <div className="skl-grid">
            {orphans
              .filter((o) => hit(o.name, o.description))
              .map((o) => (
                <SkillCard
                  key={o.name}
                  name={o.name}
                  description={o.description}
                  checked={sel.has(o.name)}
                  onToggle={() => toggleSel(o.name)}
                  onClick={() => goSkill(o.name)}
                >
                  <span className="tag bad">不在订阅源</span>
                  <span className="spacer" />
                  <span className="sc-mini" onClick={() => goSkill(o.name)}>
                    详情
                  </span>
                </SkillCard>
              ))}
          </div>
        </>
      ) : null}

      <div className="section-label">
        已在订阅源
        <span className="hint">链接随订阅源实时变；实体副本是独立一份</span>
      </div>
      <div className="skl-grid">
        {managed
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
              {(s.cells || [])
                .filter((c: any) => c.on)
                .map((c: any) => (
                  <span key={c.scope} className="sc-mini" title={c.dir}>
                    {SCOPE_SHORT[c.scope]}·{c.linkType ? '链接' : '副本'}
                  </span>
                ))}
              <span className="spacer" />
              <span className="sc-mini" onClick={() => goSkill(s.name)}>
                详情
              </span>
            </SkillCard>
          ))}
        {!managed.length ? <div className="muted">（这个平台里还没有已收进订阅源的 skill）</div> : null}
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
      {dialogNode}
    </div>
  );
}
