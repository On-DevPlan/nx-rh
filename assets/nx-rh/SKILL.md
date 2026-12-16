---
name: nx-rh
description: 当用户需要订阅 Skill Hub 并把 skill 迁移到用户目录或项目目录（软链接或实体复制）、把平台目录里的 skill 提交回订阅源收敛为唯一实文件、盘点项目目录里实际存在的 skill，需要查看与修改 Windows 持久化环境变量与 PATH（命令找不到、改了不生效），或需要配置 MCP 服务器并探查它提供了哪些工具 / 提示词 / 资源、当场触发调用做调试时使用。触发词：Skill Hub、skill 订阅、skill 迁移、软链接、实体副本、skill 提交、平台适配器、项目里的 skill、环境变量、PATH、MCP、MCP 服务器、mcpServers、MCP inspector、MCP 调试、tools、prompts、resources。所有能力都同时提供同构 CLI（加 --json 供程序消费）与本地 Web 面板。
agent_created: true
---
# nx-rh — 本机 Skill / MCP / 环境中枢

## 不适用

- **纯 git 操作**（通用状态 / diff / pull / push / 冲突落地 / 工作树）——本工具不碰 git，用 git 自己或 IDE（工作树模块已于 0.20 移除）
- **远程仓库 / 多用户 / 云端协作**——这是单机本机工具，只管本机目录与 Windows 注册表，不做团队同步

## 适用场景

- 需要知道本机登记了哪些仓库、它们在哪、是干什么的 —— **已迁到 nx-kv**（`nx-kv repo list` / `nx-kv repo scan`），本工具不再负责
- 需要订阅 Skill Hub（skill 目录），把 skill 迁移到用户目录或项目目录（软链接或实体复制）
- 需要把平台目录里散落的 skill 收进订阅源（提交），收敛「唯一实文件 = 订阅源」
- 需要盘点某个项目目录里实际存在哪些 skill（`skill hub project skills`，含「独立未入 Hub」标注）
- 需要把 skill 的完整文档交给外部 agent（`skill cat`），让它获得上下文并自行迁移
- 需要查看 / 修改 Windows 的持久化环境变量或 PATH（命令找不到、找到旧版本、改了不生效）
- 需要接入一个 MCP 服务器：导入它的配置、看它提供哪些 tools / prompts / resources、带参数触发一次看返回
- 需要把 MCP 服务器的请求往返记录下来（方法 / 参数 / 耗时），排查「这个工具为什么没返回」

## 核心原则

1. **CLI 优先，需要解析就加 `--json`**：查询先跑 CLI；要把结果交给程序或自己解析时统一加 `--json`（输出纯净：无 ANSI、无多余文本、错误非零退出）。
   本手册按**场景**组织，不追求穷举命令。要完整命令面就跑 `nx-rh help --json` 或
   `nx-rh routes --json`——那两份由代码生成，不可能与实现脱节。手册里没写到某条命令
   不等于它不存在（只保证反过来：手册里写了的都真实存在）。
2. **先读后写**：任何写操作（migrate / unmigrate / submit / materialize / env set）执行前，先用 `skill hub list` / `skill hub show` 看清现状。
3. **冲突不静默**：迁移到已存在且内容不同的目标时，命令返回 `conflict` 状态并列出文件清单，必须显式 `--force` 或手动处理；不要用 `--force` 掩盖不确定性。
4. **幂等重试**：重复执行同一命令是安全的（已就绪会返回 `skipped`）；失败以非零退出码 + 可读错误返回，可安全重试。
5. **只动该动的**：`repo remove` 只注销登记、不碰磁盘；`skill unmigrate` 删除实体副本需 `--force`；删除或覆盖类操作前先确认目标路径与影响面。
6. **订阅源是唯一真相源**：skill 的实文件只应存在于订阅源（Skill Hub）；平台目录里的是落地副本。迁移默认走 symlink（Windows 自动降级 junction，免管理员）；链接创建失败会降级为复制，并在结果里标注降级原因。`--mode copy` 是显式例外：要一份独立副本（平台间互拷、不随订阅源变化）时按次指定；对实体副本跑 `unmigrate`/`purge` 需 `--force`（可能含本地改动）。
7. **单一数据源**：所有状态集中在 `~/.nx-rh/store.json`（可用 `NX_RH_STORE` 覆盖，测试务必指向临时目录）。
8. **环境变量先 dry-run**：`env` 的每条写命令都支持 `--dry-run`，且每次写入前会自动快照。
   它改的是操作系统注册表（系统级影响整台机器），所以**先看 diff 再落盘**；
   改 PATH 一律用 `env path add|remove`，不要手拼字符串。
