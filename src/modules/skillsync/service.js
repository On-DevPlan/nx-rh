// 「Skill 同步」第二条链路的 HTTP 面。
//
// 范围刻意收窄：这条链路只服务一个流程（skill-sync：选 Hub → 选平台 → apply），
// 不提供 flow 目录、不提供通用命令执行；session 只是这个向导的在线实例。
// WS 地址只在这里拼一次——前端不写死 /api/skill-sync/ws（registry 测试要求
// 视图里的 /api 字面量都必须能对回路由表，而 WS 端点没有 http 路由）。
import * as interactive from '../../core/interactive.js';
import { projectRoot } from '../../core/paths.js';

export const FLOW_ID = 'skill-sync';
export const WS_PATH = '/api/skill-sync/ws';

function wsOf(id) {
  return WS_PATH + '?session=' + encodeURIComponent(id);
}

function decorate(s) {
  return { ...interactive.sessionInfo(s), ws: wsOf(s.id) };
}

export function listSessions() {
  return interactive.listSessions().map((s) => ({ ...s, ws: wsOf(s.id) }));
}

export async function openSession({ session, cols, rows } = {}) {
  const { session: s, resumed, frame } = await interactive.createSession({
    flow: FLOW_ID,
    session,
    cols,
    rows,
    ctx: { project: projectRoot() },
  });
  return { ...decorate(s), resumed, frame };
}

export function showSession({ id } = {}) {
  const s = interactive.requireSession(id);
  return { ...decorate(s), frame: s.driver.frame() };
}

export async function closeSession({ id } = {}) {
  const closed = await interactive.disposeSession(id, 'closed by user');
  return { id, closed };
}
