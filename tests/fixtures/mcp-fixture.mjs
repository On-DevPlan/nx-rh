// 测试用 MCP 服务器（stdio）：一个工具、一个提示词、一个资源。
// 只服务 tests/unit/mcp.test.mjs——验证「配置 → 探查 → 触发 → 流」整条调试链路。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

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

server.registerResource(
  'readme',
  'fixture://readme',
  { title: 'Fixture readme', mimeType: 'text/plain' },
  async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'fixture resource body' }] }),
);

await server.connect(new StdioServerTransport());