9. **git 边界**：本工具不做通用 git 操作（状态 / diff / pull / push / 冲突落地）；
   **工作树模块已于 0.20 移除**（`wt ...` 命令不再存在）；MCP 模块只做客户端调试，不代跑服务器业务，
   仍不做远端协作。**仓库登记模块已于 2026-10-23 迁到 nx-kv**（`nx-kv repo ...`），
   它给本地任务当上下文用；nx-rh 只剩 worktrees / skills / env / settings。

## 主流程（最短路径）

```
1. 定位：nx-kv repo list  ·  nx-rh skill hub list [--source <路径>] [--project <项目根>]
2. 诊断：nx-kv repo get <id>  ·  nx-rh skill show <name>
3. 行动：nx-kv repo add|scan|update  ·  nx-rh skill hub migrate|unmigrate|submit|materialize|purge ...
4. 复核：重跑第 2 步，确认状态已按预期变化
5. 汇报：说明实际执行了什么 + 剩余风险（尤其冲突未处理项）
```

> **两个 list 别混**：`skill list` 列的是**包里能装的内置 skill**；
> `skill hub list` 列的是**你订阅源里的 skill**。业务命令（show / cat / add / update /
> remove / purge / migrate / unmigrate / submit / materialize）全都挂在 `skill hub` 下。
> 订阅源本身用 `skill hub sources | subscribe | unsubscribe | main | check`。
>
> 工作树模块与配套 skill `rh-worktree` 已于 0.20 删除；多工作树请直接用 `git worktree`。
>
> 还有配套 skill **`rh-gitsync`**（`skill install rh-gitsync` 或 `skill install --group=rh-gitsync`）：
> 批量检查仓库与远端的同步状态并安全同步——工作区干净且差异单向（只领先/只落后）时自动
> push / pull --ff-only；脏工作区、双向分叉不动手，agent 进入目录检查、问过用户再操作。
> 自带零依赖 Python 脚本；nx-rh 本体仍不做 git 操作。

## 场景路由（ref-map）

| 场景             | 信号                                                             | 何时读取                        | 路径 |
| ---------------- | ---------------------------------------------------------------- | ------------------------------- | ---- |
| Skill 订阅与迁移 | 订阅源与目标目录、迁移 / 撤销 / 提交 / 物化、给外部 agent 上下文 | 涉及 skill 的订阅、迁移与收敛时 | [[skill-hub]]     |
| 环境变量与 PATH  | 查看 / 修改持久化环境变量、命令找不到、改了不生效                | 涉及 Windows 环境变量或 PATH 时 | [[env-manage]]     |
| Agent 批量编排   | 多仓库/多 skill 批量处理、要纯 JSON、要幂等重试                  | 把自己当执行器连续操作时        | [[agent-workflow]]     |
| MCP 调试         | 导入 mcpServers、看 tools / prompts / resources、触发调用与请求流 | 要接入或排查一个 MCP 服务器时  | [[mcp-debug]]     |

> 扩展约定：新增场景时，先在 `references/<场景>.md` 写完整 SOP（步骤、判定标准、正反例），再在上表补一行并写清「何时读取」。主文档只保留原则与路由，场景级细节一律下沉。

## MCP 调试（0.20 新增）

```bash
nx-rh mcp config set --file mcp.json     # { "mcpServers": { "<名>": { command/args/env } 或 { type/url/headers } } }
nx-rh mcp servers                        # 清单 + 传输 + 连接状态
nx-rh mcp inspect <名>                   # serverInfo / capabilities / tools / prompts / resources
nx-rh mcp call <名> <tool> --args '{"k":"v"}'
nx-rh mcp prompt <名> <prompt> --args '{"k":"v"}'
nx-rh mcp read <名> <uri>
nx-rh mcp flow                           # 每一次往返：方法 / 耗时 / 结果摘要
nx-rh mcp flow get <id>                  # 单条往返的完整内容：参数 + 返回（或错误）
nx-rh mcp disconnect [<名>]              # 断开（进程结束会自动清）
```

判定顺序：先 `mcp servers` 看配置是否存在 → `mcp inspect` 看服务器是否真的声明了对应能力
（capabilities 决定 tools/prompts/resources 哪些会被探查）→ 再针对单个工具调用。
失败时先 `mcp flow` 找到那条记录，再 `mcp flow get <id>` 看完整错误与参数，最后决定是不是
服务器自身的问题。面板上点开请求流的任意一行是同一份内容。

## 检查清单

- [ ] 写操作前已读过现状（list / show）
- [ ] 需要程序消费时加了 `--json`
- [ ] 冲突未被 `--force` 掩盖，或已获得明确授权
- [ ] 环境变量类写入已先 dry-run，且改的是正确的 scope（user / system）
- [ ] 链接/复制降级情况已如实报告
- [ ] 结果向用户汇报了「做了什么 + 剩余风险」
