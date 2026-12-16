// 测试用 MCP 服务器（stdio）：一个工具、一个提示词、一个资源。
// 只服务 tests/unit/mcp.test.mjs——验证「配置 → 探查 → 触发 → 流」整条调试链路。
//
// 环境变量开关（模拟真实服务器的各种不规矩行为）：
//   FIXTURE_PAGINATE=1         tools/list 分页，每页 1 个（验证翻页取全量）
//   FIXTURE_PROMPTS_BROKEN=1   声明 prompts 能力但 prompts/list 回 -32601
//                              （真实案例：rive 就是这么干的）
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListPromptsRequestSchema, ListToolsRequestSchema, McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

const PAGINATE = process.env.FIXTURE_PAGINATE === '1';
const PROMPTS_BROKEN = process.env.FIXTURE_PROMPTS_BROKEN === '1';

const server = new McpServer({ name: 'fixture-mcp', version: '1.0.0' }, { capabilities: { tools: {}, prompts: {}, resources: {} } });

server.registerTool(
  'echo',
  {
    title: 'Echo',
    description: '把输入原样回显（带 echo: 前缀）',
    inputSchema: { text: z.string().describe('要回显的文本') },
  },
  async ({ text }) => ({ content: [{ type: 'text', text: 'echo:' + text }] }),
);

// 大返回夹具：验证「流里不整份留存超大返回」（RESULT_CAP_BYTES = 64KB）。
// 用开关而不是默认注册：其余测试断言「工具只有 echo」，多一个工具会连坐它们。
if (process.env.FIXTURE_BLOB === '1') {
  server.registerTool(
    'blob',
    {
      title: 'Blob',
      description: '返回指定 KB 数的填充文本（验证流里的大返回截断）',
      inputSchema: { kb: z.number().describe('要返回多少 KB 文本') },
    },
    async ({ kb }) => ({ content: [{ type: 'text', text: 'x'.repeat(kb * 1024) }] }),
  );
}

if (PAGINATE) {
  server.registerTool(
    'echo2',
    {
      title: 'Echo 2',
      description: '第二个工具（分页测试用）',
      inputSchema: { text: z.string().describe('要回显的文本') },
    },
    async ({ text }) => ({ content: [{ type: 'text', text: 'echo2:' + text }] }),
  );
  // 每页 1 个、用 nextCursor 串起来：只取第一页的客户端会看到「少了 echo2」。
  const TOOLS = ['echo', 'echo2'];
  server.server.setRequestHandler(ListToolsRequestSchema, (req) => {
    const start = Number(req.params?.cursor || 0);
    const next = start + 1;
    return {
      tools: [
        {
          name: TOOLS[start],
          description: `${TOOLS[start]}（分页第 ${start + 1} 页）`,
          inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        },
      ],
      ...(next < TOOLS.length ? { nextCursor: String(next) } : {}),
    };
  });
}

if (PROMPTS_BROKEN) {
  // 声明了 prompts 能力，却对 prompts/list 回「未实现」——
  // 客户端必须降级成空列表 + 提示，而不是让整次探查失败。
  server.server.setRequestHandler(ListPromptsRequestSchema, () => {
    throw new McpError(ErrorCode.MethodNotFound, 'Not implemented');
  });
} else {
  server.registerPrompt(
    'greet',
    {
      title: 'Greet',
      description: '生成一句问候',
      argsSchema: { who: z.string().describe('问候对象') },
    },
    async ({ who }) => ({
      messages: [{ role: 'user', content: { type: 'text', text: `hello ${who}` } }],
    }),
  );
}

server.registerResource(
  'readme',
  'fixture://readme',
  { title: 'Fixture readme', mimeType: 'text/plain' },
  async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'fixture resource body' }] }),
);

await server.connect(new StdioServerTransport());
