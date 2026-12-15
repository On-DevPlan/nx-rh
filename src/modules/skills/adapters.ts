// 平台适配器表：各 AI 编码工具读取 skill 的目录约定。
//
// 表里有两条信息，分别决定「订阅源怎么解析」与「迁移落到哪」：
//   dir       —— 项目级目录（相对项目根），如 .claude/skills
//   globalDir —— 用户级目录（相对 home），如 .claude/skills
//
// 这张表是唯一真相源——Web 下拉、CLI 的 --platform 校验、目标目录解析全部由它派生。
import { homedir } from 'node:os';
import { join } from 'node:path';

export const ADAPTERS = [
  // 常用平台排在最前（默认只启用 claude-code，其余按需在「平台范围」里开）
  { id: 'claude-code', name: 'Claude Code', dir: '.claude/skills', globalDir: '.claude/skills' },
  // WorkBuddy 国内版（workbuddy.cn）：两级目录同名 .workbuddy/skills。
  { id: 'workbuddy', name: 'WorkBuddy', dir: '.workbuddy/skills', globalDir: '.workbuddy/skills' },
  // WorkBuddy AI 国际版（workbuddy.ai）：与上一行国内版是同族不同产品，目录也不同名。
  // 两级都同名 .workbuddy-ai/skills——用户级本机实测（~/.workbuddy-ai/skills，应用启动即建，
  // 技能扫描的 watch 目录就是它）；项目级 .workbuddy-ai/skills 与 .workbuddy/skills 并列写在
  // 应用的项目目录约定表里，所以不是占位格，两级都能真生效（不同于 qianwen / doubao-work）。
  // skill 规范与其它平台同款：一个 skill 一个含 SKILL.md 的子目录，frontmatter 必填
  // name + description（agent 创建的还要 agent_created: true），可选 scripts/ references/ assets/。
  // 显示名连写 WorkBuddyAI（不带空格）：Web 勋章取 name 首词，带空格会和国内版坍缩成同一个 workbuddy。
  { id: 'workbuddy-ai', name: 'WorkBuddyAI（国际版）', dir: '.workbuddy-ai/skills', globalDir: '.workbuddy-ai/skills' },
  // 豆包：用户级落点是「非隐藏 + 首字母大写」的 ~/Doubao/skills（与 ~/Doubao/chats 同级），
  // 不同于其它平台的 ~/.<id>/skills 隐藏目录约定；项目级仍走隐藏目录 .doubao/skills。
  { id: 'doubao', name: 'Doubao（豆包）', dir: '.doubao/skills', globalDir: 'Doubao/skills' },
  // 豆包办公（DoubaoWork，桌面端，与上面的「豆包」是同族不同产品）：用户级落点是「非隐藏 +
  // 产品名」的 ~/DoubaoWork/skills（与 ~/Doubao/skills 同款，应用启动时自动创建，本机实测存在）。
  // 内置技能在 AppData/.../workspace/.skills（应用自带，别往那放用户内容）；workspace/.user_skills
  // 也会被扫，但面向用户的标准安装位置是 ~/DoubaoWork/skills。项目级无文档也无实体佐证（D:\code 下
  // 找不到 .doubaowork），dir 按 .<id>/skills 惯例占位——迁到项目级若读不到，要生效请走用户级（--to global）。
  { id: 'doubao-work', name: 'DoubaoWork（豆包办公）', dir: '.doubaowork/skills', globalDir: 'DoubaoWork/skills' },
  // 千问办公（QwenWork）：官方文档只写明用户级 ~/.qwenworkcn/skills（每个 skill 一个含
  // SKILL.md 的子目录），**没有项目级约定**——这里的 dir 是按 .<id>/skills 惯例给的占位，
  // 迁到项目级千问读不到，要真正生效请走用户级（--to global）。
  { id: 'qianwen', name: 'Qianwen（千问办公）', dir: '.qwenworkcn/skills', globalDir: '.qwenworkcn/skills' },
  // Trae 国际版：两级目录同名 .trae/skills。项目级 .trae/skills 在 project-graph 仓库里有
  // 三份带 SKILL.md 的实体（非 CN 版 Trae 的落点）；用户级 ~/.trae/skills 本机未装（~/.trae 不存在），
  // 按同族约定登记，真机出现即生效。显示名 Trae（国际版）。
  { id: 'trae', name: 'Trae（国际版）', dir: '.trae/skills', globalDir: '.trae/skills' },
  // Trae 国内版：两级都落在 .trae-cn/ —— 项目级 .trae-cn/skills、用户级 ~/.trae-cn/skills
  // （用户级本机实测，目录下就是各 skill 的 SKILL.md / references 实体）。与上面的国际版是
  // 两套根目录，不能混用。显示名必须连写 TraeCN（不带空格）：Web 勋章取 name 首词（按空格/连字符切），
  // 带空格的 "Trae CN（国内版）" 会和国际版一起坍缩成同一个 "trae" 勋章。
  { id: 'trae-cn', name: 'TraeCN（国内版）', dir: '.trae-cn/skills', globalDir: '.trae-cn/skills' },
  // Qoder 国际版（qoder.com）：两级目录同名 .qoder/skills，官方文档两级都写明（项目级优先级
  // 最高）；用户级本机实测（~/.qoder/skills，24 个带 SKILL.md 的实体）。中国版独立适配器见下一行。
  { id: 'qoder', name: 'Qoder', dir: '.qoder/skills', globalDir: '.qoder/skills' },
  // Qoder 中国版（qoder.com.cn）：整套用户配置独立在 ~/.qoder-cn/（settings/auth 里指向
  // qoder.com.cn，本机实测），用户级 ~/.qoder-cn/skills 本机实测（内含 symlink 实体）；项目级
  // 无文档也无实体佐证，dir 按 .<id>/skills 惯例占位——迁到项目级若读不到，要生效请走 --to global。
  // 显示名必须连写 QoderCN（不带空格）：Web 的平台勋章取 name 首词（按空格/连字符切），带空格的
  // "Qoder CN" 会和国际版一起坍缩成 "qoder"，平台范围里出现两个一模一样的勋章。
  { id: 'qoder-cn', name: 'QoderCN（中国版）', dir: '.qoder-cn/skills', globalDir: '.qoder-cn/skills' },
  // 其余平台保留，可按需在“平台范围”里启用
  { id: 'agents', name: 'Universal (.agents)', dir: '.agents/skills', globalDir: '.agents/skills', universal: true },
  { id: 'codebuddy', name: 'CodeBuddy', dir: '.codebuddy/skills', globalDir: '.codebuddy/skills' },
  { id: 'cursor', name: 'Cursor', dir: '.cursor/skills', globalDir: '.cursor/skills' },
  { id: 'codex', name: 'Codex', dir: '.codex/skills', globalDir: '.codex/skills' },
  { id: 'gemini-cli', name: 'Gemini CLI', dir: '.gemini/skills', globalDir: '.gemini/skills' },
  { id: 'copilot', name: 'GitHub Copilot', dir: '.copilot/skills', globalDir: '.copilot/skills' },
  { id: 'windsurf', name: 'Windsurf', dir: '.windsurf/skills', globalDir: '.codeium/windsurf/skills' },
  { id: 'iflow-cli', name: 'iFlow CLI', dir: '.iflow/skills', globalDir: '.iflow/skills' },
];

