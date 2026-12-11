// 交互通道的两条入口 action：
//   skill.hub.interactive —— 开交互会话（CLI 真 TTY 进向导；Web「Skill 同步」页走 WS）
//   skill.hub.sync        —— 向导 apply 的脚本化等价（来源 × 平台）
//
// 单独成文件是为了让 index.js 的 action 表保持可读（单文件行数上限 500）。
// import 本模块即完成 flow 注册：注册表在装载期校验「flow 必须有 action 声明」。
import { projectRoot } from '../../core/paths.js';
import { badInput } from '../../core/errors.js';
import { registerFlow } from '../../core/interactive.js';
import { createSkillSyncDriver, createDriver } from './svc/wizard-driver.js';
import { applySync } from './svc/sync.js';

const TO = { type: 'string', enum: ['user', 'global', 'project', 'all'], default: 'project' };
const projectOf = (ctx) => ctx.project || projectRoot();

registerFlow({
  id: 'skill-sync',
  title: 'Skill 同步',
  summary: '选 Skill Hub → 选平台 → 勾选持久化 → apply 确认',
  steps: ['选择 Skill Hub', '选择同步平台', '确认并 apply'],
  createDriver: createSkillSyncDriver,
});

export const actions = [
  {
    // 第二链路：交互式同步向导。真 TTY 里由 runtime/tty.js 接管（raw 模式），
    // 非 TTY / --json 输出当前快照；Web 面板走「Skill 同步」页开 WS 会话。
    // http 刻意是 null：它的对端不是「一次请求拿结果」，而是会话通道。
    id: 'skill.hub.interactive',
    // 别名 i：同一 action，识别后走完全相同的 TTY 判定与参数校验。
    cli: [['skill', 'hub', 'interactive'], ['skill', 'hub', 'i']],
    http: null,
    interactive: { flow: 'skill-sync' },
    summary: '交互式 Skill 同步向导（选来源 → 选平台 → 勾选持久化 → apply 确认；Web 走「Skill 同步」页）',
    flags: { project: { type: 'string' }, 'dry-run': { type: 'boolean', hint: 'apply 只预演' } },
    run: async (ctx) => {
      const driver = await createDriver({ ctx: { project: projectOf(ctx), dryRun: ctx['dry-run'] === true } });
      const snap = await driver.snapshot();
      await driver.dispose();
      return snap;
    },
    render: (d) => {
      const c = d.previous?.counts;
      const lines = [
        `flow: ${d.flow}  step ${d.step.index}/3 · ${d.step.name}（每次进入从第 1 步开始）`,
        `来源: ${d.draft.sources.join(' , ') || '（未选）'}`,
        `平台: ${d.draft.platforms.join(' , ') || '（未选）'}  作用域: ${d.draft.scope}`,
        `计划: ${d.plan.skillCount} 个 skill × ${d.draft.platforms.length} 个平台（${d.plan.mode}）`,
        d.lastAppliedAt
          ? `上次 apply: ${d.lastAppliedAt} · 成功 ${c?.ok ?? 0} / 跳过 ${c?.skipped ?? 0} / 阻塞 ${c?.blocked ?? 0} / 失败 ${c?.failed ?? 0}`
          : '尚未 apply 过',
        '',
        '交互式执行: nx-rh skill hub interactive（别名 nx-rh skill hub i；真终端里进入向导）',
        'Web: nx-rh serve → 「Skill 同步」页 · 脚本化: nx-rh skill hub sync --help',
      ];
      for (const it of (d.previous?.items || []).filter((x) => x.status === 'failed' || x.status === 'blocked').slice(0, 5)) {
        lines.push(`  ! ${it.skill} → ${it.platform}: ${it.reason || it.status}`);
      }
      return lines.join('\n');
    },
  },
  {
    // 向导 apply 的脚本化等价：来源 × 平台批量同步。
    // 与 migrate 的差别只在「多值」：--source / --platform 都可以给多个。
    id: 'skill.hub.sync',
    cli: ['skill', 'hub', 'sync'],
    http: ['POST', '/api/skills/sync'],
    summary: '按「来源 × 平台」批量同步（向导的脚本化等价；--dry-run 预演）',
    flags: {
      source: { type: 'array', hint: '订阅源路径（可多个；缺省当前主源）' },
      platform: { type: 'array', hint: '平台 id（可多个；缺省已启用平台）' },
      to: TO,
      mode: { type: 'string', enum: ['symlink', 'copy'] },
      project: { type: 'string' },
      'dry-run': { type: 'boolean' },
    },
    run: async (ctx) => {
      const settings = await import('../settings/service.js');
      const s = await settings.getSettings();
      const sources = ctx.source?.length ? ctx.source : [s.skillHubPath].filter(Boolean);
      if (!sources.length) throw badInput('未设置 Skill Hub 订阅源（nx-rh skill hub subscribe <path>）');
      const platforms = ctx.platform?.length ? ctx.platform : s.platforms;
      if (!platforms.length) throw badInput('没有可用平台（先在「平台范围」里启用，或给 --platform）');
      return applySync({
        sources,
        platforms,
        scope: ctx.to === 'global' ? 'user' : ctx.to,
        project: projectOf(ctx),
        mode: ctx.mode,
        dryRun: ctx['dry-run'] === true,
      });
    },
    render: (d) => {
      const c = d.counts || {};
      const lines = [
        d.dryRun ? `（预演，不落盘）将变更 ${d.wouldApply} 处` : `已同步 ${d.applied} 处`,
        `来源: ${d.sources.join(' , ')}`,
        `平台: ${d.platforms.join(' , ')}  作用域: ${d.scope}  形态: ${d.mode}`,
        `成功 ${c.ok || 0} · 跳过 ${c.skipped || 0} · 阻塞 ${c.blocked || 0} · 失败 ${c.failed || 0}`,
      ];
      // 逐条清单：skill × 平台（目标路径 / 失败原因），与向导、Web 面板同一份 items
      for (const it of d.items || []) {
        const where = it.status === 'failed' || it.status === 'blocked' ? it.reason : it.target;
        lines.push(`  ${it.status === 'ok' ? '✓' : it.status === 'failed' ? '✖' : '·'} ${it.skill} → ${it.platform}  ${where || ''}`);
      }
      return lines.join('\n');
    },
  },
];
