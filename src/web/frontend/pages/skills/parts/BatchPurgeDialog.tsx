// 批量彻底删除：先 --dry-run 拉删除清单，人工确认后一次执行。
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api/client.js';
import { Modal, useGuard, useToast } from '../../../components/ui/index.js';
import { useSkillsCtx } from './state.js';
import { SCOPE_SHORT } from './shared.js';

interface BatchPurgeDialogProps {
  names: string[];
  onClose: () => void;
  onDone: () => void;
}

export function BatchPurgeDialog({ names, onClose, onDone }: BatchPurgeDialogProps) {
  const toast = useToast();
  const guard = useGuard();
  const { afterWrite, dropSel } = useSkillsCtx();
  const [pending, setPending] = useState<string[]>(names);
  const [plan, setPlan] = useState<any>(null);
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [purgedN, setPurgedN] = useState(0);

  // 后端 purge 的 HTTP 契约里 name 是 union(string | string[])：经统一参数归一化后
  // 数组会被当成逗号串，所以批量时逐个调用、再聚合成同一份 results 形状。
  const callOne = async (name: string, extra: Record<string, unknown>) => {
    try {
      return (await api('/api/skills/purge', {
        method: 'POST',
        body: { name, ...extra },
      })) as any;
    } catch (e) {
      return {
        status: 'error',
        name,
        plan: { name, sources: [], targets: [], copies: 0 },
        removed: [],
        reason: String((e as Error)?.message || e),
      };
    }
  };

  const loadPlan = useCallback(async (list: string[]) => {
    setPlan(null);
    const results: any[] = [];
    for (const name of list) results.push(await callOne(name, { 'dry-run': true }));
    setPlan({ results });
  }, []);

  useEffect(() => {
    loadPlan(pending);
  }, [pending, loadPlan]);

  const results: any[] = plan?.results || [];
  const copies = results.reduce((n, r) => n + (r.plan?.copies || 0), 0);
  const plannedN = results.filter((r) => r.status === 'ok').length;

  const ok = () =>
    guard(async () => {
      setBusy(true);
      try {
        const rs: any[] = [];
        for (const name of pending) rs.push(await callOne(name, { force }));
        const doneN = rs.filter((x) => x.status === 'ok' && !x.dryRun).length;
        const restNames = rs.filter((x) => x.status !== 'ok' || x.dryRun).map((x) => x.name);
        const goneNames = pending.filter((n) => !restNames.includes(n));
        if (goneNames.length) dropSel(goneNames);
        await afterWrite();
        if (!restNames.length) {
          toast(`已彻底删除 ${doneN + purgedN} 个 skill`);
          onDone();
          return;
        }
        setPurgedN((n) => n + doneN);
        setPending(restNames);
        setForce(false);
        toast(`已删除 ${doneN} 个；剩 ${restNames.length} 个被阻止（多含实体副本，勾选后可重试）`);
      } finally {
        setBusy(false);
      }
    });

  const close = () => {
    if (purgedN) onDone();
    else onClose();
  };

  return (
    <Modal title={`彻底删除 · ${pending.length} 个 skill`} onClose={close}>
      <div className="vlegend">
        彻底删除 = <strong>各平台安装位置 + 订阅源实文件</strong>一起删，不可恢复。
        {purgedN ? <span> 本次已删 {purgedN} 个，剩余见下。</span> : null}
      </div>

      {plan?.error ? (
        <div className="tag bad" style={{ whiteSpace: 'pre-wrap' }}>
          {plan.error}
        </div>
      ) : !plan ? (
        <div className="muted" style={{ padding: '10px 2px' }}>
          正在预演删除清单…
        </div>
      ) : (
        <>
          <div className="list boxed" style={{ maxHeight: 300, overflow: 'auto' }}>
            {results.map((r) => {
              const tip = [
                ...(r.plan?.sources || []).map((s: any) => `订阅源  ${s.dir}`),
                ...(r.plan?.targets || []).map(
                  (c: any) =>
                    `安装位置  ${SCOPE_SHORT[c.scope] || c.scope}·${c.platformName || c.platform}  ${c.path}${
                      c.linkType ? '（链接）' : '（实体副本）'
                    }`,
                ),
              ].join('\n');
              return (
                <div key={r.name} className="row" style={{ padding: '6px 10px' }}>
                  <span className="name" title={r.name}>
                    {r.name}
                  </span>
                  {r.status === 'error' ? (
                    <span className="tag bad" title={r.reason}>
                      删除清单失败
                    </span>
                  ) : (
                    <>
                      <span className="desc muted" title={tip || '（订阅源与各平台目录里都没有）'}>
                        {r.plan?.targets?.length ? `安装 ${r.plan.targets.length} 处` : '未安装'}
                        {r.plan?.sources?.length ? ` · 订阅源 ${r.plan.sources.length} 份` : ''}
                      </span>
                      {r.plan?.copies ? <span className="tag bad">实体副本 {r.plan.copies}</span> : null}
                    </>
                  )}
                </div>
              );
            })}
            {!results.length ? <div className="row muted">（没有可删的项）</div> : null}
          </div>

          {copies ? (
            <label className="row" style={{ marginTop: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
              <span className="name">连实体副本一起删（--force）</span>
              <span className="desc muted">其中 {copies} 处是实体副本，可能含本地改动</span>
            </label>
          ) : null}
        </>
      )}

      <div className="dlg-acts">
        <button className="btn ghost" onClick={close}>
          取消
        </button>
        <button className="btn danger" disabled={busy || plan?.error || !plannedN} onClick={ok}>
          {busy ? '删除中…' : `彻底删除 ${plannedN} 个`}
        </button>
      </div>
    </Modal>
  );
}
