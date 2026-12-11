// 「Skill 同步」页的会话入口（第二链路的前端承载）。
//
// 为什么还要一个模块：向导必须有个"在线实例"才能在面板里持续显示与重连；
// 但它不是通用终端——没有 flow 目录、没有任意命令输入，flow 固定为 skill-sync。
import * as service from './service.js';

export default {
  id: 'skillsync',
  title: 'Skill 同步',
  order: 25,
  view: () => import('./view.jsx'),

  actions: [
    {
      id: 'skill.sync.session.open',
      cli: ['skill', 'sync', 'session', 'open'],
      http: ['POST', '/api/skill-sync/sessions'],
      summary: '创建（或复用）一个 Skill 同步向导会话，返回 WS 地址与当前帧',
      flags: {
        session: { type: 'string', hint: '复用已有会话 id（断线重连/刷新）' },
        cols: { type: 'number', default: 100 },
        rows: { type: 'number', default: 30 },
      },
      run: (ctx) => service.openSession(ctx),
      render: (d) => `会话: ${d.id}  flow=${d.flow}  ${d.cols}×${d.rows}${d.resumed ? '（复用）' : ''}\nWS: ${d.ws}`,
    },
    {
      id: 'skill.sync.session.list',
      cli: ['skill', 'sync', 'session', 'list'],
      http: ['GET', '/api/skill-sync/sessions'],
      summary: '活动的同步向导会话（内存态；空闲 30 分钟回收）',
      run: () => service.listSessions(),
      render: (list) => (list.length
        ? list.map((s) => `${s.id}  ${s.cols}×${s.rows}  clients=${s.clients}  ${s.finished ? 'finished' : 'active'}  ${s.updatedAt}`).join('\n')
        : '（没有活动会话）'),
    },
    {
      id: 'skill.sync.session.show',
      cli: ['skill', 'sync', 'session', 'show'],
      http: ['GET', '/api/skill-sync/sessions/:id'],
      summary: '读取同步向导会话的当前帧（重连 / 调试用）',
      args: ['id'],
      run: (ctx) => service.showSession(ctx),
      render: (d) => `${d.id}  ${d.flow}  ${d.cols}×${d.rows}  clients=${d.clients}  ${d.finished ? 'finished' : 'active'}`,
    },
    {
      id: 'skill.sync.session.close',
      cli: ['skill', 'sync', 'session', 'close'],
      http: ['DELETE', '/api/skill-sync/sessions/:id'],
      summary: '关闭同步向导会话（不影响已持久化的勾选）',
      args: ['id'],
      run: (ctx) => service.closeSession(ctx),
      render: (d) => (d.closed ? `已关闭: ${d.id}` : `会话不存在: ${d.id}`),
    },
  ],
};
