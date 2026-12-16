// AUTO-GENERATED —— 由 scripts/gen-api-client.mjs（src/runtime/codegen.ts）生成，勿手改。
//
// 类型来自 zod schema（import type，zod 运行时不进浏览器包）；运行时校验在服务端
// （runtime/zod-bridge.ts，CLI 与 HTTP 共用同一份 schema）。传输层是手写的那一半：
// 调 createApiClient 时传入 api/client.ts 的 api() 即可。
// 重新生成：pnpm gen:api。新鲜度由 tests/unit/api-client.test.mjs 对账。

import type { z } from 'zod';
import type {
  BundledGetAction,
  BundledGroupsAction,
  BundledInstallAction,
  BundledListAction,
} from '../../../modules/bundled/actions/_manifest.generated.js';
import type {
  EnvGetAction,
  EnvListAction,
  EnvPathAddAction,
  EnvPathListAction,
  EnvPathRemoveAction,
  EnvRemoveAction,
  EnvSetAction,
  EnvSnapshotListAction,
  EnvSnapshotRestoreAction,
  EnvSnapshotSaveAction,
  EnvStatusAction,
} from '../../../modules/env/actions/_manifest.generated.js';
import type {
  McpCallAction,
  McpConfigAction,
  McpConfigSetAction,
  McpDisconnectAction,
  McpFlowAction,
  McpFlowGetAction,
  McpInspectAction,
  McpPromptAction,
  McpReadAction,
  McpServerAddAction,
  McpServerRemoveAction,
  McpServersAction,
} from '../../../modules/mcp/actions/_manifest.generated.js';
import type {
  ApiDocAction,
} from '../../../modules/platform/actions/_manifest.generated.js';
import type {
  SettingSetAction,
} from '../../../modules/settings/actions/_manifest.generated.js';
import type {
  RemoteAddAction,
  RemoteCheckAction,
  RemoteImportAction,
  RemoteInstallAction,
  RemoteListAction,
  RemoteRemoveAction,
  RemoteUpdateAction,
  SkillAdaptersAction,
  SkillAddAction,
  SkillCatAction,
  SkillDedupeAction,
  SkillDedupeAllAction,
  SkillHubAddAction,
  SkillHubCheckAction,
  SkillHubRefreshAction,
  SkillHubRemoveAction,
  SkillListAction,
  SkillMaterializeAction,
  SkillMergeAction,
  SkillMigrateAction,
  SkillProjectAddAction,
  SkillProjectRemoveAction,
  SkillProjectSkillsAction,
  SkillPurgeAction,
  SkillRemoveAction,
  SkillSearchAction,
  SkillShowAction,
  SkillSourcesAction,
  SkillSubmitAction,
  SkillUnmigrateAction,
  SkillUpdateAction,
} from '../../../modules/skills/actions/_manifest.generated.js';
import type {
  BootstrapAction,
  HealthAction,
  RecentsAction,
  RecentsRemoveAction,
  RecentsTouchAction,
} from '../../../modules/system/actions/_manifest.generated.js';

/** 传输层契约（手写的那一半）：返回 data（错误信封由 api() 拆好，失败即 throw）。 */
export interface Transport {
  request(method: string, path: string, body?: unknown): Promise<unknown>;
}

