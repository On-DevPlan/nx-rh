// 同步向导的会话内核：flow 注册 + 会话管理 + WS 协议分发。
//
// 范围：只服务「把 Skill Hub 的 skills 同步到用户平台」这一条交互流程。
// 它不是 PTY、不 fork 子进程、不接受任意命令输入——用户按的是语义键
// （上下/空格/回车/esc），画面由业务 driver 产出整帧。
// core 只负责「会话活着、多端能看、断线能重连、空闲会回收」。
//
// 会话**不落盘**——落盘的是业务勾选（store.wizards）。进程重启后新会话由
// driver 从 store 恢复，因此「退出再进勾选还在」不依赖会话持久化。
import { newId } from './store.js';
import { badInput, conflict, notFound } from './errors.js';

const PROTOCOL_VERSION = 1;
const MAX_CLIENTS = 4;
const DEFAULT_MAX_SESSIONS = 8;
const IDLE_TTL_MS = 30 * 60 * 1000; // 无连接 30 分钟回收
const RECLAIM_IDLE_MS = 5 * 60 * 1000; // 超限时先回收「无连接且闲置 5 分钟」的
const SWEEP_MS = 60 * 1000;

const FLOWS = new Map();
const SESSIONS = new Map();

const KEY_NAMES = new Set([
  'up', 'down', 'space', 'enter', 'esc', 'tab', 'all', 'backspace', 'char', 'cursor', 'toggle',
]);

function maxSessions() {
  const n = Number(process.env.NX_RH_MAX_SESSIONS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_MAX_SESSIONS;
}

function clampSize(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(500, Math.max(20, Math.floor(n)));
}

export function registerFlow(flow) {
  if (!flow || typeof flow.id !== 'string' || !flow.id) throw new Error('flow 必须有 id');
  if (typeof flow.createDriver !== 'function') throw new Error(`flow ${flow.id} 缺少 createDriver`);
  if (FLOWS.has(flow.id)) throw new Error('flow id 重复: ' + flow.id);
  FLOWS.set(flow.id, {
    id: flow.id,
    title: flow.title || flow.id,
    summary: flow.summary || '',
    steps: Array.isArray(flow.steps) ? flow.steps : [],
    createDriver: flow.createDriver,
  });
  return flow.id;
}

export function hasFlow(id) {
  return FLOWS.has(String(id || ''));
}

export function flowIds() {
  return [...FLOWS.keys()];
}

export function sessionInfo(s) {
  return {
    id: s.id,
    flow: s.flowId,
    cols: s.cols,
    rows: s.rows,
    clients: s.clients.size,
    finished: s.finished,
    rev: s.rev,
    createdAt: new Date(s.createdAt).toISOString(),
    updatedAt: new Date(s.updatedAt).toISOString(),
  };
}

export function listSessions() {
  return [...SESSIONS.values()].map(sessionInfo);
}

export function getSession(id) {
  return SESSIONS.get(String(id || '')) || null;
}

function touch(s) {
  s.updatedAt = Date.now();
  s.idleAt = Date.now();
}

function ensureCapacity() {
  if (SESSIONS.size < maxSessions()) return;
  const now = Date.now();
  for (const s of [...SESSIONS.values()]) {
    if (!s.clients.size && now - s.idleAt > RECLAIM_IDLE_MS) disposeSession(s.id).catch(() => {});
  }
  if (SESSIONS.size >= maxSessions()) {
    throw conflict(`交互会话数已达上限（${maxSessions()}），先关闭不用的会话（nx-rh terminal close <id>）`);
  }
}

let sweeper = null;
function startSweeper() {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const now = Date.now();
    for (const s of [...SESSIONS.values()]) {
      if (!s.clients.size && now - s.idleAt > IDLE_TTL_MS) disposeSession(s.id).catch(() => {});
    }
  }, SWEEP_MS);
  sweeper.unref?.();
}

