// 环境变量页：四象限看板 + 快照。
//
// 信息架构是一张 2×2 看板，四象限各自独立、互不混杂：
//   ┌ 用户环境变量（HKCU\Environment，非 PATH） ─ 用户 PATH 条目 ┐
//   └ 系统环境变量（HKLM\...\Environment，非 PATH） ─ 系统 PATH 条目 ┘
// 用户级可写；系统级默认只读（需管理员）。PATH 是「拼接」不是覆盖，单独成列。
//
// 所有写入都走同一条流程：先 dry-run 拿 diff → 弹窗给你看 → 确认才落盘。
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Copyable, DiffPre, Modal, useDialog, useGuard, useToast } from '../../components/ui/index.js';
import { CliHints } from '../../components/cli-hints/index.js';
import { PathQuadrant, Quadrant, VarQuadrant } from './parts/EnvQuadrants.js';
import { EditVarDialog, type EnvEditState } from './parts/EditVarDialog.js';

const SCOPE_LABEL: Record<string, string> = { user: '用户级', system: '系统级' };
const isPathName = (n: unknown) => String(n).toLowerCase() === 'path';

function localTime(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('zh-CN', { hour12: false });
}

interface Pending {
  title: string;
  diff: string;
  apply: () => Promise<any>;
}

export default function EnvPage() {
  const toast = useToast();
  const guard = useGuard();
  const { dialog, node: dialogNode } = useDialog();

  const [status, setStatus] = useState<any>(null);
  const [list, setList] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  const [q, setQ] = useState('');
  const [snapOpen, setSnapOpen] = useState(false);
  const [edit, setEdit] = useState<EnvEditState | null>(null);
  const [pathAdd, setPathAdd] = useState<Record<'user' | 'system', string>>({ user: '', system: '' });

  const load = useCallback(async () => {
    const [st, ls, snaps] = await Promise.all([
      api<any>('/api/env/status'),
      api<any>('/api/env').catch(() => null),
      api<any[]>('/api/env/snapshots').catch(() => []),
    ]);
    setStatus(st);
    setList(ls);
    setSnapshots(snaps || []);
  }, []);

  useEffect(() => {
    load().catch((e) => toast(String((e as Error)?.message || e)));
  }, [load, toast]);

  const supported = status?.supported === true;
  const sysWritable = status?.scopeWritable?.system === true;

  // ─── 写入统一入口：dry-run 预览 → 确认 → 落盘 ───────────────────────

  const propose = (title: string, path: string, method: string, body: Record<string, unknown>) =>
    guard(async () => {
      setBusy(true);
      try {
        const dry: any = await api(path, { method, body: { ...body, 'dry-run': true } });
        if (dry.status === 'skipped') {
          toast('已跳过：' + dry.reason);
          return;
        }
        setPending({
          title,
          diff: dry.diff,
          apply: async () => {
            const out: any = await api(path, {
              method,
              body: { ...body, 'dry-run': false },
            });
            await load();
            return out;
          },
        });
      } finally {
        setBusy(false);
      }
    });

  const confirmPending = () =>
    guard(async () => {
      const p = pending;
      if (!p) return;
      setPending(null);
      setBusy(true);
      try {
        const out = await p.apply();
        if (out?.skippedScopes?.length) {
          toast(
            `已写入，但未恢复: ${out.skippedScopes.join(', ')}（系统级恢复需要以管理员身份运行 nx-rh）`,
          );
        } else {
          toast('已写入（写入前已自动快照，可用快照回滚）');
        }
      } finally {
        setBusy(false);
      }
    });

  // ─── 变量增删改 ─────────────────────────────────────────────────────

  const setVar = (
    name: string,
    scope: 'user' | 'system',
    value: string,
    kind: 'String' | 'ExpandString',
  ) =>
    propose(`写入 ${name}（${SCOPE_LABEL[scope]}）`, `/api/env/${encodeURIComponent(name)}`, 'PUT', {
      value,
      scope,
      kind: kind === 'ExpandString' ? 'expand' : 'string',
    });

  const delVar = (v: any, scope: 'user' | 'system') =>
    propose(
      `删除 ${v.name}（${SCOPE_LABEL[scope]}）`,
      `/api/env/${encodeURIComponent(v.name)}`,
      'DELETE',
      { scope },
    );

  const openEdit = (scope: 'user' | 'system', v?: any) =>
    setEdit(
      v
        ? {
            name: v.name,
            scope,
            value: v.value,
            kind: v.kind === 'ExpandString' ? 'ExpandString' : 'String',
            isNew: false,
          }
        : { name: '', scope, value: '', kind: 'String', isNew: true },
    );

  // ─── PATH 增删 ──────────────────────────────────────────────────────

  const addPath = (scope: 'user' | 'system') => {
    const dir = pathAdd[scope].trim();
    if (!dir) {
      toast('请输入要加入 PATH 的目录');
      return;
    }
    setPathAdd((s) => ({ ...s, [scope]: '' }));
    void propose(`把目录加入 PATH（${SCOPE_LABEL[scope]}）`, '/api/env/path', 'POST', {
      dir,
      scope,
    });
  };

  const delPath = (dir: string, scope: 'user' | 'system') =>
    propose(`从 PATH 移除（${SCOPE_LABEL[scope]}）`, '/api/env/path', 'DELETE', { dir, scope });

  // ─── 快照 ───────────────────────────────────────────────────────────

  const saveSnapshot = () =>
    guard(async () => {
      const label = (await dialog({
        title: '保存快照',
        input: true,
        placeholder: '备注（可留空）',
        okText: '保存',
      })) as string | null;
      if (label === null) return;
      await api('/api/env/snapshots', { method: 'POST', body: { label: label || undefined } });
      await load();
      toast('快照已保存');
    });

  const restoreSnapshot = (id: string) =>
    guard(async () => {
      const ok = await dialog({
        title: '恢复快照',
        message:
          `将把两个 scope 恢复成 ${id} 的状态。\n当前多出来的变量会被删除。\n\n` +
          '（恢复前会自动再存一份，所以恢复本身可被恢复）',
        danger: true,
        okText: '下一步',
      });
      if (!ok) return;
      setBusy(true);
      try {
        const dry: any = await api(`/api/env/snapshots/${encodeURIComponent(id)}/restore`, {
          method: 'POST',
          body: { 'dry-run': true },
        });
        setPending({
          title: `恢复快照 ${id}`,
          diff: dry.diff,
          apply: async () => {
            const out: any = await api(`/api/env/snapshots/${encodeURIComponent(id)}/restore`, {
              method: 'POST',
              body: { 'dry-run': false },
            });
            await load();
            return out;
          },
        });
      } finally {
        setBusy(false);
      }
    });

  // ─── 渲染 ───────────────────────────────────────────────────────────

  if (status && !supported) {
    return (
      <div className="legacy-page env-page">
        <div className="card">
          <div className="colhead">
            <h3>环境变量</h3>
          </div>
          <div className="dlg-msg">
            本模块目前只支持 Windows（当前平台 {status.platform}）。
            macOS / Linux 的实现位已预留，但语义差异大（launchctl / shell rc），
            留待单独实现，以免做出「看似支持实则不生效」的假实现。
          </div>
          <CliHints module="env" />
        </div>
      </div>
    );
  }

  const kw = q.trim().toLowerCase();
  const hit = (s: string) => !kw || String(s).toLowerCase().includes(kw);

  const userVals: any[] = (list?.scopes?.user?.values || []).filter(
    (v: any) => !isPathName(v.name) && hit(v.name),
  );
  const sysVals: any[] = (list?.scopes?.system?.values || []).filter(
    (v: any) => !isPathName(v.name) && hit(v.name),
  );
  const userPath: any[] = (list?.path || []).filter(
    (p: any) => p.scope === 'user' && hit(p.path),
  );
  const sysPath: any[] = (list?.path || []).filter(
    (p: any) => p.scope === 'system' && hit(p.path),
  );

  const shadowMap = new Map<string, { shadow?: boolean; duplicate?: boolean }>(
    (list?.merged || []).map((m: any) => [String(m.name).toLowerCase(), m]),
  );

  return (
    <div className="legacy-page env-page">
      <div className="page-head">
        <div className="title-block">
          <h2>环境变量</h2>
          <div className="page-desc">
            四象限看板：用户级 / 系统级变量与 PATH 分开承载。所有写入都会先给你看 diff，确认后才落盘。
          </div>
        </div>
      </div>

      {/* 统一工具区：过滤 + 写入能力状态 + 页级动作 */}
      <div className="toolzone">
        <input
          className="search"
          placeholder="过滤名称 / 路径…"
          value={q}
          spellCheck="false"
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="tag" title={status?.note || ''}>
          {status === null
            ? '正在探测…'
            : sysWritable
              ? '用户级 / 系统级 均可写'
              : '用户级可写 · 系统级只读（需管理员）'}
        </span>
        {status && supported && !sysWritable ? (
          <span className="muted" style={{ fontSize: 12 }}>
            以管理员启动：<Copyable text="nx-rh serve --admin" className="mono" />
          </span>
        ) : null}
        <div className="tz-acts">
          <button className="btn ghost" disabled={busy} onClick={() => load()}>
            刷新
          </button>
          <button className="btn" disabled={busy || !supported} onClick={() => openEdit('user')}>
            新增变量
          </button>
        </div>
      </div>

      {/* 四象限看板 */}
      <div className="env-quadrants">
        <Quadrant
          title="用户环境变量 · HKCU"
          tag={<span className="tag">{userVals.length}</span>}
        >
          <VarQuadrant
            scope="user"
            values={userVals}
            shadowMap={shadowMap}
            writable={sysWritable}
            busy={busy}
            onEdit={(v) => openEdit('user', v)}
            onDelete={(v) => delVar(v, 'user')}
            onAdd={() => openEdit('user')}
          />
        </Quadrant>

        <Quadrant
          title="用户 PATH 列表"
          tag={<span className="tag">{userPath.length} 条</span>}
        >
          <PathQuadrant
            scope="user"
            entries={userPath}
            writable={sysWritable}
            busy={busy}
            addText={pathAdd.user}
            onAddText={(t) => setPathAdd((s) => ({ ...s, user: t }))}
            onAdd={() => addPath('user')}
            onRemove={(d) => delPath(d, 'user')}
          />
        </Quadrant>

        <Quadrant
          title="系统环境变量 · HKLM"
          tag={
            <span className={'tag' + (sysWritable ? '' : ' bad')}>
              {sysVals.length}
              {sysWritable ? '' : ' · 只读'}
            </span>
          }
        >
          <VarQuadrant
            scope="system"
            values={sysVals}
            shadowMap={shadowMap}
            writable={sysWritable}
            busy={busy}
            onEdit={(v) => openEdit('system', v)}
            onDelete={(v) => delVar(v, 'system')}
            onAdd={() => openEdit('system')}
          />
        </Quadrant>

        <Quadrant
          title="系统 PATH 列表"
          tag={
            <span className={'tag' + (sysWritable ? '' : ' bad')}>
              {sysPath.length} 条{sysWritable ? '' : ' · 只读'}
            </span>
          }
        >
          <PathQuadrant
            scope="system"
            entries={sysPath}
            writable={sysWritable}
            busy={busy}
            addText={pathAdd.system}
            onAddText={(t) => setPathAdd((s) => ({ ...s, system: t }))}
            onAdd={() => addPath('system')}
            onRemove={(d) => delPath(d, 'system')}
          />
        </Quadrant>
      </div>

      <div className="muted" style={{ fontSize: 12 }}>
        两个 scope 同名时<b>用户级覆盖</b>系统级；<b>PATH 是例外</b>——新会话 PATH = 系统条目 +
        用户条目（拼接）。 写入的是注册表持久值：<b>新开的终端才生效</b>，已启动的进程不会跟变。
      </div>

      {/* 快照：安全网，默认收起 */}
      <div className="card">
        <div className="colhead">
          <button
            className="disclose"
            title="每次写入前自动生成的备份；改坏了再回来"
            onClick={() => setSnapOpen((v) => !v)}
          >
            <span className="caret">{snapOpen ? '▾' : '▸'}</span> 快照（{snapshots.length}）
          </button>
          <button
            className="btn small ghost"
            style={{ marginLeft: 'auto' }}
            disabled={busy || !supported}
            onClick={saveSnapshot}
          >
            存一份
          </button>
        </div>
        {snapOpen ? (
          <>
            <div className="muted vlegend">
              每次写入前自动生成，保留最近 50 份。恢复前也会自动备份，所以恢复本身可被恢复。
            </div>
            {snapshots.length ? (
              <div className="list">
                {snapshots.map((s) => (
                  <div className="row" key={s.id}>
                    <span className="name mono snpid">
                      <Copyable text={s.id} />
                    </span>
                    <span className="desc">
                      {localTime(s.createdAt)} · 用户 {s.userCount} / 系统 {s.systemCount}
                      {s.reason ? ` · ${s.reason}` : ''}
                    </span>
                    <span className="acts">
                      <button
                        className="btn small ghost"
                        disabled={busy || !supported}
                        onClick={() => restoreSnapshot(s.id)}
                      >
                        恢复
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="row muted">（还没有快照）</div>
            )}
          </>
        ) : null}
      </div>

      <CliHints module="env" />

      {edit ? (
        <EditVarDialog
          edit={edit}
          setEdit={(next) => setEdit(next)}
          onClose={() => setEdit(null)}
          sysWritable={sysWritable}
          busy={busy}
          onPreview={(e) => {
            const cur = e;
            setEdit(null);
            void setVar(cur.name.trim(), cur.scope, cur.value, cur.kind);
          }}
        />
      ) : null}

      {pending ? (
        <Modal title={pending.title} onClose={() => setPending(null)}>
          <div className="muted" style={{ marginBottom: 8 }}>
            以下改动<b>尚未落盘</b>。确认后会先自动快照再写入。
          </div>
          <DiffPre text={pending.diff} />
          <div className="row-inline">
            <button className="btn ghost" onClick={() => setPending(null)}>
              取消
            </button>
            <button className="btn" disabled={busy} onClick={confirmPending}>
              确认写入
            </button>
          </div>
        </Modal>
      ) : null}

      {dialogNode}
    </div>
  );
}
