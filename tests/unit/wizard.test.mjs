// Skill 同步向导状态机：勾选、步骤、作用域、过滤、持久化快照。
// 交互范式对齐 npx skills：空格切换 / a 全选 / ↑↓ / tab 切作用域 / enter / esc。
// 持久化只含勾选与作用域，不含 step——每次进入都从第 1 步开始。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWizard, normalizeWizardState, emptyState } from '../../src/modules/skills/svc/wizard.js';

const SOURCES = [
  { path: 'D:/hubs/main', count: 5, current: true, exists: true },
  { path: 'D:/hubs/extra', count: 2, current: false, exists: true },
  { path: 'C:/Users/x/.nx-rh/remote', count: 9, remote: true, exists: true },
];
const PLATFORMS = [
  { id: 'trae', name: 'Trae', enabled: true, isDefault: true },
  { id: 'claude', name: 'Claude Code', enabled: true },
  { id: 'cursor', name: 'Cursor', enabled: false },
];

const wizard = (state) => createWizard({ state, sources: SOURCES, platforms: PLATFORMS });

test('首次进入：默认勾主源 + 已启用平台', () => {
  const w = wizard(null);
  assert.deepEqual(w.state().sources, ['D:/hubs/main']);
  assert.deepEqual(w.state().platforms, ['trae', 'claude']);
  const f = w.frame();
  assert.equal(f.step.index, 1);
  assert.equal(f.mode, 'multi');
  assert.equal(f.items[0].cursor, true);
  assert.equal(f.items[0].checked, true);
});

test('空格切换、a 全选：每一步的勾选都写进 state()', () => {
  const w = wizard(null);
  assert.equal(w.key('space').changed, true);
  assert.deepEqual(w.state().sources, []);
  assert.equal(w.key('all').changed, true);
  assert.deepEqual(w.state().sources, ['D:/hubs/main', 'D:/hubs/extra', 'C:/Users/x/.nx-rh/remote']);
  // 再按一次 a：全关
  w.key('all');
  assert.deepEqual(w.state().sources, []);
});

test('步骤推进与作用域：enter 进第二步，tab 切 project/user', () => {
  const w = wizard(null);
  w.key('enter');
  assert.equal(w.frame().step.index, 2);
  assert.equal(w.frame().prompt.includes('项目级'), true);
  assert.equal(w.key('tab').changed, true);
  assert.equal(w.state().scope, 'user');
  assert.equal(w.frame().prompt.includes('用户级'), true);
  w.key('space');
  assert.deepEqual(w.state().platforms, ['claude']);
});

test('第三步确认：enter 返回 apply，空选择时给出错误且不 apply', () => {
  const w = wizard(null);
  w.key('enter'); // step1 → 2
  w.key('enter'); // step2 → 3
  const f = w.frame();
  assert.equal(f.mode, 'confirm');
  assert.equal(f.summary.includes('5 个 skill'), true);
  assert.equal(w.key('enter').action, 'apply');

  const empty = wizard({ sources: [], platforms: [] });
  empty.key('enter');
  empty.key('enter');
  const r = empty.key('enter');
  assert.equal(r.action, '');
  assert.equal(empty.frame().error, '至少选择一个来源');
});

test('退出再进：勾选还在，但进度从第 1 步重新开始（不带上次的 step）', () => {
  const w = wizard(null);
  w.key('space'); // 取消主源
  w.key('down');
  w.key('space'); // 勾 extra
  w.key('enter');
  w.key('tab');
  w.key('down');
  w.key('space'); // 勾 claude？当前 cursor 在平台第一项，down 到 claude

  const snap = w.state();
  assert.equal('step' in snap, false);
  assert.equal(normalizeWizardState(snap).sources.includes('D:/hubs/extra'), true);

  const again = wizard(snap);
  assert.deepEqual(again.state().sources, snap.sources);
  assert.deepEqual(again.state().platforms, snap.platforms);
  assert.equal(again.state().scope, 'user');
  // 关键回归：第二次进来必须回到第 1 步，而不是停在上次的第 2 步
  assert.equal(again.frame().step.index, 1);
  assert.equal(again.frame().mode, 'multi');
});

test('持久化里残留 step（旧版本写下的）：读回后仍从第 1 步开始', () => {
  const legacy = { step: 3, sources: ['D:/hubs/extra'], platforms: ['trae'], scope: 'user' };
  const w = wizard(legacy);
  const f = w.frame();
  assert.equal(f.step.index, 1);
  assert.equal(f.mode, 'multi');
  assert.deepEqual(w.state().sources, ['D:/hubs/extra']);
  assert.deepEqual(w.state().platforms, ['trae']);
  assert.equal('step' in w.state(), false);
});

test('输入字符过滤 + backspace；过滤后光标仍落在可用项上', () => {
  const w = wizard(null);
  w.key('char', 'x');
  const f = w.frame();
  assert.equal(f.items.length, 2); // D:/hubs/extra 与 C:/Users/x/… 命中
  w.key('backspace');
  w.key('backspace');
  assert.equal(w.frame().items.length, 3);
});

test('esc 返回 cancel；不可用项不能被勾选', () => {
  const w = wizard({ sources: ['D:/gone'], platforms: [], step: 1 });
  const gone = w.frame().items.find((i) => i.id === 'D:/gone');
  assert.equal(gone.disabled, true);
  const idx = w.frame().items.findIndex((i) => i.id === 'D:/gone');
  w.key('cursor', String(idx));
  assert.equal(w.key('space').changed, false);
  assert.deepEqual(w.state().sources, ['D:/gone']);
  assert.equal(w.key('esc').action, 'cancel');
});

test('normalizeWizardState 收敛脏数据（并丢弃 step）', () => {
  assert.deepEqual(normalizeWizardState(null), emptyState());
  const s = normalizeWizardState({ step: 99, sources: [' a ', '', 3], platforms: 'x', scope: 'weird', query: 5 });
  assert.equal('step' in s, false);
  assert.deepEqual(s.sources, ['a', '3']);
  assert.deepEqual(s.platforms, []);
  assert.equal(s.scope, 'project');
  assert.equal(s.query, '');
});
