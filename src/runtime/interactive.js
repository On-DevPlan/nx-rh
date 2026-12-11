// 交互通道的装配层：把带 `interactive` 的 action（当前只有 skill-sync 一条）派生成 WS 路由。
//
// 与 api.js 同一定位——这里不写业务、不做会话管理，只做两件事：
//   1. 声明唯一 WS 端点（浏览器拿到的是「会话 + 该端点」，端点不散落在前端代码里）
//   2. 校验握手请求（路径 / Origin / 会话 id），交给 core/interactive 附着
import { acceptUpgrade as wsAccept, rejectUpgrade } from '../core/ws.js';
import { attachSession } from '../core/interactive.js';
import { ACTIONS } from './registry.js';

export const SKILL_SYNC_WS_PATH = '/api/skill-sync/ws';

// 只允许本机来源：浏览器页面（任意站点）都能对本机发 WS，
// 不做 Origin 校验等于把向导通道暴露给任意网页（与 api.js 的写操作同口径）。
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // 非浏览器客户端（agent / 测试）不带 Origin
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

// 已声明 interactive 的 action 才能开通道——注册表在装载期已校验
// 「flow 必须有 action 声明」，这条函数只是把结论暴露给测试/诊断。
export function interactiveActions() {
  return ACTIONS.filter((a) => a.interactive && a.interactive.flow);
}

function queryInt(url, key, fallback) {
  const n = Number(url.searchParams.get(key));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// server.on('upgrade', handleUpgrade)
export function handleUpgrade(req, socket, head) {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    rejectUpgrade(socket, 400, '无效的请求地址');
    return;
  }
  if (url.pathname !== SKILL_SYNC_WS_PATH) {
    socket.destroy();
    return;
  }
  if (!originAllowed(req)) {
    rejectUpgrade(socket, 403, '拒绝跨源 WebSocket 连接（Origin 不是本机地址）');
    return;
  }
  const session = url.searchParams.get('session') || '';
  if (!session) {
    rejectUpgrade(socket, 400, '缺少 session 参数');
    return;
  }

  let conn;
  try {
    conn = wsAccept(req, socket, head);
  } catch {
    socket.destroy();
    return;
  }
  attachSession(session, conn, {
    cols: queryInt(url, 'cols', undefined),
    rows: queryInt(url, 'rows', undefined),
  });
}
