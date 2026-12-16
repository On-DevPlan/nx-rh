# MCP 调试 SOP

目标：把一个 MCP 服务器接进本机、看清它到底提供什么、并当场验证某次调用。

## 1. 配置

配置文件与 Claude Desktop / Cursor 同款 `mcpServers` 形状：

```json
{
  "mcpServers": {
    "fs": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/work"]
    },
    "remote": {
      "type": "streamable-http",
      "url": "https://example.com/mcp",
      "headers": { "authorization": "Bearer ..." }
    }
  }
}
```

```bash
nx-rh mcp config set --file mcp.json
nx-rh mcp servers
```

- `command` 是 stdio 传输；`type: streamable-http` / `sse` + `url` 是远程传输。
- 配置里出现 `type` 之外的未知键会被原样保留（不同客户端扩展字段不丢）。
- 保存配置会让**现有连接全部断开**，下次探查按新配置重连。

## 2. 探查（先看能力声明，再看清单）

```bash
nx-rh mcp inspect <名>
```

返回：

- `serverInfo`：服务器名与版本；
- `capabilities`：服务器声明了 tools / prompts / resources 中的哪些；
- `tools`：每个工具的 `name` / `description` / `inputSchema`（面板据此生成参数草稿）；
- `prompts`：提示词与它要求的 `arguments`；
- `resources` / `resourceTemplates`：资源 URI 与模板。

**判读规则**：capabilities 没声明的类别不会被查（不是「查了但为空」）。服务器连不上时
错误会直接返回，先看 `mcp flow` 里那条记录的 error。

**「声明了但没实现」是常态，不是故障**：有些服务器（例如 rive）在 capabilities 里声明
`prompts`，`prompts/list` 却回 `-32601 Not implemented`。这种情况：

- 其余类别（tools / resources）照常返回，**不会**因为一类失败把整页打空；
- 失败的那一类显示为空，并在 `warnings` 里点名，面板顶部提示「部分能力没查成」；
- CLI 输出的末尾会多一行 `! prompts/list: 服务器声明了该能力但未实现（…）`。

**分页会自动翻完**：`tools/list` 等接口带 `nextCursor` 时会一直翻到没有下一页，
所以列表是服务器提供的全量，不是第一页。每次翻页各记一条流。

## 3. 触发

```bash
nx-rh mcp call <名> <tool> --args '{"path":"D:/work/a.txt"}'
nx-rh mcp prompt <名> <prompt> --args '{"who":"agent"}'
nx-rh mcp read <名> fixture://readme
```

- 工具入参按 `inputSchema` 里的 required 字段给；不确定就先传 `{}` 看服务器如何报错。
- 返回的是原始 MCP 结果：`content` 数组、`isError`、可能的 `structuredContent`。
- 提示词参数在 MCP 协议里必须是字符串；其他类型会被转成字符串。

## 4. 请求流（排查用）

```bash
nx-rh mcp flow [--limit N] [--clear]
```

每条记录：时间、服务器、传输、方法（tools/list / tools/call / prompts/get / …）、参数、
是否成功、耗时、错误或结果摘要（「3 项」而不是完整 payload）。面板右侧是同一份数据，
写入后会通过 SSE 自动刷新。

## 5. 生命周期

- 连接是按服务器懒建立并缓存的；同一份配置复用连接。
- `mcp disconnect [<名>]` 手动断开；CLI 每条命令结束会自动清理（否则 stdio 子进程会挂住进程）。
- 服务器进程报错不会带崩面板——错误按 MCP 往返记录在流里，供下次重试判断。

## 常见问题

| 现象 | 判断 |
| --- | --- |
| `MCP 服务器不存在` | 配置没保存 / 名字拼错：先 `mcp config` 看全量 |
| stdio 连不上 | `command` 不在 PATH，或 Windows 下需要 `npx.cmd`；也可写绝对路径 |
| tools 列表为空 | capabilities 没声明 tools（有些服务器只提供 prompts/resources） |
| 某类显示为空 + 提示「未实现」 | 服务器声明了该能力却没实现（`-32601`）。不是配置问题，其余类别可用 |
| 面板报「请求超时」但流里是 ✓ | 前端等待上限低于后端。工具调用最长 120s，面板已放到 130s |
| 调用超时 | 默认 120s；长时间任务先确认服务器自身行为，再看 `mcp flow` 的耗时 |
