// Web 服务器（OOP：PanelServer 类）：node:http 零依赖。
// 职责只有两件：发静态面板文件 + 把 /api/* 交给 ApiRouter。
import http from 'node:http';
import type { IncomingMessage, ServerResponse, Server as HttpServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { ApiRouter, sendJson } from './api.js';
import { registry } from './registry.js';
import { corsHeaders, isPreflight, parseAllowOrigin, preflightHeaders, type AllowOrigin } from './cors.js';
import { DEFAULT_PORT } from '../core/paths.js';
import { asAbsolutePath, type AbsolutePath } from '../core/brand.js';

// 面板静态目录：vite 的 outDir 只有一处——仓库根的 dist/web/public（见 vite.config.ts）。
//
// 两种运行形态都要落到**同一个**目录：
//   · 构建后 dist/runtime/server.js → ../web/public/            = dist/web/public
//   · 源码态 src/runtime/server.ts  → ../../dist/web/public/    （tsx 直跑时 __dirname 在 src 下）
//
// 旧实现按相对位置算，源码态会去找 src/web/public——那是迁移前旧 vite 配置的产物目录，
// 于是 `nx-rh serve`（走源码）发的是过期静态页，甚至 404。这里按「谁存在」挑，
// 并优先 dist：dev 有 vite 热更新，源码态跑 serve 时用户要的正是最近一次 build 的面板。
const PUBLIC_CANDIDATES = [
  new URL('../web/public/', import.meta.url), // dist/runtime → dist/web/public
  new URL('../../dist/web/public/', import.meta.url), // src/runtime → dist/web/public
];

function resolvePublicDir(): AbsolutePath {
  for (const u of PUBLIC_CANDIDATES) {
    const dir = resolve(fileURLToPath(u));
    if (existsSync(join(dir, 'index.html'))) return asAbsolutePath(dir);
  }
  // 都没有（还没 build 过）：给出第一候选，静态请求会 404，但 API 照常可用。
  return asAbsolutePath(resolve(fileURLToPath(PUBLIC_CANDIDATES[0]!)));
}

const PUBLIC_DIR: AbsolutePath = resolvePublicDir();


const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

export class PanelServer {
  constructor(
    private api: ApiRouter,
    /** 跨域放行策略（见 runtime/cors.ts）：缺省放行全部，收紧用 --allow-origin */
    private allow: AllowOrigin = { all: true, list: [] },
  ) {}

  /** 起服务并返回底层 http.Server（调用方要读 address() 与 close()）。 */
  start({ port = DEFAULT_PORT, host = '127.0.0.1' }: { port?: number; host?: string } = {}): Promise<
    HttpServer<typeof IncomingMessage, typeof ServerResponse>
  > {
    const server = http.createServer((req, res) => {
      void this.dispatch(req, res);
    });
    return new Promise((resolve_, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve_(server));
    });
  }

  private async dispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      // CORS 头：静态页与 /api 都带。预检（OPTIONS + Access-Control-Request-Method）
      // 直接 204 回，不进路由——跨源请求要的是「浏览器放行」的答复，不是业务数据。
      for (const [k, v] of Object.entries(corsHeaders(req, this.allow))) res.setHeader(k, v);
      if (url.pathname.startsWith('/api/') && isPreflight(req)) {
        for (const [k, v] of Object.entries(preflightHeaders(req, this.allow))) res.setHeader(k, v);
        res.writeHead(204);
        res.end();
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        await this.api.handle(req, res, url);
        return;
      }
      await this.serveStatic(url.pathname, res);
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: String((err as { message?: string })?.message || err),
        code: 'INTERNAL',
      });
    }
  }

  private async serveStatic(pathname: string, res: ServerResponse): Promise<void> {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = resolve(PUBLIC_DIR, rel);

    // 越界校验：解析成绝对路径后必须仍落在 PUBLIC_DIR 内。
    // 比对解析结果，而不是剥离 '..' 字面量——后者挡不住编码变形。
    if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + sep)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    try {
      const buf = await fsp.readFile(file);
      res.writeHead(200, {
        'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(buf);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  }
}

export interface StartServerOptions {
  port?: number;
  host?: string;
  /** 跨域放行来源（逗号分隔，支持 * 通配）；缺省放行全部。见 runtime/cors.ts */
  allowOrigin?: string;
}

// 兼容入口：cmdServe（CliApp.serve）与编程调用方都用它。
// 每次调用都用当前注册表新建 ApiRouter——路由表是构造期产物，注册表变了要重编译。
export function startServer({ port, host, allowOrigin }: StartServerOptions = {}): Promise<
  HttpServer<typeof IncomingMessage, typeof ServerResponse>
> {
  const allow = parseAllowOrigin(allowOrigin);
  return new PanelServer(new ApiRouter(registry.actions), allow).start({ port, host });
}

/**
 * 关停：先断长连，再关监听。
 *
 * `server.close()` 只停止接受**新**连接，已有连接要等它们自己断。面板常驻一条
 * SSE（浏览器 EventSource），用户不关页面它就不会断——于是 Ctrl+C 之后
 * close 的回调永远等不到，进程一直挂着（实测：SSE 在线时回调要等连接被 abort）。
 * 所以这里先 closeAllConnections()（Node ≥18.2）把长连掐掉，再等 close 收尾；
 * graceMs 只兜隧道 / 代理下那种「谁也关不掉」的半开连接。
 */
export function shutdownServer(
  server: HttpServer<typeof IncomingMessage, typeof ServerResponse>,
  { graceMs = 1000 }: { graceMs?: number } = {},
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      // 释放模块持有的外部资源（MCP stdio 子进程等）——否则 serve 退出后
      // 服务器进程还挂在子进程上，终端看起来「停了但没退」。
      void import('../core/lifecycle.js').then(({ runCleanups }) => runCleanups()).finally(() => resolve());
    };
    server.close(() => done());
    server.closeAllConnections?.();
    setTimeout(done, graceMs).unref();
  });
}
