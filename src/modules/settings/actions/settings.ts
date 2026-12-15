// setting.get / setting.set —— 通用设置项的读写。
//
// 订阅源（skill hub）/ 项目目录 / 平台范围这些与 skill 域强相关的命令，
// 统一收归 skills 模块，设置模块只保留通用键值。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput, type ActionRunMeta } from '../../../runtime/action-base.js';
import { badInput } from '../../../core/errors/index.js';
import { getSettings, updateSettings } from '../service.js';

const SET_USAGE = 'nx-rh setting set <key> <value> 或 nx-rh setting set k1=v1 [k2=v2 ...]';

function renderSettings(d: Record<string, unknown>): string {
  return Object.entries(d)
    .map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(',') : String(v)}`)
    .join('\n');
}

// ─── setting.get ───────────────────────────────────────────────────────

const getInput = z.object({
  key: z.string().optional().describe('单个键名（省略则返回全部设置）'),
});

export class SettingGetAction extends ActionBase<typeof getInput> {
  @action({
    id: 'setting.get',
    cli: ['setting', 'get'],
    http: null, // 设置由 /api/bootstrap 一并下发，无需单独路由
    summary: '读取设置（可跟单个键名）',
    args: ['key'],
    input: getInput,
    render: (d, ctx) => (ctx?.key ? String(d) : renderSettings(d as Record<string, unknown>)),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<unknown> {
    const s = await getSettings();
    return ctx.key ? s[ctx.key] : s;
  }
}

// ─── setting.set ───────────────────────────────────────────────────────

// HTTP body 本身就是 patch，键名是开放的 → looseObject 保留未知键。
const setInput = z.looseObject({
  pairs: z.array(z.string()).optional().describe('CLI 形态：key=value 序列（HTTP 直接用 body 对象）'),
});

type SetInput = z.output<typeof setInput>;

function patchFrom(ctx: SetInput, meta: ActionRunMeta = {}): Record<string, unknown> {
  if (meta.transport === 'http') {
    const { pairs: _pairs, ...rest } = ctx;
    return rest as Record<string, unknown>;
  }

  const pairs = ctx.pairs || [];
  if (!pairs.length) throw badInput(`用法: ${SET_USAGE} —— 缺少参数`);

  // 以「第一个 token 是否含 =」区分两种语法，而不是靠 token 个数——
  // 否则 `setting set note a=b` 与 `setting set platforms a b` 都会被误判。
  if (!pairs[0]!.includes('=')) {
    if (pairs.length < 2) throw badInput(`用法: ${SET_USAGE} —— 缺少参数 <value>`);
    return { [pairs[0]!]: pairs.slice(1).join(' ') };
  }

  const patch: Record<string, string> = {};
  for (const p of pairs) {
    const eq = p.indexOf('=');
    if (eq <= 0) throw badInput(`用法: ${SET_USAGE} —— 参数格式应为 key=value，收到: ${p}`);
    patch[p.slice(0, eq)] = p.slice(eq + 1);
  }
  return patch;
}

export class SettingSetAction extends ActionBase<typeof setInput> {
  @action({
    id: 'setting.set',
    cli: ['setting', 'set'],
    http: ['POST', '/api/settings'],
    summary: '写入设置，支持一次多个（key=value）',
    args: ['pairs'],
    restArg: 'pairs',
    input: setInput,
    render: renderSettings,
  })
  override async run(ctx: ActionInput<this['_input']>, meta?: ActionRunMeta): Promise<unknown> {
    return updateSettings(patchFrom(ctx, meta));
  }
}