export interface ApiClient {
/** OpenAPI 文档（从 action 声明自动生成） */
  doc(): Promise<Awaited<ReturnType<InstanceType<typeof ApiDocAction>['run']>>>;
/** 聚合上下文：版本 / 存储路径 / 设置 / 适配器 / 最近项目 / 命令表 */
  bootstrap(): Promise<Awaited<ReturnType<InstanceType<typeof BootstrapAction>['run']>>>;
/** 健康检查（进程存活 + 存储可达 + 当前作用域） */
  health(): Promise<Awaited<ReturnType<InstanceType<typeof HealthAction>['run']>>>;
/** 最近项目目录清单（跨作用域，最近在前） */
  recents(): Promise<Awaited<ReturnType<InstanceType<typeof RecentsAction>['run']>>>;
/** 从最近项目移除（不动磁盘） */
  remove(input: z.input<InstanceType<typeof RecentsRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RecentsRemoveAction>['run']>>>;
/** 把一个目录登记为最近项目 */
  touch(input?: z.input<InstanceType<typeof RecentsTouchAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RecentsTouchAction>['run']>>>;
/** 在订阅源新建一个 skill（已存在同名则报冲突） */
  add(input: z.input<InstanceType<typeof SkillAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillAddAction>['run']>>>;
/** 跨源重复/冲突唯一化：--source 指定以哪份实文件为准，其余 --as link（转链接）| delete（删除） */
  dedupe(input: z.input<InstanceType<typeof SkillDedupeAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillDedupeAction>['run']>>>;
/** 批量唯一化：重复/冲突组都以主源实文件为准，其余 --as link（转链接）| delete（删除） */
  dedupeAll(input?: z.input<InstanceType<typeof SkillDedupeAllAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillDedupeAllAction>['run']>>>;
/** 彻底删除 skill：所有平台安装位置 + 订阅源里的实文件（<name...> 可批量；--dry-run 先看清单） */
  purge(input: z.input<InstanceType<typeof SkillPurgeAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillPurgeAction>['run']>>>;
/** 从订阅源删除 skill（目标侧还有引用时返回 blocked，--force 继续） */
  skillRemove(input: z.input<InstanceType<typeof SkillRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillRemoveAction>['run']>>>;
/** 改写订阅源 skill 的 SKILL.md 全文（须含 name/description frontmatter） */
  update(input: z.input<InstanceType<typeof SkillUpdateAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillUpdateAction>['run']>>>;
/** 平台适配器清单（每平台的项目级 / 用户级绝对安装位置） */
  adapters(input?: z.input<InstanceType<typeof SkillAdaptersAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillAdaptersAction>['run']>>>;
/** 订阅一个 skill 目录（本地路径）；外部 skill 用 skill hub remote import 导入远程订阅 */
  hubAdd(input: z.input<InstanceType<typeof SkillHubAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillHubAddAction>['run']>>>;
/** 订阅源健康检查：目录缺失 / 空源 / 嵌套订阅 / 重复根 / 跨源同名冲突 */
  check(): Promise<Awaited<ReturnType<InstanceType<typeof SkillHubCheckAction>['run']>>>;
/** 扫描订阅源并与上次快照对比，报告 +新增/-移除/~变更（[source]=路径，缺省全部；首次只建基准） */
  refresh(input?: z.input<InstanceType<typeof SkillHubRefreshAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillHubRefreshAction>['run']>>>;
/** 取消订阅（不动磁盘） */
  hubRemove(input: z.input<InstanceType<typeof SkillHubRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillHubRemoveAction>['run']>>>;
/** 订阅源清单（* 为当前主源） */
  sources(): Promise<Awaited<ReturnType<InstanceType<typeof SkillSourcesAction>['run']>>>;
/** diff3-lite 三方合并原语（CLI 传文件路径，HTTP 传文本） */
  merge(input: z.input<InstanceType<typeof SkillMergeAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillMergeAction>['run']>>>;
/** 添加项目目录候选 */
  projectAdd(input: z.input<InstanceType<typeof SkillProjectAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillProjectAddAction>['run']>>>;
/** 从候选移除项目目录（不动磁盘） */
  projectRemove(input: z.input<InstanceType<typeof SkillProjectRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillProjectRemoveAction>['run']>>>;
/** 当前项目目录里的 skill（扫全部适配器项目级目录，标注是否已在订阅源） */
  skills(input?: z.input<InstanceType<typeof SkillProjectSkillsAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillProjectSkillsAction>['run']>>>;
/** 输出 skill 全文（SKILL.md 或 --ref <相对路径>），订阅源与不在订阅源的平台副本都能读 */
  cat(input: z.input<InstanceType<typeof SkillCatAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillCatAction>['run']>>>;
/** 列出订阅源 skill（名称 / 来源目录 / 描述 + 各目标迁移状态） */
  list(input?: z.input<InstanceType<typeof SkillListAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillListAction>['run']>>>;
/** 搜 skills.sh 注册表（[--owner <o>] 限定组织/用户；结果含来源与安装量，可直接 subscribe） */
  search(input?: z.input<InstanceType<typeof SkillSearchAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillSearchAction>['run']>>>;
/** 查看单个 skill：完整描述 + 来源目录 + 各平台安装状态与当前形态 */
  show(input: z.input<InstanceType<typeof SkillShowAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillShowAction>['run']>>>;
/** 在远程订阅里添加一个手写定义（--description / --content） */
  remoteAdd(input: z.input<InstanceType<typeof RemoteAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteAddAction>['run']>>>;
/** 检查上游有没有新版本（目录级指纹比对；<name...> 只查指定；只读，不改磁盘） */
  remoteCheck(input?: z.input<InstanceType<typeof RemoteCheckAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteCheckAction>['run']>>>;
/** 从远程规格导入到远程订阅（owner/repo、git URL、归档 URL；--name 只导一个；--dry-run 只列清单） */
  import(input: z.input<InstanceType<typeof RemoteImportAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteImportAction>['run']>>>;
/** 从远程规格导入并装到平台目录（默认用户级；--name 只导一个；--platform 指定平台；--dry-run 只列清单） */
  install(input: z.input<InstanceType<typeof RemoteInstallAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteInstallAction>['run']>>>;
/** 远程订阅内容：skill 及其来源 / 版本指纹 / 安装状态 / 导入与更新时间 */
  remoteList(input?: z.input<InstanceType<typeof RemoteListAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteListAction>['run']>>>;
/** 从远程订阅里移除 skill（<name...> 批量；平台侧副本另行 purge） */
  remoteRemove(input: z.input<InstanceType<typeof RemoteRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteRemoveAction>['run']>>>;
/** 按来源重拉更新远程订阅（指纹变了才换；<name...> 只更新指定；--prune 连上游已删的一起清） */
  remoteUpdate(input?: z.input<InstanceType<typeof RemoteUpdateAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RemoteUpdateAction>['run']>>>;
/** 把目标侧的链接转换为实体副本 */
  materialize(input: z.input<InstanceType<typeof SkillMaterializeAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillMaterializeAction>['run']>>>;
/** 订阅源 → 平台目录（<name...> | --all | --include；--exclude/--match 精筛；--dry-run 预演） */
  migrate(input?: z.input<InstanceType<typeof SkillMigrateAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillMigrateAction>['run']>>>;
/** 平台副本 → 订阅源（<name...> | --all 取「不在订阅源」那批；提交后删除目标实文件） */
  submit(input?: z.input<InstanceType<typeof SkillSubmitAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillSubmitAction>['run']>>>;
/** 撤销迁移（<name...> | --all | --include；--exclude/--match 精筛；--dry-run 预演） */
  unmigrate(input?: z.input<InstanceType<typeof SkillUnmigrateAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillUnmigrateAction>['run']>>>;
/** 写入设置，支持一次多个（key=value） */
  set(input?: z.input<InstanceType<typeof SettingSetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SettingSetAction>['run']>>>;
/** 查看单个变量（两个 scope 的值 + 遮蔽判断） */
  get(input: z.input<InstanceType<typeof EnvGetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvGetAction>['run']>>>;
/** 列出变量（不带 --scope 时合并两scope并标注遮蔽） */
  envList(input?: z.input<InstanceType<typeof EnvListAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvListAction>['run']>>>;
/** 把一个目录加进 PATH（默认追加在末尾，--first 前置） */
  pathAdd(input: z.input<InstanceType<typeof EnvPathAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvPathAddAction>['run']>>>;
/** 按条目列出 PATH（不手拼字符串） */
  pathList(input?: z.input<InstanceType<typeof EnvPathListAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvPathListAction>['run']>>>;
/** 从 PATH 移除一个目录（不存在时幂等跳过；不会让 PATH 变空） */
  pathRemove(input: z.input<InstanceType<typeof EnvPathRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvPathRemoveAction>['run']>>>;
/** 删除变量（不存在时幂等跳过，不算错误） */
  envRemove(input: z.input<InstanceType<typeof EnvRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvRemoveAction>['run']>>>;
/** 写入变量（upsert；已存在的变量保留其原始大小写与类型） */
  envSet(input: z.input<InstanceType<typeof EnvSetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvSetAction>['run']>>>;
/** 列出快照（每次写操作前自动生成） */
  snapshotList(): Promise<Awaited<ReturnType<InstanceType<typeof EnvSnapshotListAction>['run']>>>;
/** 恢复快照（恢复前会自动再存一份，所以恢复本身可被恢复） */
  restore(input: z.input<InstanceType<typeof EnvSnapshotRestoreAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvSnapshotRestoreAction>['run']>>>;
/** 手动存一份快照（比如准备在别处改注册表之前） */
  save(input?: z.input<InstanceType<typeof EnvSnapshotSaveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof EnvSnapshotSaveAction>['run']>>>;
/** 能力探测：平台 / 驱动 / 是否提权 / 系统级可否写 */
  status(): Promise<Awaited<ReturnType<InstanceType<typeof EnvStatusAction>['run']>>>;
/** 输出内置 skill 全文（prefix + sentinel + 正文 + install 状态），并顺手装到本机 */
  bundledGet(input?: z.input<InstanceType<typeof BundledGetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof BundledGetAction>['run']>>>;
/** 列出可装的 group（groups.json 的组名 → 它包含哪些 skill） */
  groups(): Promise<Awaited<ReturnType<InstanceType<typeof BundledGroupsAction>['run']>>>;
/** 安装内置 skill 到 skills 目录（默认 nx-rh → ~/.claude/skills；--group <key> 一键装一组；--all 装全部并直接覆盖） */
  bundledInstall(input?: z.input<InstanceType<typeof BundledInstallAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof BundledInstallAction>['run']>>>;
/** 列出包内自带 skill（含文件数与描述）+ 默认装哪个 + 有哪些 group */
  bundledList(): Promise<Awaited<ReturnType<InstanceType<typeof BundledListAction>['run']>>>;
/** 读取 MCP 服务器配置（mcpServers 形状） */
  config(): Promise<Awaited<ReturnType<InstanceType<typeof McpConfigAction>['run']>>>;
/** 整体写入 MCP 服务器配置（--file <json 文件>，或直接传 mcpServers 对象） */
  configSet(input?: z.input<InstanceType<typeof McpConfigSetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpConfigSetAction>['run']>>>;
/** 新增 / 覆盖一个 MCP 服务器（--config '{"command":"npx",...}'） */
  serverAdd(input: z.input<InstanceType<typeof McpServerAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpServerAddAction>['run']>>>;
/** 移除一个 MCP 服务器配置 */
  serverRemove(input: z.input<InstanceType<typeof McpServerRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpServerRemoveAction>['run']>>>;
/** 触发一个 MCP 工具（--args '{"k":"v"}'），返回原始结果 */
  call(input: z.input<InstanceType<typeof McpCallAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpCallAction>['run']>>>;
/** 断开 MCP 连接（省略服务器名则全部断开） */
  disconnect(input?: z.input<InstanceType<typeof McpDisconnectAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpDisconnectAction>['run']>>>;
/** MCP 请求流：每次探查 / 调用的方法、参数、耗时、结果摘要（harness 视角） */
  flow(input?: z.input<InstanceType<typeof McpFlowAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpFlowAction>['run']>>>;
/** 取一条请求流的完整往返：参数 + 返回（或错误） */
  flowGet(input: z.input<InstanceType<typeof McpFlowGetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpFlowGetAction>['run']>>>;
/** 探查 MCP 服务器契约：serverInfo / capabilities / tools / prompts / resources（MCP 版 Swagger） */
  inspect(input?: z.input<InstanceType<typeof McpInspectAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpInspectAction>['run']>>>;
/** 渲染一个 MCP 提示词（--args '{"k":"v"}'），返回 messages */
  prompt(input: z.input<InstanceType<typeof McpPromptAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpPromptAction>['run']>>>;
/** 读取一个 MCP 资源（uri），返回 contents */
  read(input: z.input<InstanceType<typeof McpReadAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof McpReadAction>['run']>>>;
/** 已配置的 MCP 服务器 + 连接状态 + 传输目标 */
  servers(): Promise<Awaited<ReturnType<InstanceType<typeof McpServersAction>['run']>>>;
}

export function createApiClient(transport: Transport): ApiClient {
  return {
    // action: api.doc
    async doc() {
      const path = `/api/api-docs`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof ApiDocAction>['run']>>;
    },
    // action: system.bootstrap
    async bootstrap() {
      const path = `/api/bootstrap`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof BootstrapAction>['run']>>;
    },
    // action: system.health
    async health() {
      const path = `/api/health`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof HealthAction>['run']>>;
    },
    // action: system.recents
    async recents() {
      const path = `/api/recents`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof RecentsAction>['run']>>;
    },
    // action: system.recents.remove
    async remove(input: z.input<InstanceType<typeof RecentsRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RecentsRemoveAction>['_input']>);
      const path = `/api/recents`;
      const body = { "path": inp["path"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof RecentsRemoveAction>['run']>>;
    },
    // action: system.recents.touch
    async touch(input?: z.input<InstanceType<typeof RecentsTouchAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RecentsTouchAction>['_input']>);
      const path = `/api/recents`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RecentsTouchAction>['run']>>;
    },
    // action: skill.add
    async add(input: z.input<InstanceType<typeof SkillAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillAddAction>['_input']>);
      const path = `/api/skills`;
      const body = { "name": inp["name"], "description": inp["description"], "content": inp["content"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillAddAction>['run']>>;
    },
    // action: skill.hub.dedupe
    async dedupe(input: z.input<InstanceType<typeof SkillDedupeAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillDedupeAction>['_input']>);
      const path = `/api/skills/dedupe`;
      const body = { "name": inp["name"], "source": inp["source"], "as": inp["as"], "force": inp["force"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillDedupeAction>['run']>>;
    },
    // action: skill.hub.dedupe-all
    async dedupeAll(input?: z.input<InstanceType<typeof SkillDedupeAllAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillDedupeAllAction>['_input']>);
      const path = `/api/skills/dedupe-all`;
      const body = { "names": inp["names"], "as": inp["as"], "force": inp["force"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillDedupeAllAction>['run']>>;
    },
    // action: skill.purge
    async purge(input: z.input<InstanceType<typeof SkillPurgeAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillPurgeAction>['_input']>);
      const path = `/api/skills/purge`;
      const body = { "name": inp["name"], "force": inp["force"], "project": inp["project"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillPurgeAction>['run']>>;
    },
    // action: skill.remove
    async skillRemove(input: z.input<InstanceType<typeof SkillRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillRemoveAction>['_input']>);
      const path = `/api/skills/${encodeURIComponent(String(inp["name"]))}`;
      const body = { "force": inp["force"], "project": inp["project"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillRemoveAction>['run']>>;
    },
    // action: skill.update
    async update(input: z.input<InstanceType<typeof SkillUpdateAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillUpdateAction>['_input']>);
      const path = `/api/skills/${encodeURIComponent(String(inp["name"]))}`;
      const body = { "content": inp["content"] };
      return (await transport.request("PATCH", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillUpdateAction>['run']>>;
    },
    // action: skill.adapters
    async adapters(input?: z.input<InstanceType<typeof SkillAdaptersAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillAdaptersAction>['_input']>);
      let path = `/api/skills/adapters`;
      const q = new URLSearchParams();
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillAdaptersAction>['run']>>;
    },
    // action: skill.hub.add
    async hubAdd(input: z.input<InstanceType<typeof SkillHubAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillHubAddAction>['_input']>);
      const path = `/api/skills/sources`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillHubAddAction>['run']>>;
    },
    // action: skill.hub.check
    async check() {
      const path = `/api/skills/hub-check`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillHubCheckAction>['run']>>;
    },
    // action: skill.hub.refresh
    async refresh(input?: z.input<InstanceType<typeof SkillHubRefreshAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillHubRefreshAction>['_input']>);
      const path = `/api/skills/refresh`;
      const body = { "source": inp["source"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillHubRefreshAction>['run']>>;
    },
    // action: skill.hub.remove
    async hubRemove(input: z.input<InstanceType<typeof SkillHubRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillHubRemoveAction>['_input']>);
      const path = `/api/skills/sources`;
      const body = { "path": inp["path"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillHubRemoveAction>['run']>>;
    },
    // action: skill.sources
    async sources() {
      const path = `/api/skills/sources`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillSourcesAction>['run']>>;
    },
    // action: skill.merge
    async merge(input: z.input<InstanceType<typeof SkillMergeAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillMergeAction>['_input']>);
      const path = `/api/util/merge`;
      const body = { "base": inp["base"], "a": inp["a"], "b": inp["b"], "labelA": inp["labelA"], "labelB": inp["labelB"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillMergeAction>['run']>>;
    },
    // action: skill.project.add
    async projectAdd(input: z.input<InstanceType<typeof SkillProjectAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillProjectAddAction>['_input']>);
      const path = `/api/skills/project`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillProjectAddAction>['run']>>;
    },
    // action: skill.project.remove
    async projectRemove(input: z.input<InstanceType<typeof SkillProjectRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillProjectRemoveAction>['_input']>);
      const path = `/api/skills/project`;
      const body = { "path": inp["path"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillProjectRemoveAction>['run']>>;
    },
    // action: skill.project.skills
    async skills(input?: z.input<InstanceType<typeof SkillProjectSkillsAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillProjectSkillsAction>['_input']>);
      let path = `/api/skills/project-skills`;
      const q = new URLSearchParams();
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillProjectSkillsAction>['run']>>;
    },
    // action: skill.cat
    async cat(input: z.input<InstanceType<typeof SkillCatAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillCatAction>['_input']>);
      let path = `/api/skills/content`;
      const q = new URLSearchParams();
      if (inp["name"] !== undefined) q.set("name", String(inp["name"]));
      if (inp["ref"] !== undefined) q.set("ref", String(inp["ref"]));
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillCatAction>['run']>>;
    },
    // action: skill.list
    async list(input?: z.input<InstanceType<typeof SkillListAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillListAction>['_input']>);
      let path = `/api/skills`;
      const q = new URLSearchParams();
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      if (inp["source"] !== undefined) q.set("source", String(inp["source"]));
      if (inp["platform"] !== undefined) q.set("platform", String(inp["platform"]));
      if (inp["long"] !== undefined) q.set("long", String(inp["long"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillListAction>['run']>>;
    },
    // action: skill.hub.search
    async search(input?: z.input<InstanceType<typeof SkillSearchAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillSearchAction>['_input']>);
      let path = `/api/skills/search`;
      const q = new URLSearchParams();
      if (inp["query"] !== undefined) q.set("query", String(inp["query"]));
      if (inp["owner"] !== undefined) q.set("owner", String(inp["owner"]));
      if (inp["limit"] !== undefined) q.set("limit", String(inp["limit"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillSearchAction>['run']>>;
    },
    // action: skill.show
    async show(input: z.input<InstanceType<typeof SkillShowAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillShowAction>['_input']>);
      let path = `/api/skills/detail`;
      const q = new URLSearchParams();
      if (inp["name"] !== undefined) q.set("name", String(inp["name"]));
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SkillShowAction>['run']>>;
    },
    // action: skill.hub.remote.add
    async remoteAdd(input: z.input<InstanceType<typeof RemoteAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteAddAction>['_input']>);
      const path = `/api/skills/remote`;
      const body = { "name": inp["name"], "description": inp["description"], "content": inp["content"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RemoteAddAction>['run']>>;
    },
    // action: skill.hub.remote.check
    async remoteCheck(input?: z.input<InstanceType<typeof RemoteCheckAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteCheckAction>['_input']>);
      let path = `/api/skills/remote/check`;
      const q = new URLSearchParams();
      if (inp["name"] !== undefined) q.set("name", String(inp["name"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof RemoteCheckAction>['run']>>;
    },
    // action: skill.hub.remote.import
    async import(input: z.input<InstanceType<typeof RemoteImportAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteImportAction>['_input']>);
      const path = `/api/skills/remote/import`;
      const body = { "spec": inp["spec"], "name": inp["name"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RemoteImportAction>['run']>>;
    },
    // action: skill.hub.remote.install
    async install(input: z.input<InstanceType<typeof RemoteInstallAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteInstallAction>['_input']>);
      const path = `/api/skills/remote/install`;
      const body = { "spec": inp["spec"], "name": inp["name"], "to": inp["to"], "platform": inp["platform"], "project": inp["project"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RemoteInstallAction>['run']>>;
    },
    // action: skill.hub.remote.list
    async remoteList(input?: z.input<InstanceType<typeof RemoteListAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteListAction>['_input']>);
      let path = `/api/skills/remote`;
      const q = new URLSearchParams();
      if (inp["project"] !== undefined) q.set("project", String(inp["project"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof RemoteListAction>['run']>>;
    },
    // action: skill.hub.remote.remove
    async remoteRemove(input: z.input<InstanceType<typeof RemoteRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteRemoveAction>['_input']>);
      const path = `/api/skills/remote/remove`;
      const body = { "name": inp["name"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RemoteRemoveAction>['run']>>;
    },
    // action: skill.hub.remote.update
    async remoteUpdate(input?: z.input<InstanceType<typeof RemoteUpdateAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RemoteUpdateAction>['_input']>);
      const path = `/api/skills/remote/update`;
      const body = { "name": inp["name"], "prune": inp["prune"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RemoteUpdateAction>['run']>>;
    },
    // action: skill.materialize
    async materialize(input: z.input<InstanceType<typeof SkillMaterializeAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillMaterializeAction>['_input']>);
      const path = `/api/skills/materialize`;
      const body = { "name": inp["name"], "to": inp["to"], "platform": inp["platform"], "project": inp["project"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillMaterializeAction>['run']>>;
    },
    // action: skill.migrate
    async migrate(input?: z.input<InstanceType<typeof SkillMigrateAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillMigrateAction>['_input']>);
      const path = `/api/skills/migrate`;
      const body = { "name": inp["name"], "to": inp["to"], "platform": inp["platform"], "mode": inp["mode"], "project": inp["project"], "source": inp["source"], "all": inp["all"], "all-sources": inp["all-sources"], "include": inp["include"], "exclude": inp["exclude"], "match": inp["match"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillMigrateAction>['run']>>;
    },
    // action: skill.submit
    async submit(input?: z.input<InstanceType<typeof SkillSubmitAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillSubmitAction>['_input']>);
      const path = `/api/skills/submit`;
      const body = { "name": inp["name"], "to": inp["to"], "platform": inp["platform"], "project": inp["project"], "force": inp["force"], "keepTarget": inp["keepTarget"], "into": inp["into"], "all": inp["all"], "all-sources": inp["all-sources"], "include": inp["include"], "exclude": inp["exclude"], "match": inp["match"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillSubmitAction>['run']>>;
    },
    // action: skill.unmigrate
    async unmigrate(input?: z.input<InstanceType<typeof SkillUnmigrateAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillUnmigrateAction>['_input']>);
      const path = `/api/skills/unmigrate`;
      const body = { "name": inp["name"], "to": inp["to"], "platform": inp["platform"], "project": inp["project"], "force": inp["force"], "all": inp["all"], "all-sources": inp["all-sources"], "include": inp["include"], "exclude": inp["exclude"], "match": inp["match"], "dry-run": inp["dry-run"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillUnmigrateAction>['run']>>;
    },
    // action: setting.set
    async set(input?: z.input<InstanceType<typeof SettingSetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SettingSetAction>['_input']>);
      const path = `/api/settings`;
      const body = { "pairs": inp["pairs"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SettingSetAction>['run']>>;
    },
    // action: env.get
    async get(input: z.input<InstanceType<typeof EnvGetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvGetAction>['_input']>);
      const path = `/api/env/${encodeURIComponent(String(inp["name"]))}`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof EnvGetAction>['run']>>;
    },
    // action: env.list
    async envList(input?: z.input<InstanceType<typeof EnvListAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvListAction>['_input']>);
      let path = `/api/env`;
      const q = new URLSearchParams();
      if (inp["scope"] !== undefined) q.set("scope", String(inp["scope"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof EnvListAction>['run']>>;
    },
    // action: env.path.add
    async pathAdd(input: z.input<InstanceType<typeof EnvPathAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvPathAddAction>['_input']>);
      const path = `/api/env/path`;
      const body = { "dir": inp["dir"], "scope": inp["scope"], "first": inp["first"], "dry-run": inp["dry-run"], "no-notify": inp["no-notify"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvPathAddAction>['run']>>;
    },
    // action: env.path.list
    async pathList(input?: z.input<InstanceType<typeof EnvPathListAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvPathListAction>['_input']>);
      let path = `/api/env/path`;
      const q = new URLSearchParams();
      if (inp["scope"] !== undefined) q.set("scope", String(inp["scope"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof EnvPathListAction>['run']>>;
    },
    // action: env.path.remove
    async pathRemove(input: z.input<InstanceType<typeof EnvPathRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvPathRemoveAction>['_input']>);
      const path = `/api/env/path`;
      const body = { "dir": inp["dir"], "scope": inp["scope"], "dry-run": inp["dry-run"], "no-notify": inp["no-notify"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvPathRemoveAction>['run']>>;
    },
    // action: env.remove
    async envRemove(input: z.input<InstanceType<typeof EnvRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvRemoveAction>['_input']>);
      const path = `/api/env/${encodeURIComponent(String(inp["name"]))}`;
      const body = { "scope": inp["scope"], "dry-run": inp["dry-run"], "no-notify": inp["no-notify"] };
      return (await transport.request("DELETE", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvRemoveAction>['run']>>;
    },
    // action: env.set
    async envSet(input: z.input<InstanceType<typeof EnvSetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvSetAction>['_input']>);
      const path = `/api/env/${encodeURIComponent(String(inp["name"]))}`;
      const body = { "value": inp["value"], "scope": inp["scope"], "kind": inp["kind"], "dry-run": inp["dry-run"], "no-notify": inp["no-notify"] };
      return (await transport.request("PUT", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvSetAction>['run']>>;
    },
    // action: env.snapshot.list
    async snapshotList() {
      const path = `/api/env/snapshots`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof EnvSnapshotListAction>['run']>>;
    },
    // action: env.snapshot.restore
    async restore(input: z.input<InstanceType<typeof EnvSnapshotRestoreAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvSnapshotRestoreAction>['_input']>);
      const path = `/api/env/snapshots/${encodeURIComponent(String(inp["id"]))}/restore`;
      const body = { "dry-run": inp["dry-run"], "no-notify": inp["no-notify"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvSnapshotRestoreAction>['run']>>;
    },
    // action: env.snapshot.save
    async save(input?: z.input<InstanceType<typeof EnvSnapshotSaveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof EnvSnapshotSaveAction>['_input']>);
      const path = `/api/env/snapshots`;
      const body = { "label": inp["label"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof EnvSnapshotSaveAction>['run']>>;
    },
    // action: env.status
    async status() {
      const path = `/api/env/status`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof EnvStatusAction>['run']>>;
    },
    // action: bundled.get
    async bundledGet(input?: z.input<InstanceType<typeof BundledGetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof BundledGetAction>['_input']>);
      let path = `/api/bundled/content`;
      const q = new URLSearchParams();
      if (inp["name"] !== undefined) q.set("name", String(inp["name"]));
      if (inp["ref"] !== undefined) q.set("ref", String(inp["ref"]));
      if (inp["group"] !== undefined) q.set("group", String(inp["group"]));
      if (inp["to"] !== undefined) q.set("to", String(inp["to"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof BundledGetAction>['run']>>;
    },
    // action: bundled.groups
    async groups() {
      const path = `/api/bundled/groups`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof BundledGroupsAction>['run']>>;
    },
    // action: bundled.install
    async bundledInstall(input?: z.input<InstanceType<typeof BundledInstallAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof BundledInstallAction>['_input']>);
      const path = `/api/bundled/install`;
      const body = { "name": inp["name"], "group": inp["group"], "to": inp["to"], "force": inp["force"], "all": inp["all"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof BundledInstallAction>['run']>>;
    },
    // action: bundled.list
    async bundledList() {
      const path = `/api/bundled`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof BundledListAction>['run']>>;
    },
    // action: mcp.config
    async config() {
      const path = `/api/mcp/config`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof McpConfigAction>['run']>>;
    },
    // action: mcp.config.set
    async configSet(input?: z.input<InstanceType<typeof McpConfigSetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpConfigSetAction>['_input']>);
      const path = `/api/mcp/config`;
      const body = { "file": inp["file"], "mcpServers": inp["mcpServers"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpConfigSetAction>['run']>>;
    },
    // action: mcp.server.add
    async serverAdd(input: z.input<InstanceType<typeof McpServerAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpServerAddAction>['_input']>);
      const path = `/api/mcp/server`;
      const body = { "name": inp["name"], "config": inp["config"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpServerAddAction>['run']>>;
    },
    // action: mcp.server.remove
    async serverRemove(input: z.input<InstanceType<typeof McpServerRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpServerRemoveAction>['_input']>);
      const path = `/api/mcp/server/${encodeURIComponent(String(inp["name"]))}`;
      return (await transport.request("DELETE", path)) as Awaited<ReturnType<InstanceType<typeof McpServerRemoveAction>['run']>>;
    },
    // action: mcp.call
    async call(input: z.input<InstanceType<typeof McpCallAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpCallAction>['_input']>);
      const path = `/api/mcp/call`;
      const body = { "server": inp["server"], "tool": inp["tool"], "args": inp["args"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpCallAction>['run']>>;
    },
    // action: mcp.disconnect
    async disconnect(input?: z.input<InstanceType<typeof McpDisconnectAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpDisconnectAction>['_input']>);
      const path = `/api/mcp/disconnect`;
      const body = { "server": inp["server"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpDisconnectAction>['run']>>;
    },
    // action: mcp.flow
    async flow(input?: z.input<InstanceType<typeof McpFlowAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpFlowAction>['_input']>);
      let path = `/api/mcp/flow`;
      const q = new URLSearchParams();
      if (inp["limit"] !== undefined) q.set("limit", String(inp["limit"]));
      if (inp["clear"] !== undefined) q.set("clear", String(inp["clear"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof McpFlowAction>['run']>>;
    },
    // action: mcp.flow.get
    async flowGet(input: z.input<InstanceType<typeof McpFlowGetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpFlowGetAction>['_input']>);
      const path = `/api/mcp/flow/${encodeURIComponent(String(inp["id"]))}`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof McpFlowGetAction>['run']>>;
    },
    // action: mcp.inspect
    async inspect(input?: z.input<InstanceType<typeof McpInspectAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpInspectAction>['_input']>);
      const path = `/api/mcp/inspect`;
      const body = { "server": inp["server"], "all": inp["all"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpInspectAction>['run']>>;
    },
    // action: mcp.prompt
    async prompt(input: z.input<InstanceType<typeof McpPromptAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpPromptAction>['_input']>);
      const path = `/api/mcp/prompt`;
      const body = { "server": inp["server"], "prompt": inp["prompt"], "args": inp["args"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpPromptAction>['run']>>;
    },
    // action: mcp.read
    async read(input: z.input<InstanceType<typeof McpReadAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof McpReadAction>['_input']>);
      const path = `/api/mcp/read`;
      const body = { "server": inp["server"], "uri": inp["uri"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof McpReadAction>['run']>>;
    },
    // action: mcp.servers
    async servers() {
      const path = `/api/mcp/servers`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof McpServersAction>['run']>>;
    },
  };
}