// 迁移的两个作用域。user = 全局（~/），project = 当前项目根。
// CLI 的 --to 同时接受 global（= user，用户口头语）与 project。
export const SCOPES = [
  { id: 'user', name: '用户级' },
  { id: 'project', name: '项目级' },
];

// 平台别名：命令行里大家写的是 `.claude` / `.workbuddy` / `.cursor` 这种自然名，
// 不该逼人记 `claude-code` 这种 id。别名在这里归一，**唯一真相源仍是 ADAPTERS**。
const PLATFORM_ALIASES: Record<string, string> = {
  claude: 'claude-code',
  'claude-code': 'claude-code',
  cc: 'claude-code',
  workbuddy: 'workbuddy',
  wb: 'workbuddy', // 裸名归国内版（先有产品），国际版要显式写 workbuddy-ai
  'workbuddy-ai': 'workbuddy-ai',
  workbuddyai: 'workbuddy-ai', // 产品名连写
  wbai: 'workbuddy-ai', // WorkBuddy AI 缩写
  'wb-ai': 'workbuddy-ai',
  doubao: 'doubao',
  'doubao-work': 'doubao-work',
  doubaowork: 'doubao-work', // 产品名连写
  dbw: 'doubao-work', // DoubaoWork 缩写；裸 doubao 仍归「豆包」（先有产品），不抢
  qianwen: 'qianwen',
  qwenwork: 'qianwen', // 产品英文名 QwenWork
  qwen: 'qianwen',
  qw: 'qianwen',
  trae: 'trae', // 裸名归国际版（与 qoder 同口径）；国内版要显式写 trae-cn
  'trae-cn': 'trae-cn',
  traecn: 'trae-cn', // 产品名连写
  qoder: 'qoder', // 本机两版都装，裸 qoder 维持归国际版（与 trae 同口径）
  'qoder-cn': 'qoder-cn',
  qodercn: 'qoder-cn', // 无连字符变体
  codebuddy: 'codebuddy',
  cb: 'codebuddy',
  cursor: 'cursor',
  codex: 'codex',
  gemini: 'gemini-cli',
  'gemini-cli': 'gemini-cli',
  copilot: 'copilot',
  windsurf: 'windsurf',
  iflow: 'iflow-cli',
  'iflow-cli': 'iflow-cli',
  agents: 'agents',
  universal: 'agents',
};

// 归一化平台标识：接受 id、别名、'all'。认不出返回 ''（调用方据此报「未知平台」，
// 并把可选项列出来——比抛一个裸错好定位）。
export function normalizePlatformId(input: any) {
  if (!input) return '';
  const k = String(input).trim().toLowerCase();
  if (k === 'all') return 'all';
  if (PLATFORM_ALIASES[k]) return PLATFORM_ALIASES[k];
  return ADAPTERS.some((a) => a.id === k) ? k : '';
}

export function listAdapters() {
  return ADAPTERS.map((a) => ({ ...a }));
}

export function adapterById(input: any) {
  const id = normalizePlatformId(input);
  if (!id || id === 'all') return null;
  return ADAPTERS.find((a) => a.id === id) || null;
}

export function platformNames() {
  return ADAPTERS.map((a) => a.id);
}

// 解析一次迁移的落点目录（绝对路径）。
// scope=user → ~/<globalDir>；scope=project → <projectRoot>/<dir>。
export function targetDirFor(adapterId: any, scope: any, projectRoot: any) {
  const a = adapterById(adapterId);
  if (!a) return null;
  return scope === 'user' ? join(homedir(), a.globalDir) : join(projectRoot, a.dir);
}
