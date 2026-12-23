# nx-rh · npx-repo-hub

本机 Agent Skill 与 **MCP 服务器**的管理中枢。一个 `npx` 命令起一个 Web 面板，
同时提供同构 CLI——**面板上的每个按钮，底层都是同一条 CLI 命令**，
输出 `--json` 即可被任何 agent 直接消费。

> **0.20 架构迁移（本版）**：底层从手写 JS 运行时切到 **TypeScript + zod**（nx-nx
> `server-cli-web` 模板形态）——action 一律 `@action` 装饰器 + zod 契约，CLI / HTTP /
> 前端 typed client / OpenAPI 文档全部由同一份声明派生，`pnpm gen` 生成 action 清单与
> API 客户端。同时**删除了工作树模块（`wt`）与 Skill 同步向导模块**，新增 **MCP 调试模块**
> （见下文「MCP 调试台」）。旧 README 里标着 `wt ...` / 「Skill 同步」的命令与页面已不存在；
> 当前准确命令表以 `nx-rh help --all` 为准。

本项目同时用作 **server-web-cli 类项目的标准模板**：三端同源不是靠人维护两份清单，
而是由一份 action 声明派生，并由 lint 与测试强制。见 [架构](#架构action-三端同源)。

## 为什么不管 git

本工具**不做任何 git 操作**：没有 status / diff / pull / push / resolve 冲突。

这不是没做完，是主动砍掉的。上一版做过：把 git 的 porcelain 状态解析成
「分支 · 领先落后 · 变更 · 冲突」显示在面板上，还带行内 diff 与一键 pull/push。
结果是**半吊子**——用户看到「冲突 3 个文件」，点进去只能一行行读原始 diff 文本，
既没有 hunk 级的取舍，也没有 rebase/merge 策略、凭据、进度与失败恢复。
要做成能用的东西就得自己实现一个 git 客户端，而那件事有 IDE、有 git 自己、
有几十个成熟 GUI 在做，**永远做得比这里好**。

真正危险的不是功能少，而是**给出可信外观的错误结论**：面板上显示「干净」，
用户就不再跑 `git status` 了；而那是个只看了 porcelain 首行、没管 stash /
submodule / worktree / 未跟踪目录的实现。「看着像知道，实际不知道」比空白更糟。

所以边界划在这里：本工具的各功能域（skill 订阅 / 工作树 / 环境变量）都不碰通用 git
操作；git 的事交给 git 自己。**「有哪些仓库、在哪、干什么用」这份登记表已于 0.17.0
迁到 [nx-kv](https://github.com/On-DevPlan/nx-kv)**（`nx-kv repo ...` / `nx-kv board ...`）——
仓库登记的价值是给本地任务当上下文，它跟着任务走，不再由本工具维护。

> **工作树模块已于 0.20 移除**。它的 git-worktree 操作（开/删、rebase / fanout、
> 扩展文件登记）连同配套 skill `rh-worktree` 一起删掉了：这块能力更适合直接交给
> git 与 IDE，留在面板里只会继续维护一个半吊子客户端。需要多工作树时用
> `git worktree add`，或用 Orca 的工作树能力。

## MCP 调试台

「HTTP 服务有 Swagger，MCP 服务器也该有一份开发期的契约页」——这是 MCP 模块的出发点。

它用官方 MCP SDK 作为**客户端**连上你配置的服务器（stdio / Streamable HTTP / SSE），
把服务器实际提供的能力列出来，并允许你像 harness 一样当场触发：

```bash
# 1) 导入配置（与 Claude Desktop / Cursor 同款 mcpServers 形状）
nx-rh mcp config set --file mcp.json
#    mcp.json = { "mcpServers": { "fs": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/x"] } } }

# 2) 看服务器清单与连接状态
nx-rh mcp servers

# 3) 探查契约：serverInfo / capabilities / tools / prompts / resources
nx-rh mcp inspect fs

# 4) 触发：调用工具 / 渲染提示词 / 读资源
nx-rh mcp call fs read_file --args '{"path":"D:/x/a.txt"}'
nx-rh mcp prompt fs some-prompt --args '{"who":"agent"}'
nx-rh mcp read fs file:///D:/x/a.txt

# 5) 请求流：每次往返的方法、参数、耗时、结果摘要（面板右侧同一份数据）
nx-rh mcp flow
#    列表只有元信息；点开一条（或 mcp flow get <id>）看参数 + 原始返回 / 完整错误
nx-rh mcp flow get 42
```

面板的「MCP 调试」页是三栏工作台：左栏服务器与配置编辑，中栏契约
（工具 / 提示词 / 资源三视图，工具入参会按 inputSchema 生成草稿），右栏触发结果与请求流。
请求流每一行都能点开——参数、成功时的原始返回、失败时的完整错误各占一块，都可复制；
列表随 SSE 自动刷新，不用手点。这条链路走的是真实 MCP 协议往返，不是静态解析——单测
`tests/unit/mcp.test.mjs` 用 `tests/fixtures/mcp-fixture.mjs` 起了一个 stdio 服务器全程验证。

## 快速开始

```bash
# 开发模式（本仓库内）
pnpm install
pnpm run dev          # 前端热更新 :5180（/api 代理到 :7800）
pnpm run dev:serve    # 只起后端 :7800，不自动开浏览器
pnpm run build        # 构建前端到 dist/web/public
pnpm start            # 构建 + 起面板

# 让全局的 `nx-rh` 命令跑本仓库源码（改码即生效，不用发版）
pnpm run link:local
nx-rh version         # 直接反映当前 src/
pnpm run unlink:local # 还原成覆盖前的启动器

# 发布为 npm 包后
npx nx-rh serve

# 需要写系统级环境变量（HKLM）时：以管理员身份启动（Windows 弹 UAC）
nx-rh serve --admin

# 校验：lint + 构建 + 端到端冒烟 + 单元/一致性测试
pnpm test
```

### 跑源码还是跑 dist

`bin/cli.mjs` 按「这个 bin 是不是在源码树里」决定，**不按 dist 在不在**：

| 场景 | 跑什么 |
| --- | --- |
| 仓库内 / `link:local` 之后 | `src/runtime/cli.ts`（tsx 直跑，永远是当前代码） |
| npm 安装后的 `node_modules/nx-rh` | `dist/runtime/cli.js` |
| `NX_RH_MODE=dist` | 强制跑构建产物（验证发布形态时用） |

旧实现只看 `dist/` 存不存在，于是仓库里留着一份旧产物时，改完 `src/` 敲命令跑的仍是旧代码，
且毫无提示。现在源码树一律跑源码，`NX_RH_MODE=dist` 才验证构建产物。

前端产物只有一处：`dist/web/public/`（`vite.config.ts` 的 outDir）。`serve` 会先找它，
找不到才退回旧位置，所以**先 `pnpm build` 再 `serve`** 才能看到最新面板。

## 架构：action 三端同源

```
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│  Web 面板     │   │   agent CLI  │   │  HTTP API    │
│ React + Vite │   │   nx-rh ...  │   │  /api/*      │
└───────┬──────┘   └───────┬──────┘   └───────┬──────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           ▼
        ┌──────────────────────────────────────────┐
        │  action 声明（每个功能域的 index.js）      │
        │  { cli: [...], http: [...], run, render } │
        └──────────────────┬───────────────────────┘
                           ▼
        ┌──────────────────────────────────────────┐
        │  service 层（唯一业务真相源）              │
        └──────────────────┬───────────────────────┘
                           ▼
        ┌──────────────────────────────────────────┐
        │  core：存储 / diff / 文件树 / 错误         │
        └──────────────────────────────────────────┘
```

**一条 action 同时声明 CLI 命令路径与 HTTP 路由**，二者写在同一处：

```js
// src/modules/env/index.js
{
  id: 'env.set',
  cli: ['env', 'set'],             // → nx-rh env set <name> <value>
  http: ['PUT', '/api/env/:name'], // → PUT /api/env/:name
  summary: '写入变量（upsert；已存在的变量保留其原始大小写与类型）', // → 自动进入 nx-rh help
  args: [{ name: 'name' }, { name: 'value', required: false }],
  flags: { value: { type: 'string', hint: '值（值以 -- 开头时用这个）' } },
  run: (ctx) => service.setVariable(ctx),
  render: (r) => `已写入: ${r.name}`,
}
```

CLI 命令表、HTTP 路由表、`nx-rh help` 文本全部由此派生。**没有手写的命令清单**，
所以三端不可能分叉，`BOOL_FLAGS` 之类的全局硬编码也无从产生。

### 核心不变量

1. **Web 上的每个操作都必须有 CLI 等价。** 由结构保证，外加
   `tests/unit/registry.test.mjs` 的三张表对齐断言。方向刻意不对称：
   每条 action 必须有 `cli`；`http` 允许为 `null`（纯 CLI 命令），反之不允许。
2. **失败抛异常，业务结果返回 `{ status }`。** 判定标准是「调用方要不要处理它」——
   迁移遇到冲突需要用户决定是否覆盖，所以它返回 `{ status: 'conflict' }` 而不是抛错。
3. **依赖只能向下**：`core ← modules ← runtime`，由 `eslint.config.js` 的
   `no-restricted-imports` 强制，改坏会被 lint 当场拦下。

### 目录结构

```
bin/cli.mjs              # 唯一可执行入口
src/
  index.js               # 库入口（导出各模块 service，供程序化调用）
  core/                  # 零业务语义的基础设施
    paths.js             # 常量、存储路径、名称/路径安全校验
    errors.js            # AppError + code→HTTP/exit 的唯一映射点
    store.js             # JSON 存储：原子写 + mtime 失效检测
    diff.js              # LCS 行级 diff + unified 输出 + diff3-lite 三方合并
    fstree.js            # 存在性、md5、目录树差异
    frontmatter.js       # SKILL.md frontmatter 解析
    link.js              # 目录链接创建与识别（junction / symlink）
    open.js              # 打开浏览器 / 文件管理器
    envvars.js           # 环境变量平台驱动（PowerShell ↔ Windows 注册表；posix 位置已预留）
  modules/               # 功能域，每个自包含
    system/              # bootstrap / health（聚合模块，无视图）
    skills/  settings/  env/  bundled/  worktrees/
      index.js           #   action 声明（CLI + HTTP + help）；渲染多了拆 renders.js
      renders.js         #   CLI 人读渲染（render* 函数，只做数据→文本）
      service.js         #   service barrel：export * from './svc/*.js'
      svc/*.js           #   单一关注点的业务文件（模块长大后的布局，见下）
      shared.js          #   前后端共用纯函数（禁 node:*，会被打进浏览器包）
      view.jsx           #   面板视图入口（路由分发 + 懒加载 chunk 唯一入口）
      parts/*.jsx        #   一个文件一个页面或一组弹窗（模块长大后的布局，见下）
  runtime/               # 装配层
    registry.js          # 模块注册表 + 装载期自检
    spec.js              # action 规格：校验、强转、路由编译、用法串生成
    cli.js               # 通用 CLI 运行器（解析 → 匹配 → 校验 → 渲染）
    api.js               # HTTP 路由（由 action.http 编译）
    server.js            # node:http 静态 + /api 委派
  web/
    frontend/            # React 源码（Vite root）
      registry.js        # 视图注册表（新增面板 = 写组件 + 登记一行）
      App / store / components / api/client
    public/              # vite build 产物（gitignore）
assets/                 # 随包发布的 agent 使用说明（assets/<name>/SKILL.md，可 skill install）
tests/
  smoke.mjs              # 端到端：CLI 全链路 + HTTP API + 静态页
  unit/                  # 单元测试 + 注册表一致性断言
```

前端约定：无 emoji、黑白清晰、正常圆角；不用浏览器原生弹窗（alert/confirm/prompt
一律页内 toast/dialog）；用户选择（当前视图、订阅源/项目路径、多选勾选）全部
localStorage 持久化，刷新不丢。

### 模块内的文件布局与何时拆

小模块从三件套（`index.js / service.js / view.jsx`）起步；长大到阈值再按下面的布局拆。
**护栏是 lint 强制的**：文件 ≤ **500 有效行**（跳过空行与注释）、单函数 ≤ **450 有效行**
（`eslint max-lines` / `max-lines-per-function`，超标即 `pnpm test` 失败）。

- `service.js` 变 **barrel**：只写 `export * from './svc/*.js'`。依赖单向
  （如 skills：`scan ← sources/targets ← queries ← select ← transfer`），**不许成环**；
  一个导出名只允许活在一个 svc 文件里——`export *` 对重名会**静默丢弃**。
- `index.js` 只剩 action 声明；人读渲染进 `renders.js`。
- `view.jsx` 只剩路由分发 + 懒加载入口（`web/frontend/registry.js` 只认它，
  parts 静态 import 并入同一 chunk，不会裂成多个文件）；一个页面或一组弹窗 =
  一个 `parts/*.jsx`，只准向上引 shared/routes，禁止反向。
- `tests/unit/registry.test.mjs` 会把视图里（view.jsx + parts/*）的每个 `/api` 字面量
  对齐到路由表，写错路径 lint/测试当场红。
- `tests/smoke.mjs` 不受尺寸护栏约束：它是有意的单文件状态化 E2E，拆了反而难读。

## 存储

`~/.nx-rh/store.json`（`NX_RH_STORE` 环境变量或 `--store` 可覆盖）：

```json
{
  "version": 2,
  "settings": {
    "skillHubPath": "D:/a_other/md/sl/skills",
    "skillSyncMode": "symlink",
    "platforms": ["claude-code"],
    "defaultPlatform": "claude-code",
    "skillHubSources": ["D:/a_other/md/sl/skills"],
    "skillProjectCandidates": []
  },
  "recents": [
    { "scope": "d:\\a_js\\js_proj\\nx-rh", "path": "D:/a_js/js_proj/nx-rh", "lastUsedAt": "..." }
  ]
}
```

> `recents` 是**全局跨作用域**的「最近项目」列表（最多 20 条，最近在前），
> 与按 cwd 隔离的数据并存——面板的项目下拉由它驱动。

> `version: 1` 的旧键（`skillCentralPath` / `skillCentralCandidates`）在读取时自动平移为
> `skillHubPath` / `skillHubSources`，无需手工迁移。

## CLI 命令总表

全部命令都支持 `--json`（机器可读输出，供 agent 消费）；需要管理员权限时在任意位置加
`--admin`（Windows UAC 提权，详见 [以管理员身份启动](#以管理员身份启动windows-uac)）。
这张表与 `nx-rh help` 的输出同源，均自动生成——**不需要手工维护**。

| 命令 | 对应 Web 操作 |
| --- | --- |
| `nx-rh serve [dir] [--port N] [--no-open] [--admin]` | 启动面板（`dir` = 启动目录，默认当前目录）；端口上已有本面板则直接打开它，被别的服务占用则顺延到下一个空闲端口；`NX_SERVE_NO_OPEN=1` 全局不开浏览器；`--admin` 以管理员身份在新窗口启动（UAC） |
| `nx-rh help [模块]` / `version` / `bootstrap` / `health` | — |
| `nx-rh routes [--module M] [--http "METHOD /api/path"]` | 命令 ↔ 路由对照；`--http` 可由端点反查命令 |
| `nx-rh recents` / `recents add <目录>` / `recents remove <目录>` | 最近项目列表 / 登记 / 移除（面板项目下拉的数据源） |
| `nx-rh skill hub adapters [--project <目录>]` | 平台清单 + 每平台的**项目级 / 用户级绝对安装位置** |
| `nx-rh skill hub list [--source <路径>] [--project <项目根>] [--long]` | 零启动盘点：名称 / 来源目录 / 描述（`--long` 完整）+ 迁移状态 + 不在订阅源的 skill |
| `nx-rh skill hub show <name> [--project <项目根>]` | 完整描述 + 目录 + 各平台安装状态与形态 |
| `nx-rh skill hub cat <name> [--ref <相对路径>]` | 输出 skill 全文（订阅源与不在订阅源的平台副本都读得到） |
| `nx-rh skill hub add <name> [--description 文本] [--content 全文]` | 新建 skill（写入当前订阅源；同名 → CONFLICT） |
| `nx-rh skill hub update <name> --content <全文>` | 改写 SKILL.md（须含 name/description frontmatter） |
| `nx-rh skill hub remove <name> [--force]` | 只从订阅源删除（目标侧还有引用时 blocked） |
| `nx-rh skill hub purge <name> [--dry-run] [--force]` | **彻底删除**：所有平台安装位置 + 订阅源实文件（不在订阅源的 skill 只有这条能删） |
| `nx-rh skill list` | **包内**可装的 skill + 默认装哪个 + 有哪些 group（注意与 `skill hub list` 的区别） |
| `nx-rh skill install [name] [--group <key>] [--to DIR] [--force]` | 安装内置 skill；`--group` 一键装一组（`groups.json` 分组） |
| `nx-rh skill groups` | 可装的 group → 它包含哪些 skill |
| `nx-rh skill get [name] [ref] [--to DIR]` | 内置手册三段导出（prefix + sentinel + 正文 + install 状态），并顺手安装 |
| `nx-rh skill hub migrate\|adapt <name...> --to global\|user\|project\|all [--platform P] [--mode symlink\|copy]` | 订阅源 → 平台目录（目的仓库直接覆盖；`--platform` 可用别名 `claude` / `wb` / `cursor`） |
| `nx-rh skill hub migrate --all [--include 模式] [--exclude 模式] [--match 描述词] [--dry-run]` | 批量迁移：全量 / 取子集 / 排除个别 / 按描述挑；`--dry-run` 只出计划不落盘 |
| `nx-rh skill hub unmigrate <name...> --to global\|user\|project\|all [--platform P] [--force]` | 撤销迁移（迁移可逆；实体副本需 `--force`）；同样支持 `--all/--exclude/--dry-run` |
| `nx-rh skill hub submit <name...> [--exclude 模式] [--dry-run] [--into <订阅源>]` | 平台副本 → 订阅源（`--into` 指定收进哪个已订阅源，缺省主源）；`--to` 缺省 `all`（不在订阅源的 skill 多在**用户级**目录里） |
| `nx-rh skill hub submit <name> [--to user\|project] [--platform P] [--force]` | 平台副本 → 订阅源，随后删除目标实文件 |
| `nx-rh skill hub materialize <name> --to user\|project [--platform P]` | 链接转实体 |
| `nx-rh skill hub merge --base F --a F --b F` | diff3 合并原语 |
| `nx-rh skill hub sources\|subscribe\|unsubscribe\|main` | 订阅源清单 / 订阅 / 取消订阅 / 切主源 |
| `nx-rh skill hub check` | 来源健康诊断：目录缺失 / 空源 / 嵌套订阅 / 重复根 / 跨源同名冲突 |
| `nx-rh skill hub search <词>` | 搜 skills.sh 注册表（--owner 限定组织；结果可直接 remote install） |
| `nx-rh skill hub remote import <spec>` | 导入远程规格到远程订阅（--dry-run 先列清单；--name 只导一个） |
| `nx-rh skill hub remote install <spec>` | 导入**并装到平台目录**一条龙（对标 `skills add`；默认用户级，--platform/--to 可选） |
| `nx-rh skill hub remote list` | 远程订阅内容（来源 / 版本指纹 / 安装状态） |
| `nx-rh skill hub remote check [name...]` | **检查上游有没有新版本**（目录级指纹比对；只读，不改磁盘） |
| `nx-rh skill hub remote update [name...]` | 按来源重拉更新（指纹变了才换） |
| `nx-rh skill hub remote add <name>` | 在远程订阅里手写一个定义 |
| `nx-rh skill hub remote remove <name...>` | 从远程订阅移除（平台侧副本另行 purge） |
| `nx-rh skill hub project list\|add\|remove <path>` | 项目目录候选 |
| `nx-rh skill hub project skills` | 当前项目目录里实际存在的 skill（扫全部适配器项目级目录，标注是否已在订阅源；面板 Skill 页的「当前项目」子页同源） |
| `nx-rh skill hub platform [ids...]` | 启用的平台范围 / 默认平台 |
| `nx-rh setting get [key]` / `setting set k=v [k2=v2 ...]` | 设置页 |
| `nx-rh env status` | 环境变量页：能力横幅（平台 / 提权 / 两个 scope 可否写） |
| `nx-rh env list [--scope user\|system]` | 变量表（不带 scope 则合并两 scope 并标注遮蔽与拼接） |
| `nx-rh env get <name>` | 单变量详情（两个 scope 的值 + 生效判断） |
| `nx-rh env set <name> [<value>] [--scope S] [--kind string\|expand] [--dry-run] [--no-notify]` | 编辑 / 新增变量 |
| `nx-rh env remove <name> [--scope S] [--dry-run]` | 删除变量 |
| `nx-rh env path list [--scope S]` | PATH 条目列表 |
| `nx-rh env path add <dir> [--scope S] [--first] [--dry-run]` | PATH 追加一行 |
| `nx-rh env path remove <dir> [--scope S] [--dry-run]` | PATH 移除一行 |
| `nx-rh env snapshot list` / `save [label]` / `restore <id> [--dry-run]` | 快照与回滚 |
| `nx-rh bundled list` / `skill install [name] [--to DIR] [--force]` | 内置 skill 包 |
| `nx-rh wt init [--root D] [--branch-prefix P] [--base-branch B] [--sync-mode copy\|symlink]` | 工作树页：初始化（根在主仓库内时自动登记 .gitignore） |
| `nx-rh wt config` / `wt config set [--root ..] [--branch-prefix ..] [--base-branch ..] [--sync-mode ..]` | 查看 / 修改工作树配置 |
| `nx-rh wt list [--base B]` / `wt get <ref>` | 工作树表（真相现查 git，富状态：脏 / 领先落后 / 缺扩展） |
| `nx-rh wt add <描述> [--name N] [--base B] [--root R] [--force]` | 新建工作树（描述 → `feature/<名>` 分支） |
| `nx-rh wt checkout <branch> [--name N] [--root R] [--force]` | 已存在分支挂成工作树 |
| `nx-rh wt remove <ref> [--branch] [--force]` | 移除工作树（`--branch` 连分支删；主树不可删） |
| `nx-rh wt switch <ref>` / `wt open <ref>` | 打印 cd 指令 / 文件管理器打开 |
| `nx-rh wt context [--log N]` | 主项目上下文：主项目现状 + 领先落后 + 关注项（如 .tool）+ 扩展状态 + 建议指令；`--json` 含 `role/attention/extItems` |
| `nx-rh wt rebase [ref] [--base B] [--message M]` | 把工作树 rebase 到主项目分支（冲突自动 abort） |
| `nx-rh wt fanout [--base B] [--yes]` | 计划 / 执行：全部工作树 rebase（脏、领先目标拦下） |
| `nx-rh wt ext list [--target T]` | 扩展文件表（主仓库看变更，工作树看一致/缺失；关注项标「关注」） |
| `nx-rh wt ext add <abspath> [--label L] [--force]` | 按全路径登记扩展文件（须被忽略） |
| `nx-rh wt ext discover [--apply]` | 发现被忽略文件（默认只建议，`--apply` 登记） |
| `nx-rh wt ext get <ref>` / `update <ref> [--label L]` / `remove <ref>` | 扩展文件查看 / 改标签 / 注销 |

> nx-rh **没有复制/同步命令**：扩展文件只读提醒，需要内容时 agent 自行 `Copy-Item` / `cp`。

> `env` 模块是唯一改**操作系统状态**而非本仓库状态的模块：它读写 Windows 注册表里的
> 持久化环境变量（用户级 `HKCU\Environment` / 系统级 `HKLM\...\Session Manager\Environment`）。
> 因此它的每条写命令都有 `--dry-run`，且写入前会自动快照到 `~/.nx-rh/env_snapshots/`。
> 系统级写入需要以管理员身份运行；未提权时系统级只读。仅支持 Windows（其余平台返回
> 可分类的 `BLOCKED`，不假装成功）。

### 以管理员身份启动（Windows UAC）

nx-rh 自己无法「获得」管理员权限——唯一诚实的路径是弹 UAC 让你确认，再用完整令牌
重新拉起自己。命令行提供一个全局 flag（任意位置可写）和一个等价环境变量：

```bash
nx-rh serve --admin                  # 面板：在【新的管理员控制台窗口】启动，原窗口立刻返回
nx-rh --admin env set FOO bar --scope system   # 一次性命令：UAC 确认后提权执行，
                                     # stdout/stderr/退出码原样回传（--json 仍是合法 JSON）
NX_RH_ADMIN=1 nx-rh serve            # 等价于 --admin；写进系统环境或快捷方式即「每次启动都提权」
```

- **serve** 形态开新窗口（`relay` 不行：长驻服务需要自己的控制台才能 Ctrl+C 停止）；
  其余命令走 `relay`，父进程等提权子进程跑完后把输出原样打印并沿用退出码。
- 已经是管理员时不做任何事，直接在本进程执行。
- 端口上若已有**非管理员**的 nx-rh 面板在运行，`serve --admin` 会先拦下并提示先在
  原窗口 Ctrl+C 停掉——否则提权子进程会认领旧面板直接退出，看起来像提权没生效。
- 用户取消 UAC（Windows 错误 1223）→ `BLOCKED`，不是堆栈；非 Windows 平台同样 `BLOCKED`
  （可用 `sudo` 自行运行）；PowerShell 不可用等外部失败归 `EXTERNAL`。
- 想让快捷方式/终端「启动即管理员」，也可以不用 flag：右键快捷方式 → 属性 → 高级 →
  勾选「用管理员身份运行」，或在「以管理员身份运行」的终端里启动 nx-rh。`--admin`
  的价值是把这一步变成命令本身，不必依赖终端或快捷方式。
- 提权子进程只转发 `NX_RH_*` / `NX_SERVE_NO_OPEN` / 颜色开关（不会把整份环境写进临时
  文件），`NX_RH_MODE`、`NX_RH_STORE` 等因此照常生效。`--admin` 不会自动提权任何命令，
  必须显式要求。

REST API 与命令**严格一一对应**：每条路由都由某条 action 的 `http` 字段声明，
而该 action 必然带有 `cli`。例如 `POST /api/skills/migrate` ⇔ `nx-rh skill migrate`。
面板底部的「CLI 等价」提示也是由这张表渲染的，不会与实际命令脱节。

这张对照表**双向可查**，agent 不必靠猜：

```bash
nx-rh routes                              # 全量对照表
nx-rh routes --module env                 # 按模块过滤
nx-rh routes --http "POST /api/skills/migrate"  # 反向：有端点，查该敲哪条命令
nx-rh routes --json                       # 含每条的完整签名（位置参数与 flag）
```

反向查找复用路由编译时的正则，所以带参路由也能匹配具体实例
（`DELETE /api/env/JAVA_HOME` → `nx-rh env remove`）。
`http: null` 的命令（如 `setting get`）会如实标注为「仅 CLI」。

> Git Bash 注意：`--http /api/x` 这种以 `/` 开头的值会被 MSYS 改写成 Windows 路径。
> 加上方法前缀（`--http "GET /api/x"`）或设 `MSYS_NO_PATHCONV=1` 即可。

## 如何新增功能域

模板价值最高的部分。下面是完整清单：

```bash
# 1. 建模块目录
src/modules/<name>/
  index.js     # action 声明 + id/title/order/view
  service.js   # 业务逻辑（不认识 argv，也不认识 HTTP）
  view.jsx     # 面板视图（无需面板则 view: null）

# 2. 在后端注册表登记
#    src/runtime/registry.js  → import + 加进 MODULES

# 3. 在前端视图注册表登记
#    src/web/frontend/registry.js → 加一行

# 4. 校验
pnpm test      # 漏登记会被 tests/unit/registry.test.mjs 断言拦下
```

**不需要改**：CLI 分发、help 文本、HTTP 路由表、参数解析。
新增一条操作只需在所属模块的 `actions` 数组里加一项。

> 从三件套起步即可；文件逼近 500 有效行 / 单函数逼近 450 有效行时，
> 按上面的「模块内的文件布局与何时拆」拆分——lint 护栏会强制。

## 启动目录与作用域

**在哪个目录运行，哪个目录就是当前项目**——不需要额外配置：

- `nx-rh serve [dir]`：把 `dir`（缺省 = 当前目录）注入为面板的「当前项目」，
  面板首屏就停在那里；`skill migrate` 等命令不传 `--project` 时安装位置也是它
- `nx-rh recents`：全局跨项目的「最近目录」列表（`recents add` / `recents remove`），
  与按 cwd 隔离的数据并存——**面板的项目下拉由它驱动**，切过的项目自动出现在里面
- **一个面板管所有项目**：端口被占时先探测该端口上的 `/api/bootstrap`，若 `app.name` 是
  `nx-rh`（所有 nx-xx 面板共用的认领签名）说明已是自己的面板 → 只把当前目录登记进 recents、
  打开浏览器后退出，**不再起第二个进程**。每个项目开一个端口会让「切项目」变成「切端口」
- **端口被别的服务占用**：自动顺延到下一个空闲端口起自己的面板，并打开浏览器指向新面板——
  不打断流程，也不把浏览器指向别人的服务。`NX_SERVE_NO_OPEN=1`（所有 nx-xx 项目通用）
  可全局关掉自动开浏览器，单次 `--no-open` 同样有效
- **面板右上角「最近目录」**：每次 `serve` 自动登记当前目录，也可手动「＋ 注册其他目录」；
  点击即切换激活目录——**项目级信息只针对激活的那个项目**，切换后面板整页按新作用域重拉。
  写请求带 Origin 校验：浏览器跨站写请求被拒（BLOCKED），本机程序（curl / agent）不受影响
- **作用域零侵入**：面板切换项目时按 `x-nx-rh-scope` 头回传目录，`core/als.js` 用
  `AsyncLocalStorage` 把它铺到整条请求链上，`projectRoot()` 随之改变——业务 action 一行不改

```bash
nx-rh serve D:/code/proj/a      # A 目录起面板
cd D:/code/proj/b && nx-rh serve # 同端口探测到已有面板 → 登记 B 并打开它（不起第二个）
nx-rh recents                   # 两个项目都在列表里，面板上直接切
```

> 与参考实现（脚手架 ref B03）的差异：本项目的业务数据（仓库登记 / 订阅源 / 设置）是
> **全局共享**的，没有「按项目隔离的集合」，所以只落地了 cwd 作用域 + recents + 单面板多项目；
> `store.json` 里没有 `scopes` 分桶。

## 内置 skill：nx-rh

包内自带一个可直接装进 agent 的 skill（**目录名 = 包名**，见脚手架规范 A03 §二），用于让 agent 学会用 nx-rh 管仓库与 skill：

```bash
nx-rh skill install                 # 装到 ~/.claude/skills/nx-rh
nx-rh skill install --to <dir>      # 换目标目录（如项目级 .claude/skills）
nx-rh bundled list                  # 看包内有哪些内置 skill（别名：skill install --list）
nx-rh skill install --force         # 目标已存在且不同时覆盖
nx-rh skill get                     # 三段导出：prefix + sentinel + SKILL.md 全文 + install 状态
nx-rh skill get nx-rh skill-hub     # 裸名 ref → references/skill-hub.md
```

- 安装是**三态**的：不存在 → 安装；存在且一致 → `skipped`；存在且不同 → `conflict` 列文件清单（须显式 `--force`）
- 结构遵循渐进式披露：主 `SKILL.md` 只放**核心原则 + ref-map**，场景细节全部在 `references/`（`skill-hub` / `env-manage` / `worktree-manage` / `agent-workflow`）
- 扩展方式：新增 `assets/nx-rh/references/<场景>.md` 并在主文档路由表补一行「何时读取」
- `skill get` 与 `skill install` 是**互补能力**：install 让本机 agent 学得会用，get 让**不读
  `~/.claude/skills` 的外部 agent**一键拿全上下文；`get` 永远给文档，目标端 conflict 只作为附带信息返回
- 旧名 `repo-hub` 仍可作为 `--name` 别名使用
- Web 面板「Skill」页底部「内置手册」区块：导出上下文 / 安装到本机

包内另有两个面向特定任务的配套 skill（同样可 `skill install <名>`）：

- **rh-worktree**：自动适配主仓库/工作树——主仓库里按需求登记扩展文件并创建工作树（不复制），
  工作树里显示主项目地址、本树信息与被 ignore 的关注项（如 `.tool` 本地工具目录）的主项目全路径，只读参考。
- **rh-gitsync**：批量检查登记仓库与远端的同步状态——工作区干净且差异单向（只领先 / 只落后）
  时自动 push / pull --ff-only；脏工作区、双向分叉不动手，由 agent 进入目录检查、问过用户再操作。
  自带零依赖 Python 脚本（`assets/rh-gitsync/scripts/gitsync.py`，标准库即可运行）。
  **nx-rh 本体仍不做 git 操作**——git 的事交给 git 自己，这里只是把「标准同步流程」交给 agent。

## Skill 订阅与迁移

**订阅制**：唯一的可信源是订阅源（Skill Hub，即你的 skill 仓库目录）；平台目录（`.claude/skills`、
`.workbuddy/skills` 等）只是被迁移过去的落地副本。方向只有两条——订阅源 → 目标（`migrate`）、
目标 → 订阅源（`submit`）；**不做项目之间互迁**。

```
订阅源（Skill Hub）  <src>/<name>/SKILL.md              ← 唯一实文件
目标（安装位置）      user:    ~/<platform.globalDir>/<name>
                     project: <启动目录>/<platform.dir>/<name>
```

- **订阅源可多个、可重叠**：`skill hub subscribe/unsubscribe/sources` 维护；每个 skill 在列表里标注来源
- **启动目录注入**：`nx-rh serve [dir]` 与 CLI 的当前目录即「项目根」，面板默认打开它；`--project` 可覆盖
- **识别**：扫描源与目标目录，解析每个 `SKILL.md` 的 frontmatter（name/description）、算 md5、识别链接形态（symlink / junction / 实体）
- **迁移形态**：
  - `symlink`（默认）——目标放一个指向订阅源的链接。Windows 用 **junction**（无需管理员/开发者模式），POSIX 用**相对路径**符号链接（整目录搬迁不断链）。链接失败自动降级为复制，不中断操作。
  - `copy`——整目录复制（`dereference`，远端软链解引用成实体文件）。
- **冲突检测只在订阅源之间**：订阅源是唯一可信源，来源之间本不该有冲突——同名实文件出现在
  多个订阅源且内容不同 = 订阅配置问题（嵌套订阅 / 重复订阅 / 两个仓库各放一份），`skill hub check`
  诊断（目录缺失 / 空源 / 嵌套 / 重复根 / 跨源冲突），迁移会 `blocked`，可用 `--source <路径>` 指定用哪一份
- **目的仓库不做冲突检测，直接被订阅源覆盖**：目标只是落地副本，hub 里永远有一份，覆盖可恢复；
  删除（unmigrate）才需要 `--force`。来源侧扫描只认**实文件**——源目录里的链接是别处的落地副本，
  不算来源，也不制造假冲突
- **提交**：`skill submit` 把平台目录里的实体 skill 收进订阅源，然后**删除目标实文件**并改回链接——收敛「唯一实文件 = 订阅源」这条规范；`--into <订阅源>` 指定收进哪个已订阅源（缺省当前主源）
- **物化**：链接 → 实体副本（断开与订阅源的实时同步）
- **零启动盘点**：`skill hub list`（`--long` 看完整描述与 skill 目录）/ `skill hub show <name>`（平台 × 作用域的安装状态矩阵）/
  `skill adapters`（每个平台的项目级与用户级绝对路径）/ `skill hub project skills`（当前项目目录里实际有什么）——不起面板就能判断「这个 skill 能不能在 X 平台上用、该放到哪」
- **平台别名**：`--platform claude` / `wb` / `cursor` / `gemini` / `universal` 等价于对应 id；
  `skill adapt` 是 `skill migrate` 的别名（口语说法：把一个 skill 变成 .cursor）
- **迁移可逆**：`migrate` ⇄ `unmigrate` 参数完全对称；`--to global`（= `user`）与 `--to project` 覆盖全局与项目化两端
- **批量与精筛**：`--all` 全量、`--include <模式>` 取子集、`--exclude <模式>`（支持 `*`）排掉个别、
  `--match <关键词>` 按 **描述** 挑（agent 依业务需求选，而不是翻页手点）；`--dry-run` 先出计划不落盘
- 面板对应：订阅源子页「全选」一键勾上过滤结果 + 「迁移勾选 → 项目… / 迁移勾选 → 用户…」，
  与单 skill 详情页走同一弹窗（平台复选、缺省默认平台 + 迁移形态）；收进订阅源时可弹窗选目标源
- **给外部 agent 上下文**：`skill cat <name>` 输出订阅源 skill 全文（SKILL.md 或某个 ref）；
  内置手册走 `skill get`（三段拼接 + 顺手安装），见下节
- **三方合并**：`skill merge --base --a --b` 暴露 diff3-lite 原语（`core/diff.js`）：仅单侧变更的区域自动采用；双侧相同自动取一；双侧不同输出 `<<<<<<< / ======= / >>>>>>>` 冲突块
- **防护**：skill 名称校验拒绝路径穿越；链接创建前做 realpath 自指检测（防止误删源目录）；父目录为链接时先解析真实父目录再计算相对目标；路径同一性比较走 `realpath`（原因见 `core/link.js` 的 `sameRealPath` 注释）

### 远程订阅

外部 skill 的唯一入口是**远程订阅**——固定仓库 `~/.nx-rh/远程订阅/`，与本地订阅源同级、同权
（`list / show / cat / migrate / submit / check` 照常可用，总览页也是一张普通源卡片）。
远程 hub **默认就登记在订阅源清单里**（恒排末位），不需要先「订阅」：

- **发现**：`skill hub search <关键词> [--owner <组织>]`（搜 skills.sh）
- **导入**：`skill hub remote import <owner/repo | git URL | 归档 URL>`（`--dry-run` 先列清单
  再决定；`--name` 只导一个）——只收进容器
- **导入并安装**：`skill hub remote install <spec>`（`--platform` / `--to`，默认用户级）——
  对标 vercel-labs 的 `skills add`，一条龙做完「收进容器 + 铺到平台目录」
- **版本检测**：`skill hub remote check [name...]`——**只读，不改磁盘**
- **更新**：`skill hub remote update [name...]` 按来源重拉，指纹变了才换，上游没了如实报告
- **其它**：`remote add` 手写定义、`remote remove` 移除（平台侧副本另行 `skill purge`）

#### 版本判定：目录级 tree SHA

「有没有更新」判定的是**每个 skill 目录的 git 树对象 SHA**（`git rev-parse HEAD:<目录>`，
40 位十六进制），不是仓库级、不是提交级——上游改了一个 skill，只有它报「待更新」，
同一仓库里的其它 skill 仍是「最新」。GitHub 走 Trees API 拿同一个值（两者完全可比），
API 不可用时退回 clone 路径。

台账里记两个指纹，分工不同：

| 字段 | 含义 | 决定什么 |
| --- | --- | --- |
| `hash` | 本地安装副本的目录指纹（md5） | 本地实体要不要换盘 |
| `folderHash` | 上游目录指纹（tree SHA） | 上游有没有变 |

先 `git ls-remote` 比上游 commit：commit 没变直接判「最新」，**不克隆、不下载**；
commit 变了才拉一份算目录级指纹。

`skill hub subscribe` 只收本地目录；远程规格一律走 `remote import` / `remote install`。
拉取有安全边界（下载/解压限额、路径穿越拒绝、上游 name 安全校验）。移植自
[vercel-labs/skills](https://github.com/vercel-labs/skills)（MIT）：源解析、归档解包、
终端转义清洗等纯逻辑按字节级移植，版本判定对齐它的目录级 tree SHA 机制，
交互层为本仓库自己的 action/渲染形态。

### 适配器

预设平台目录（`src/modules/skills/adapters.js` 的 `ADAPTERS` 表，表驱动、可加行）：

| 平台 | 项目级目录 | 用户级目录 | universal |
| --- | --- | --- | --- |
| Claude Code | `.claude/skills` | `~/.claude/skills` | |
| WorkBuddy | `.workbuddy/skills` | `~/.workbuddy/skills` | |
| WorkBuddyAI（国际版） | `.workbuddy-ai/skills` | `~/.workbuddy-ai/skills` | |
| Doubao（豆包） | `.doubao/skills` | `~/Doubao/skills` | |
| DoubaoWork（豆包办公） | `.doubaowork/skills` | `~/DoubaoWork/skills` | |
| Qianwen（千问办公） | `.qwenworkcn/skills` | `~/.qwenworkcn/skills` | |
| Trae（国际版） | `.trae/skills` | `~/.trae/skills` | |
| TraeCN（国内版） | `.trae-cn/skills` | `~/.trae-cn/skills` | |
| Qoder | `.qoder/skills` | `~/.qoder/skills` | |
| QoderCN（中国版） | `.qoder-cn/skills` | `~/.qoder-cn/skills` | |
| Universal (.agents) | `.agents/skills` | `~/.agents/skills` | 是 |
| CodeBuddy | `.codebuddy/skills` | `~/.codebuddy/skills` | |
| Cursor | `.cursor/skills` | `~/.cursor/skills` | |
| Codex | `.codex/skills` | `~/.codex/skills` | |
| Gemini CLI | `.gemini/skills` | `~/.gemini/skills` | |
| GitHub Copilot | `.copilot/skills` | `~/.copilot/skills` | |
| Windsurf | `.windsurf/skills` | `~/.codeium/windsurf/skills` | |
| iFlow CLI | `.iflow/skills` | `~/.iflow/skills` | |

默认只启用 claude-code（新装 store 的 `platforms` 就一项）；其余平台在「平台范围」里按需开。
安装位置规则：`--platform` 指定 > 设置里的平台范围（首个为默认平台）。

千问办公官方只写明用户级 `~/.qwenworkcn/skills`（每个 skill 一个含 `SKILL.md` 的子目录），**没有项目级约定**：
表里那一格是按 `.<id>/skills` 惯例给的占位，迁到项目级千问读不到，要生效请用 `--to global`。

WorkBuddy 分国内版（workbuddy.cn，`~/.workbuddy/skills`）与国际版（workbuddy.ai，`~/.workbuddy-ai/skills`）：
同族不同产品、目录也不同名，两行都留着。国际版两级同名 `.workbuddy-ai/skills`——用户级本机实测
（应用启动即建，技能扫描的 watch 目录就是它），项目级与应用里 `.workbuddy/skills` 并列写在项目目录
约定表中，所以两级都真生效（不是占位格）。裸 `workbuddy` / `wb` 归国内版（先有产品），国际版用
`workbuddy-ai` / `workbuddyai` / `wbai`；显示名连写 `WorkBuddyAI`（不带空格）——Web 平台勋章取显示名首词，
带空格会与国内版坍缩成同一个 `workbuddy` 勋章。

Qoder 分国际版（qoder.com）与中国版（qoder.com.cn）：国际版两级同名 `.qoder/skills`，官方两级都写明；
中国版整套用户配置独立在 `~/.qoder-cn/`，用户级 `~/.qoder-cn/skills` 本机实测，项目级那格是占位
（无文档无实体佐证），读不到就 `--to global`。裸 `qoder` 维持归国际版，中国版用 `qoder-cn` / `qodercn`。显示名连写 `QoderCN`（不带空格）——Web 平台勋章取显示名首词，带空格会和国际版坍缩成同一个 `qoder` 勋章。

Trae 分国际版（trae，两级都 `.trae/skills`）与国内版（trae-cn，两级都 `.trae-cn/skills`）：两套
根目录不能混用。用户级 `~/.trae-cn/skills` 本机实测（目录下就是各 skill 的 `SKILL.md` 与
`references/`）；`~/.trae/skills` 本机未装（`~/.trae` 不存在），国际版按同族约定登记。平台范围里
两者的短名分别是 `trae` 与 `traecn`；裸 `trae` 归国际版，国内版用 `trae-cn` / `traecn`。

DoubaoWork（豆包办公，桌面端）与「豆包」是同族不同产品：用户级落点是「非隐藏 + 产品名」的
`~/DoubaoWork/skills`（与 `~/Doubao/skills` 同款，应用启动时自动创建，本机实测存在）；内置技能在
`AppData/.../workspace/.skills`（应用自带，别往那放用户内容），`workspace/.user_skills` 也会被扫，
但标准用户安装位置是 `~/DoubaoWork/skills`。项目级无文档也无实体佐证，表里那一格是占位，
读不到就 `--to global`。别名 `doubaowork` / `dbw`，裸 `doubao` 仍归「豆包」。

## 设计约定

- **三端同源**：一条 action 声明驱动 CLI、HTTP、面板；不写第二份命令清单。
- **划定边界，而不是补齐功能**：砍掉 git 客户端、GitHub 连接器都遵循同一条标准——
  这件事我们做得比现有工具好吗？做不到就不做，半吊子会给用户「可信的错误结论」。
- **无 emoji**：面板、CLI 输出、代码注释全程无 emoji。
- **黑白清晰**：单色 CSS（黑字白底、1px 浅底线分隔、4/8px 小圆角），系统字体，
  路径与 diff 用等宽字体；立体感（新拟物双向阴影）只给按钮、选中态、输入框三类交互件。
- **一页一枚主按钮**：**每个页面（以及每个弹窗）最多一个实心主按钮**，其余动作一律
  `btn ghost` 描边；行级破坏性操作用 `btn danger-quiet`（白底红字），真正的删除闸门留在弹窗里。
  实心色块是稀缺的视觉预算——一处即是强调，两处即是噪音。
- **标签不填黑**：tag / pill 的强调态一律**描边**（实线=已确定、虚线=软链/提案），
  不用实心色块；实心只留给那一枚主按钮。
- **面板最大化**：内容铺满视口宽度（`main` 不设 max-width 居中），不留两侧空白。
- **点击次数最少**：常用路径一步可达（卡片直达管理页、主操作在页头）；
  破坏性操作与「先看后导」的导入预览保留二次确认——安全闸门不因省一次点击而取消。
- **agent 优先**：所有写操作幂等或显式报错；错误以 `exit code 1 + 可解析文本` 返回；
  `--json` 输出无 ANSI、无多余文本，外层恒为 `{ ok, data }` / `{ ok: false, error, code }`。
- **零运行时依赖**：生产依赖只有 react/react-dom；服务端只用 Node 内置模块，离线可跑。

## 参考项目

- [vercel-labs/skills](https://github.com/vercel-labs/skills) —— skill 链接算法与 85+ 平台适配表（提炼笔记见 `.claude/nx-rh-skill-reference.md`）
- [typicode/json-server](https://github.com/typicode/json-server) —— npx + JSON 文件 + REST 的最小参考
- [javimosch/adminer-node](https://github.com/javimosch/adminer-node) —— node:http 零框架 + 路由注册表 + 用户目录 config 的面板模式

## Rust 原生版：nx-rh-rs（试验）

`prev/nx-rh-rs/` 是同一套规范的原生实现，用来验证「三端同源 + 分层 + status 语义」
能不能整体平移到 Rust，并用 npm 平台二进制分发（esbuild / biome 那种形状）。

- 命令面与功能逐条一致：79 条 action / 71 条 HTTP 路由 / 别名 / `--json` 形状 / help 版面
  全部对齐，差异只有三处刻意项（命令名、配置目录 `~/.nx-rh-rs`、端口 7801）
- 关系是**并列的两份实现**，不是替代：JS 版继续演进，Rust 版由
  `prev/nx-rh-rs/tests/compare.cjs` 与 `cargo test` 钉住对齐
- 发版走独立工作流 `.github/workflows/release-nx-rh-rs.yml`，发 `nx-rh-rs` 包

```bash
cd prev/nx-rh-rs && cargo build --release
./target/release/nx-rh-rs serve      # :7801，可与 JS 版同时跑
```

细节见 [`prev/nx-rh-rs/README.md`](prev/nx-rh-rs/README.md)。

## 路线图

- 订阅源的增量索引缓存（当前每次列表全量扫描，源多时会有重复 stat）
- 上次迁移快照缓存，让 skill 侧也能走真正的三方合并
- 把 `modules/` 的注册从显式列表改为目录扫描（当前保留显式是为了可 grep、可断点，
  且前端受打包约束做不到同等自动）
- Rust 版跟齐每个新域（先加 JS，再补 Rust，`compare.cjs` 会指出漏了哪条）

## License

MIT
