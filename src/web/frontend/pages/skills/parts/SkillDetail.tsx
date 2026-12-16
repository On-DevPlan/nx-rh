// ③ Skill 详情页：安装状态矩阵 + 双形态操作集（在订阅源=迁移/编辑/删除，
// 不在订阅源=收进订阅源/删除），文件预览折叠在最后。
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api/client.js';
import { useStore } from '../../../store.js';
import { Copyable, useDialog, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx } from './state.js';
import { Crumbs, SCOPE_SHORT, shortLabel } from './shared.js';
import { SubmitIntoDialog } from './SubmitIntoDialog.js';
import { MigrateToDialog } from './MigrateToDialog.js';
import { SkillFiles } from './SkillFiles.js';
import { goOverview } from './routes.js';

const INSTALL_SCOPES = [
  { id: 'project', title: '项目相关配置', hint: '仅当前项目目录（.xxx/skills）' },
  { id: 'user', title: '用户相关配置', hint: '全局用户目录（~/），跨项目生效' },
];

export function SkillDetail({ name }: { name: string }) {
  const { boot } = useStore();
  const { afterWrite, dropSel, openEditor, clearSel, dataEpoch } = useSkillsCtx();
  const toast = useToast();
  const guard = useGuard();
  const { dialog, node: dialogNode } = useDialog();
  const [d, setD] = useState<any>(null);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [migrateTo, setMigrateTo] = useState<'project' | 'user' | null>(null);
  const adapters = (boot?.adapters || []) as any[];
  const settings: any = (boot?.settings || {}) as any;

  const load = useCallback(async () => {
    setD(await api<any>('/api/skills/detail?name=' + encodeURIComponent(name)).catch(() => null));
  }, [name]);

  useEffect(() => {
    void load();
  }, [load, dataEpoch]);

  const isOrphan = d && (d.origin === 'link' || d.origin === 'target');

  const toggleCell = (cell: any) =>
    guard(async () => {
      const base = { name: [name], to: cell.scope, platform: cell.platform };
      if (cell.on) {
        let r: any = await api('/api/skills/unmigrate', { method: 'POST', body: base });
        if (r.status === 'blocked') {
          const ok = await dialog({
            message: `「${name}」在 ${SCOPE_SHORT[cell.scope]}·${cell.platformName} 是实体副本（可能含本地改动）。\n删除不可逆，确认？`,
            danger: true,
          });
          if (!ok) return;
          r = await api('/api/skills/unmigrate', {
            method: 'POST',
            body: { ...base, force: true },
          });
        }
        if (r.removed?.length) {
          toast(
            cell.linkType
              ? `已撤销 ${SCOPE_SHORT[cell.scope]}·${cell.platform}`
              : `已删除 ${SCOPE_SHORT[cell.scope]}·${cell.platform} 的实体副本`,
          );
        } else {
          toast('该目标本就没有');
        }
      } else {
        const r: any = await api('/api/skills/migrate', {
          method: 'POST',
          body: {
            ...base,
            ...(settings.skillSyncMode ? { mode: settings.skillSyncMode } : {}),
          },
        });
        if (r.status === 'blocked') {
          toast('跨源冲突，先解决订阅');
          await afterWrite();
          return;
        }
        toast(`已迁移到 ${SCOPE_SHORT[cell.scope]}·${cell.platform}`);
      }
      await afterWrite();
      await load();
    });

  const migrateCellCopy = (cell: any) =>
    guard(async () => {
      const r: any = await api('/api/skills/migrate', {
        method: 'POST',
        body: { name: [name], to: cell.scope, platform: cell.platform, mode: 'copy' },
      });
      if (r.status === 'blocked') {
        toast('跨源冲突，先解决订阅');
        await afterWrite();
        return;
      }
      toast(`已复制实体到 ${SCOPE_SHORT[cell.scope]}·${cell.platform}`);
      await afterWrite();
      await load();
    });

  const materializeCell = (cell: any) =>
    guard(async () => {
      const ok = await dialog({
        message: `把 ${SCOPE_SHORT[cell.scope]}·${cell.platformName} 的链接转成实体副本？\n之后这里的内容不再随订阅源变化（撤销需删掉重迁）。`,
        okText: '转实体',
      });
      if (!ok) return;
      const r: any = await api('/api/skills/materialize', {
        method: 'POST',
        body: { name, to: cell.scope, platform: cell.platform },
      });
      toast(r.converted ? '已转为实体副本' : '（这里本就是实体）');
      await afterWrite();
      await load();
    });

  const openEdit = () =>
    guard(async () => {
      const c: any = await api('/api/skills/content?name=' + encodeURIComponent(name));
      openEditor({
        mode: 'edit',
        skill: { name, description: d?.description, content: c.content },
      });
    });

  const doRemove = () =>
    guard(async () => {
      let r: any = await api('/api/skills/' + encodeURIComponent(name), {
        method: 'DELETE',
        body: {},
      });
      if (r.status === 'blocked') {
        const ok = await dialog({ message: `${r.reason}\n仍要删除？（目标侧会悬空）`, danger: true });
        if (!ok) return;
        r = await api('/api/skills/' + encodeURIComponent(name), {
          method: 'DELETE',
          body: { force: true },
        });
      }
      toast('已从订阅源删除');
      dropSel([name]);
      await afterWrite();
      goOverview();
    });

  const doPurge = () =>
    guard(async () => {
      const dry: any = await api('/api/skills/purge', {
        method: 'POST',
        body: { name, 'dry-run': true },
      });
      const p = dry.plan;
      const lines = [
        ...(p.targets || []).map(
          (c: any) =>
            `  安装位置  ${SCOPE_SHORT[c.scope]}·${c.platformName}  ${c.path}${
              c.linkType ? '（链接）' : '（副本）'
            }`,
        ),
        ...(p.sources || []).map((s: any) => `  订阅源  ${s.source}\n          → ${s.dir}`),
      ];
      const ok = await dialog({
        title: `彻底删除 ${name}`,
        message: `将删除以下 ${lines.length} 处，不可恢复：\n${lines.join('\n')}`,
        danger: true,
        okText: '删除',
      });
      if (!ok) return;
      await api('/api/skills/purge', { method: 'POST', body: { name, force: true } });
      toast('已彻底删除');
      dropSel([name]);
      await afterWrite();
      goOverview();
    });

  const copySkillMd = () =>
    guard(async () => {
      const c: any = await api(`/api/skills/content?name=${encodeURIComponent(name)}`);
      try {
        await navigator.clipboard.writeText(c.content);
        toast('已复制 SKILL.md');
      } catch {
        toast('复制失败');
      }
    });

  if (!d) {
    return (
      <div className="legacy-page skills-page">
        <Crumbs trail={[{ label: name }]} />
        <div className="muted" style={{ padding: 20 }}>
          读取中…
        </div>
        {dialogNode}
      </div>
    );
  }

  const cells: any[] = d.cells || [];

  const renderCell = (c: any) => (
    <div key={c.scope + c.platform} className="row">
      <span className="name">{shortLabel(c.platform, adapters)}</span>
      <Copyable className="desc mono" text={c.dir} title="点击复制安装位置路径">
        {c.dir}
      </Copyable>
      <span className={'tag' + (c.on ? (c.linkType ? '' : ' strong') : ' bad')}>
        {c.on ? (c.linkType ? '链接' : '实体') : '未安装'}
      </span>
      {!isOrphan ? (
        <span className="acts">
          {c.on ? (
            <>
              {c.linkType ? (
                <button
                  className="btn small ghost"
                  title="转成实体副本，不再随订阅源变化"
                  onClick={() => materializeCell(c)}
                >
                  转实体
                </button>
              ) : null}
              <button
                className={c.linkType ? 'btn small ghost' : 'btn small danger-quiet'}
                title={
                  c.linkType
                    ? '撤销安装（订阅源不受影响）'
                    : '删除这份实体副本——可能含本地改动，删除后不可恢复（Hub 里那份仍在）'
                }
                onClick={() => toggleCell(c)}
              >
                {c.linkType ? '撤销' : '删除'}
              </button>
            </>
          ) : (
            <>
              <button className="btn small ghost" onClick={() => toggleCell(c)}>
                迁移
              </button>
              <button
                className="btn small ghost"
                title="以实体副本安装（独立一份，不随订阅源变化）"
                onClick={() => migrateCellCopy(c)}
              >
                实体
              </button>
            </>
          )}
        </span>
      ) : null}
    </div>
  );

  return (
    <div className="legacy-page skills-page">
      <Crumbs trail={[{ label: name }]} />

      <div className="page-head" style={{ marginBottom: 12 }}>
        <div className="title-block">
          <h2 style={{ fontSize: 17 }}>{name}</h2>
          <div className="page-desc">{d.description}</div>
          <div className="sub-meta" style={{ marginTop: 4 }}>
            {d.source ? (
              <>
                来源: <Copyable text={d.source}>{d.source}</Copyable>
                {' · '}
              </>
            ) : null}
            {d.dir ? (
              <>
                目录: <Copyable text={d.dir}>{d.dir}</Copyable>
              </>
            ) : null}
            {d.stats?.lines ? (
              <>
                {' '}
                · {d.stats.sections ?? 0} 节 · {d.stats.lines} 行 · {(d.files || []).length} 文件
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="toolzone">
        <button className="btn small ghost" onClick={goOverview}>
          ← 返回
        </button>
        <span className="sep" />
        <div className="tz-filter">
          <span className="muted">链接随订阅源实时变；实体副本是独立一份</span>
        </div>
        <div className="tz-acts">
          <button className="btn ghost" onClick={copySkillMd}>
            复制 SKILL.md
          </button>
          {isOrphan ? (
            !d.broken ? (
              <button
                className="btn"
                title="收进后删除这里的实文件，并改回指向订阅源的软链接"
                onClick={() => setSubmitOpen(true)}
              >
                收进订阅源…
              </button>
            ) : null
          ) : (
            <>
              <button className="btn" onClick={() => setMigrateTo('project')}>
                迁移 → 项目
              </button>
              <button className="btn ghost" onClick={() => setMigrateTo('user')}>
                迁移 → 用户
              </button>
              <button className="btn ghost" onClick={openEdit}>
                编辑
              </button>
              <button
                className="btn danger-quiet"
                title="只从订阅源下架，保留各平台安装位置"
                onClick={doRemove}
              >
                从订阅源删除
              </button>
            </>
          )}
          <button
            className="btn danger-quiet"
            title="所有安装位置 + 订阅源实文件一并删除"
            onClick={doPurge}
          >
            彻底删除…
          </button>
        </div>
      </div>

      {isOrphan ? (
        <span className="tag bad" style={{ marginBottom: 10 }}>
          {d.origin === 'link' ? '不在订阅源（游离链接）' : '不在订阅源'}
        </span>
      ) : null}
      {d.broken ? (
        <div className="dlg-msg" style={{ marginBottom: 10 }}>
          这是断链：目标已不存在，读不到内容。建议彻底删除。
        </div>
      ) : null}
      {d.conflict && !d.conflict.same ? (
        <span className="tag bad" style={{ marginBottom: 10 }}>
          跨源冲突：同名 skill 在多个订阅源且内容不同
        </span>
      ) : null}

      <div className="colhead" style={{ marginTop: 4 }}>
        <h3>{isOrphan ? '出现位置' : '平台安装状态'}</h3>
        <span className="muted">链接随订阅源实时变；实体副本是独立一份</span>
      </div>
      {INSTALL_SCOPES.map(({ id, title, hint }) => {
        const rows = cells.filter((c) => c.scope === id && (c.on || !isOrphan));
        const installed = rows.filter((c) => c.on).length;
        const allOn = rows.length > 0 && installed === rows.length;
        return (
          <div className="card detail-cells" style={{ marginBottom: 10 }} key={id}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 12px',
                borderBottom: 'var(--border)',
              }}
            >
              <strong style={{ fontSize: 13 }}>{title}</strong>
              <span className="muted" style={{ fontSize: 12 }}>
                {hint}
              </span>
              <span className={'tag' + (allOn ? '' : ' bad')} style={{ marginLeft: 'auto' }}>
                {rows.length ? `${installed}/${rows.length} 已安装` : '（无启用平台）'}
              </span>
            </div>
            <div className="list">
              {rows.length ? (
                rows.map(renderCell)
              ) : (
                <div className="row muted">（{id === 'project' ? '项目' : '用户'}级没有启用的平台）</div>
              )}
            </div>
          </div>
        );
      })}

      {!d.broken ? (
        <details className="skl-files-wrap">
          <summary>文件与 SKILL.md 预览（{(d.files || []).length} 个文件）</summary>
          <SkillFiles name={name} />
        </details>
      ) : null}

      {submitOpen ? (
        <SubmitIntoDialog
          names={[name]}
          onClose={() => setSubmitOpen(false)}
          onDone={() => {
            setSubmitOpen(false);
            clearSel();
          }}
        />
      ) : null}
      {migrateTo ? (
        <MigrateToDialog
          names={[name]}
          to={migrateTo}
          onClose={() => setMigrateTo(null)}
          onDone={() => setMigrateTo(null)}
        />
      ) : null}
      {dialogNode}
    </div>
  );
}
