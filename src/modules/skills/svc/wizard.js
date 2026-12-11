// Skill 同步向导的纯状态机：帧、键位、勾选、步骤。
//
// 刻意不碰 fs / store —— 网络与磁盘在 wizard-driver.js。
// 这样「勾选怎么变」可以用单测直接钉住（tests/unit/wizard.test.mjs），
// 而 CLI TTY 与 Web 面板消费的是同一个 frame（渲染器不同，语义相同）。
//
// 交互范式对齐 vercel-labs/skills（npx skills）的 searchMultiselect：
// ❯ 光标 / ◉ 勾选 / 空格切换 / ctrl+a 全选 / ↑↓ 移动 / enter 下一步 / esc 取消。
//
// 持久化边界：只保存「勾选与作用域」这类配置，**不保存 step**。
// 每次进入都从第 1 步开始，之前勾过的来源/平台作为默认已勾选项出现；
// 上次走到哪一步、是否待 apply 都不该带过来。

export const WIZARD_ID = 'skill-sync';
export const FLOW_ID = 'skill-sync';
export const STEP_NAMES = ['选择 Skill Hub', '选择同步平台', '确认并 apply'];

const KEYS_MULTI = '↑↓ 移动 · 空格 勾选 · ctrl+a 全选 · enter 下一步 · esc 取消';
const KEYS_PLATFORM = '↑↓ 移动 · 空格 勾选 · ctrl+a 全选 · tab 切作用域 · enter 下一步 · esc 取消';
const KEYS_CONFIRM = 'enter 执行同步 · esc 取消（不写任何文件）';

export function emptyState() {
  return { sources: [], platforms: [], scope: 'project', query: '', lastAppliedAt: null };
}

export function normalizeWizardState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    sources: strList(raw.sources),
    platforms: strList(raw.platforms),
    scope: raw.scope === 'user' ? 'user' : 'project',
    query: typeof raw.query === 'string' ? raw.query : '',
    lastAppliedAt: typeof raw.lastAppliedAt === 'string' ? raw.lastAppliedAt : null,
  };
}

function strList(v) {
  return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];
}

function leaf(p) {
  return String(p || '').split(/[\\/]/).filter(Boolean).pop() || String(p || '');
}