// 创建或复用会话。返回 { session, resumed, frame }。
// 带 session 且存在 → 复用（面板刷新 / WS 重连）；不存在（进程重启过）→ 新建，
// 状态由 driver 从 store 恢复，用户的勾选因此仍在。
export async function createSession({ flow, session, cols, rows, ctx } = {}) {
  const def = FLOWS.get(String(flow || ''));
  if (!def) throw badInput(`未知交互 flow: ${flow}（可用: ${flowIds().join(' / ')}）`);

  if (session && SESSIONS.has(session)) {
    const s = SESSIONS.get(session);
    if (s.flowId !== def.id) throw conflict(`会话 ${session} 属于 flow ${s.flowId}，不能当 ${def.id} 用`);
    s.cols = clampSize(cols, s.cols);
    s.rows = clampSize(rows, s.rows);
    touch(s);
    return { session: s, resumed: true, frame: s.driver.frame() };
  }

  ensureCapacity();
  const id = session || newId('is');
  const driver = await def.createDriver({ ctx: ctx || {}, session: id });
  if (!driver || typeof driver.frame !== 'function' || typeof driver.handleKey !== 'function') {
    throw new Error(`flow ${def.id} 的 driver 不完整（需要 frame / handleKey）`);
  }
  const s = {
    id,
    flowId: def.id,
    driver,
    ctx: ctx || {},
    cols: clampSize(cols, 100),
    rows: clampSize(rows, 30),
    clients: new Set(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    idleAt: Date.now(),
    rev: 0,
    finished: false,
    chain: Promise.resolve(),
  };
  SESSIONS.set(id, s);
  // driver 在长操作（如 apply）中可主动要求推帧：Web 端因此能看到逐条进度，
  // 而不是等整个 apply 结束才收到一帧结果。
  driver.onUpdate = () => { if (!s.finished) pushFrame(s); };
  startSweeper();
  return { session: s, resumed: false, frame: driver.frame() };
}

function deliver(conn, msg) {
  conn.send(JSON.stringify({ v: PROTOCOL_VERSION, ...msg }));
}

function broadcast(s, msg) {
  const text = JSON.stringify({ v: PROTOCOL_VERSION, ...msg });
  for (const c of [...s.clients]) c.send(text);
}

function pushFrame(s) {
  s.rev += 1;
  const frame = s.driver.frame();
  if (frame && frame.mode === 'done') s.finished = true;
  broadcast(s, { type: 'frame', rev: s.rev, frame });
  return frame;
}

function onClientMessage(s, conn, text) {
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    deliver(conn, { type: 'error', code: 'BAD_MESSAGE', message: '消息必须是 JSON' });
    return;
  }
  if (!msg || typeof msg !== 'object') {
    deliver(conn, { type: 'error', code: 'BAD_MESSAGE', message: '消息必须是对象' });
    return;
  }
  if (msg.type === 'ping') {
    deliver(conn, { type: 'pong', ts: Date.now() });
    return;
  }
  if (msg.type === 'hello') {
    if (Number.isFinite(Number(msg.cols)) || Number.isFinite(Number(msg.rows))) {
      s.cols = clampSize(msg.cols, s.cols);
      s.rows = clampSize(msg.rows, s.rows);
      s.driver.setSize?.(s.cols, s.rows);
    }
    deliver(conn, readyMessage(s));
    pushFrame(s);
    return;
  }
  if (msg.type === 'resize') {
    const cols = clampSize(msg.cols, s.cols);
    const rows = clampSize(msg.rows, s.rows);
    if (cols === s.cols && rows === s.rows) return;
    s.cols = cols;
    s.rows = rows;
    s.driver.setSize?.(cols, rows);
    pushFrame(s);
    return;
  }
  if (msg.type !== 'key') {
    deliver(conn, { type: 'error', code: 'BAD_MESSAGE', message: '未知消息类型: ' + msg.type });
    return;
  }
  if (!KEY_NAMES.has(msg.key)) {
    deliver(conn, { type: 'error', code: 'BAD_MESSAGE', message: '未知按键: ' + msg.key });
    return;
  }
  // 按键串行：一个会话的所有输入端共用一条 promise 链，
  // 避免两个客户端同时按 enter 触发两次 apply（写盘动作必须一次）。
  s.chain = s.chain
    .then(async () => {
      touch(s);
      const out = await s.driver.handleKey(msg.key, typeof msg.ch === 'string' ? msg.ch : '');
      if (out && out.frame === false) return; // driver 表示「无变化」时才跳过重推
      pushFrame(s);
    })
    .catch((err) => {
      deliver(conn, { type: 'error', code: err?.code || 'INTERNAL', message: err?.message || String(err) });
    });
}

function readyMessage(s) {
  return {
    type: 'ready',
    session: sessionInfo(s),
    capabilities: { resize: 'render', multiClient: true, persist: 'selection' },
  };
}

// 附着一条已升级的 WS 连接。同一会话允许多端同时看（帧广播，任一端按键都生效）。
export function attachSession(sessionId, conn, { cols, rows } = {}) {
  const s = SESSIONS.get(String(sessionId || ''));
  if (!s) {
    deliver(conn, { type: 'error', code: 'SESSION_GONE', message: '会话不存在（服务可能重启过），请重新创建' });
    conn.close(1000, 'session gone');
    return false;
  }
  if (s.clients.size >= MAX_CLIENTS) {
    deliver(conn, { type: 'error', code: 'BUSY', message: `会话最多 ${MAX_CLIENTS} 个客户端` });
    conn.close(1008, 'too many clients');
    return false;
  }

  s.clients.add(conn);
  if (cols || rows) {
    s.cols = clampSize(cols, s.cols);
    s.rows = clampSize(rows, s.rows);
    s.driver.setSize?.(s.cols, s.rows);
  }
  touch(s);

  conn.onmessage = (text) => onClientMessage(s, conn, text);
  conn.onclose = () => {
    s.clients.delete(conn);
    touch(s);
    clearInterval(conn._hb);
  };
  conn.onpong = () => { conn._lastPong = Date.now(); };

  deliver(conn, readyMessage(s));
  pushFrame(s);

  // 心跳：25s 一次 ping，60s 没有 pong 视为断线（半开连接在 Windows 上很常见）
  conn._lastPong = Date.now();
  conn._hb = setInterval(() => {
    if (Date.now() - conn._lastPong > 60000) {
      conn.close(1001, 'heartbeat timeout');
      return;
    }
    conn.ping();
  }, 25000);
  conn._hb.unref?.();
  return true;
}

export async function disposeSession(id, reason = 'closed') {
  const s = SESSIONS.get(String(id || ''));
  if (!s) return false;
  SESSIONS.delete(s.id);
  for (const c of [...s.clients]) {
    try { c.close(1000, reason); } catch { /* noop */ }
  }
  try { await s.driver.dispose?.(); } catch { /* 释放失败不阻塞回收 */ }
  return true;
}

export function disposeAll(reason = 'server stopping') {
  const ids = [...SESSIONS.keys()];
  ids.forEach((id) => { disposeSession(id, reason).catch(() => {}); });
}

export function requireSession(id) {
  const s = getSession(id);
  if (!s) throw notFound('交互会话不存在或已结束: ' + (id || ''));
  return s;
}
