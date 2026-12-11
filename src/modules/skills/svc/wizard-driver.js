// Skill 同步向导的 driver：catalog 扫描 + 勾选持久化 + apply 编排。
//
// 与 wizard.js 的分工：状态机是纯的，这里是「有副作用的那一层」——
// 读订阅源/适配器、每次勾选落 store、最后按选择调用 applySync。
//
// 会话本身不落盘；跨进程/跨端保留的是 store.wizards['skill-sync']（只有勾选/作用域 +
// 上次 apply 结果，没有 step）。进程重启后新会话从第 1 步开始，勾选仍从那里恢复，
// 因此「退出再进，之前勾的还在」不依赖会话还在，也不会把上次的进度带过来。
import { projectRoot } from '../../../core/paths.js';
import { loadStore, mutateStore } from '../../../core/store.js';
import { getSettings } from '../../settings/service.js';
import { listSources } from './sources.js';
import { adaptersInfo } from './targets.js';
import { applySync, planSync } from './sync.js';
import { createWizard, WIZARD_ID, FLOW_ID, STEP_NAMES } from './wizard.js';

async function loadWizardState() {
  const store = await loadStore();
  // 原样返回（不在这里 normalize）：createWizard 靠「是否有持久化状态」决定要不要给默认勾选
  return store.wizards?.[WIZARD_ID] || null;
}

async function saveWizardState(state) {
  await mutateStore((s) => {
    s.wizards[WIZARD_ID] = state;
  });
}

function doneFrame({ cancelled, result, error, width }) {
  if (error) {
    return {
      v: 1,
      flow: FLOW_ID,
      title: 'Skill 同步',
      step: { index: 3, total: 3, name: STEP_NAMES[2] },
      stepNames: STEP_NAMES,
      prompt: '同步失败',
      mode: 'error',
      items: [],
      summary: '',
      error,
      keys: '修好后再按 enter 重试 · esc 取消',
      width,
    };
  }
  return {
    v: 1,
    flow: FLOW_ID,
    title: 'Skill 同步',
    step: { index: 3, total: 3, name: STEP_NAMES[2] },
    stepNames: STEP_NAMES,
    prompt: cancelled ? '已取消' : '同步完成',
    mode: 'done',
    items: [],
    summary: cancelled ? '没有写入任何文件（勾选保留，下次进入还在）' : '',
    result: cancelled ? { cancelled: true } : result,
    keys: 'enter / esc 关闭',
    width,
  };
}

export async function createSkillSyncDriver({ ctx = {} } = {}) {
  const project = ctx.project || projectRoot();
  const [sourceInfo, adapters, settings, state] = await Promise.all([
    listSources(),
    adaptersInfo({ project }),
    getSettings(),
    loadWizardState(),
  ]);

  const wizard = createWizard({ state, sources: sourceInfo.sources, platforms: adapters });
  let cols = Number(ctx.cols) || 100;
  let rows = Number(ctx.rows) || 30;
  let finished = false;
  let cancelled = false;
  let result = null;
  let error = '';
  let persistError = '';
  // 上次 apply 的结果快照（来自 store）：进入时就能回看，不必重跑
  let lastApply = state?.lastApply && typeof state.lastApply === 'object' ? state.lastApply : null;
  // 本次 apply 的实时进度：phase ∈ null | running | done | error
  let progress = null;
  let lastEmit = 0;

  const previous = () => (lastApply
    ? {
        at: lastApply.at || null,
        status: lastApply.status === 'ok' ? 'ok' : 'blocked',
        dryRun: lastApply.dryRun === true,
        counts: lastApply.counts || { ok: 0, skipped: 0, blocked: 0, failed: 0, would: 0 },
        items: lastApply.items || [],
      }
    : null);

  const current = () => {
    const f = finished || error ? doneFrame({ cancelled, result, error, width: cols }) : wizard.frame({ width: cols });
    if (persistError) f.error = persistError;
    f.previous = previous();
    if (progress) f.progress = progress;
    return f;
  };

  async function persist() {
    persistError = '';
    try {
      // 只落盘配置（sources/platforms/scope），不带 step；
      // lastApply 单独挂在同一个向导记录上，用于「回看上一次结果」。
      await saveWizardState({ ...wizard.state(), lastApply });
    } catch (err) {
      // 写盘失败不阻塞按键（只读磁盘 / 并发写冲突），把原因挂在帧上让用户看见
      persistError = '勾选未能落盘: ' + (err?.message || err);
    }
  }

  async function apply() {
    const args = wizard.applyArgs();
    try {
      const plan = await planSync({ ...args, project, dryRun: ctx.dryRun === true });
      if (!plan.skillCount) {
        error = '所选来源里没有可同步的 skill';
        return;
      }
      progress = { phase: 'running', done: 0, total: plan.pairs, items: [] };
      lastEmit = 0;
      result = await applySync({
        ...args,
        project,
        dryRun: ctx.dryRun === true,
        onProgress: (it, p) => {
          progress.done = p.done;
          progress.total = p.total;
          progress.items.push(it);
          // 展示层钩子：CLI 用它驱动 spinner/日志，Web 靠下面节流推帧
          driver.onProgress?.(it, p);
          const now = Date.now();
          // 节流推帧：逐条可感知，但不至于一个 skill 一帧把 WS 打满
          if (now - lastEmit > 120 || p.done === p.total) {
            lastEmit = now;
            driver.onUpdate?.();
          }
        },
      });
      progress.phase = 'done';
      wizard.markApplied(new Date().toISOString());
      lastApply = {
        at: wizard.state().lastAppliedAt,
        status: result.status,
        dryRun: result.dryRun,
        counts: result.counts,
        items: result.items,
      };
      await persist();
      finished = true;
    } catch (err) {
      if (progress) progress.phase = 'error';
      error = err?.message || String(err);
    }
  }

  const driver = {
    frame: () => current(),
    setSize(c, r) {
      if (Number.isFinite(Number(c))) cols = Math.min(500, Math.max(20, Math.floor(Number(c))));
      if (Number.isFinite(Number(r))) rows = Math.min(500, Math.max(10, Math.floor(Number(r))));
    },
    async handleKey(key, ch = '') {
      if (finished) return { frame: driver.frame(), done: true };
      if (error && key === 'esc') {
        cancelled = true;
        finished = true;
        return { frame: driver.frame(), done: true };
      }
      if (error) {
        // 失败后允许直接重试（enter）或取消（esc）
        if (key !== 'enter') return { frame: driver.frame(), done: false };
        error = '';
      }
      const r = wizard.key(key, ch);
      if (r.changed) await persist();

      if (r.action === 'cancel') {
        cancelled = true;
        finished = true;
        return { frame: driver.frame(), done: true };
      }
      if (r.action === 'apply') {
        await apply();
        return { frame: driver.frame(), done: finished };
      }
      return { frame: driver.frame(), done: false };
    },
    async dispose() { /* 无定时器/子进程，状态已随时落盘 */ },
    // 只读快照：CLI 非 TTY / agent 判断「上次勾了什么、下一步是什么」
    async snapshot() {
      const args = wizard.applyArgs();
      const plan = await planSync({ ...args, project });
      return {
        flow: FLOW_ID,
        step: { index: wizard.step, total: 3, name: STEP_NAMES[wizard.step - 1] },
        draft: { ...args, query: wizard.state().query },
        plan,
        mode: settings.skillSyncMode,
        lastAppliedAt: wizard.state().lastAppliedAt,
        previous: previous(),
        rows,
      };
    },
  };
  return driver;
}

export { createSkillSyncDriver as createDriver };