export function createWizard({ state: initialState, sources = [], platforms = [] } = {}) {
  // 注意：内层有同名 state() 取数器，参数必须换名——否则函数声明提升会把参数覆盖成函数，
  // 持久化状态会被静默忽略（表现为每次进入都回到默认勾选）。
  const fresh = !initialState;
  const st = normalizeWizardState(initialState);
  // 进度从第 1 步开始：持久化里没有 step，也不接受外部传入。
  st.step = 1;
  const sourceItems = sources.map((s) => ({
    id: s.path,
    label: s.remote ? '远程订阅' : leaf(s.path),
    path: s.path,
    count: Number(s.count) || 0,
    hint: s.remote ? s.path : String(s.path),
    detail: [s.current ? '当前主源' : '', `${s.count ?? 0} 个 skill`].filter(Boolean).join(' · '),
    disabled: s.exists === false,
  }));
  // 持久化里有、当前订阅清单里已经没有的来源：不静默删勾选，标成 disabled 让人看见。
  for (const p of st.sources) {
    if (!sourceItems.some((x) => x.id === p)) {
      sourceItems.push({ id: p, label: leaf(p), path: p, hint: p, detail: '已不在订阅列表', disabled: true });
    }
  }

  const platformItems = platforms.map((p) => ({
    id: p.id,
    label: p.name,
    hint: p.id,
    userDir: p.userDir || '',
    projectDir: p.projectDir || '',
    detail: p.isDefault ? '默认平台' : p.enabled ? '已启用' : '',
    disabled: false,
  }));
  for (const id of st.platforms) {
    if (!platformItems.some((x) => x.id === id)) {
      platformItems.push({ id, label: id, hint: id, detail: '当前未启用', disabled: true });
    }
  }

  // 首次进入的默认勾选：主源 + 已启用平台。只有「从未持久化过」才给默认值；
  // 用户主动全不选也是一种有效选择，不能下次进入又替他勾回去。
  if (fresh && !st.sources.length) {
    const cur = sourceItems.find((s) => !s.disabled && sources.find((x) => x.path === s.id)?.current);
    const first = cur || sourceItems.find((s) => !s.disabled);
    if (first) st.sources = [first.id];
  }
  if (fresh && !st.platforms.length) {
    const enabled = platforms.filter((p) => p.enabled).map((p) => p.id);
    st.platforms = enabled.length ? enabled : platformItems.slice(0, 1).map((p) => p.id);
  }

  const sourceSet = () => new Set(st.sources);
  const platformSet = () => new Set(st.platforms);

  let cursor = 0;
  let error = '';
  let lastChanged = '';

  function visible() {
    if (st.step === 1) {
      const q = st.query.trim().toLowerCase();
      return q
        ? sourceItems.filter((s) => (s.label + ' ' + s.path).toLowerCase().includes(q))
        : sourceItems;
    }
    if (st.step === 2) return platformItems;
    return [
      { id: 'apply', label: '执行同步', hint: 'enter', detail: '', disabled: false },
      { id: 'cancel', label: '取消', hint: 'esc', detail: '不写任何文件', disabled: false },
    ];
  }

  function clampCursor() {
    const list = visible();
    if (!list.length) { cursor = 0; return; }
    if (cursor >= list.length) cursor = list.length - 1;
    if (cursor < 0) cursor = 0;
  }

  function checkedSet() {
    return st.step === 2 ? platformSet() : sourceSet();
  }

  function toggleAt(index) {
    const list = visible();
    const item = list[index];
    if (!item || item.disabled) return false;
    const set = checkedSet();
    const target = st.step === 2 ? st.platforms : st.sources;
    if (set.has(item.id)) {
      const next = target.filter((x) => x !== item.id);
      st.step === 2 ? (st.platforms = next) : (st.sources = next);
    } else {
      target.push(item.id);
    }
    return true;
  }

  function move(delta) {
    const list = visible();
    if (!list.length) return false;
    let next = cursor;
    for (let i = 0; i < list.length; i++) {
      next += delta;
      if (next < 0) next = list.length - 1;
      if (next >= list.length) next = 0;
      if (!list[next].disabled) break;
    }
    if (next === cursor) return false;
    cursor = next;
    return true;
  }

  function frame({ width = 100 } = {}) {
    const list = visible();
    const isConfirm = st.step === 3;
    const checked = checkedSet();
    const items = list.map((item, i) => {
      // 平台这一步把「这次会写到哪」直接标在行上（与 npx skills 的 agent hint 同口径）
      const hint = st.step === 2
        ? (st.scope === 'user' ? item.userDir || item.hint : item.projectDir || item.hint)
        : item.hint;
      return {
        id: item.id,
        label: item.label,
        hint: hint || '',
        detail: item.detail || '',
        checked: isConfirm ? i === 0 : checked.has(item.id),
        cursor: i === cursor,
        disabled: item.disabled,
      };
    });

    const selectedSources = sourceItems.filter((s) => st.sources.includes(s.id));
    const skillCount = selectedSources.reduce((n, s) => n + s.count, 0);
    const scopeName = st.scope === 'project' ? '项目级' : '用户级';
    const summary = isConfirm
      ? `将同步 ${skillCount} 个 skill × ${st.platforms.length} 个平台 · ${scopeName}`
      : `已选 ${st.sources.length} 个来源 · ${st.platforms.length} 个平台 · ${scopeName}`;

    let prompt;
    if (st.step === 1) prompt = `选择来源（空格勾选${st.query ? ` · 过滤: ${st.query}` : ' · 输入字符过滤'}）`;
    else if (st.step === 2) prompt = `选择同步平台（作用域: ${scopeName}，tab 切换）`;
    else prompt = '确认后才会真正写入平台目录；esc 取消不落盘';

    return {
      v: 1,
      flow: FLOW_ID,
      title: 'Skill 同步',
      step: { index: st.step, total: 3, name: STEP_NAMES[st.step - 1] },
      stepNames: STEP_NAMES,
      prompt,
      mode: isConfirm ? 'confirm' : 'multi',
      items,
      summary,
      error,
      keys: st.step === 1 ? KEYS_MULTI : st.step === 2 ? KEYS_PLATFORM : KEYS_CONFIRM,
      width,
    };
  }

  // 返回 { changed, action }。action ∈ '' | 'apply' | 'cancel'。
  function key(name, ch = '') {
    error = '';
    lastChanged = '';
    if (name === 'esc') return { changed: false, action: 'cancel' };

    if (name === 'up') return { changed: move(-1), action: '' };
    if (name === 'down') return { changed: move(1), action: '' };
    if (name === 'cursor' && Number.isFinite(Number(ch))) {
      cursor = Math.max(0, Math.min(visible().length - 1, Number(ch)));
      return { changed: false, action: '' };
    }
    if (name === 'toggle' && Number.isFinite(Number(ch)) && st.step < 3) {
      const ok = toggleAt(Number(ch));
      lastChanged = ok ? 'toggle' : '';
      return { changed: ok, action: '' };
    }
    if (name === 'space' && st.step < 3) {
      const ok = toggleAt(cursor);
      lastChanged = ok ? 'toggle' : '';
      return { changed: ok, action: '' };
    }
    if (name === 'all' && st.step < 3) {
      const list = visible().filter((x) => !x.disabled);
      const set = checkedSet();
      const allOn = list.length > 0 && list.every((x) => set.has(x.id));
      const ids = list.map((x) => x.id);
      if (st.step === 2) st.platforms = allOn ? [] : ids;
      else st.sources = allOn ? [] : ids;
      return { changed: true, action: '' };
    }
    if (name === 'tab' && st.step === 2) {
      st.scope = st.scope === 'project' ? 'user' : 'project';
      return { changed: true, action: '' };
    }
    if (name === 'backspace' && st.step === 1) {
      if (!st.query) return { changed: false, action: '' };
      st.query = st.query.slice(0, -1);
      clampCursor();
      return { changed: true, action: '' };
    }
    if (name === 'char' && st.step === 1 && ch) {
      st.query += ch;
      clampCursor();
      return { changed: true, action: '' };
    }
    if (name === 'enter') {
      if (st.step < 3) {
        st.step += 1;
        cursor = 0;
        return { changed: true, action: '' };
      }
      if (!st.sources.length) {
        error = '至少选择一个来源';
        return { changed: false, action: '' };
      }
      if (!st.platforms.length) {
        error = '至少选择一个平台';
        return { changed: false, action: '' };
      }
      return { changed: false, action: 'apply' };
    }
    return { changed: false, action: '' };
  }

  function state() {
    return {
      sources: [...st.sources],
      platforms: [...st.platforms],
      scope: st.scope,
      query: st.query,
      lastAppliedAt: st.lastAppliedAt,
    };
  }

  function applyArgs() {
    return { sources: [...st.sources], platforms: [...st.platforms], scope: st.scope };
  }

  return {
    frame,
    key,
    state,
    applyArgs,
    setSize() { /* 宽度在 frame({width}) 时传入；这里保留 driver 协议 */ },
    markApplied(at) { st.lastAppliedAt = at; },
    get scope() { return st.scope; },
    get step() { return st.step; },
    get lastChanged() { return lastChanged; },
  };
}
