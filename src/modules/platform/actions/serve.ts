// serve —— 启动 Web 面板（长驻；http 显式 null = 纯 CLI，面板里没有它的入口）。
//
// 端口占用处理：上面已经是本项目的面板 → 直接打开浏览器（不重复启动）；
// 是别的服务 → 顺延到下一个空闲端口再起自己的面板。两种情况都开浏览器，
// NX_SERVE_NO_OPEN=1 可全局关掉。
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { APP_NAME, DEFAULT_PORT, storePathFromEnv, setStartupDir } from '../../../core/paths.js';

const VERSION = (
  JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

const input = z.object({
  dir: z.string().optional().describe('启动目录（项目根；省略则用当前目录）'),
  port: z.number().optional().describe('HTTP 端口（默认 7800）'),
  'no-open': z.boolean().optional().describe('不自动打开浏览器'),
  'allow-origin': z.string().optional().describe('跨域放行来源（逗号分隔，支持 * 通配；缺省放行全部）'),
});

export class ServeAction extends ActionBase<typeof input> {
  @action({
    id: 'serve',
    cli: ['serve'],
    http: null,
    summary: '启动 Web 面板（默认 :7800；[dir] 指定项目根；--port N 改端口；--no-open 不开浏览器；--allow-origin 收紧跨域来源；--admin 以管理员身份在新窗口启动（UAC）；端口上已是本服务则直接打开它；NX_SERVE_NO_OPEN=1 全局不开浏览器）',
    args: ['dir'],
    input,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<never | undefined> {
    // 启动目录 = 面板的「当前项目」；显式传了就以它为准（旧版 serve <dir> 的语义）。
    if (ctx.dir) setStartupDir(ctx.dir);
    // 动态 import：server → registry → 本模块，静态引入会在装载期成环。
    const { startServer, shutdownServer } = await import('../../../runtime/server.js');
    const { openBrowser } = await import('../../../core/open.js');
    const { autoOpenEnabled, resolvePortConflict, describeOccupant } = await import('../../../core/serve-port.js');
    const host = '127.0.0.1';
    const desiredPort = ctx.port || DEFAULT_PORT;
    // --no-open 与 NX_SERVE_NO_OPEN 都看这里：后者是所有 nx-xx 项目共享的开关
    const canOpen = autoOpenEnabled(ctx['no-open'] === true);

    let server: Awaited<ReturnType<typeof startServer>>;
    try {
      server = await startServer({ port: desiredPort, host, allowOrigin: ctx['allow-origin'] });
    } catch (err: any) {
      if (!err || (err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;

      // 端口被占：先问一句「上面跑的是不是我」。
      const decision = await resolvePortConflict(desiredPort, APP_NAME, host);

      if (decision.action === 'reuse') {
        // 自己的面板已经在跑：不重复启动，直接把浏览器指过去。
        const addr = `http://${host}:${desiredPort}`;
        console.log(APP_NAME + ' 已在运行：' + addr);
        console.log('直接打开浏览器（不重复启动）；如需重启请先停掉旧实例');
        if (canOpen) openBrowser(addr);
        // 认领完就退出：面板已经在别的进程里跑着，这个 CLI 进程没有理由常驻
        // （脚本/agent 调 `serve` 时也期望它立刻返回，而不是挂住）。
        return;
      }

      // 别人占的：顺延到下一个空闲端口，再起自己的面板。
      console.log(
        `端口 ${desiredPort} 已被占用（占用者: ${describeOccupant(decision.occupant)}），改用 ${decision.port}`
      );
      server = await startServer({ port: decision.port, host, allowOrigin: ctx['allow-origin'] });
    }

    const bound = server.address();
    const actualPort = typeof bound === 'object' && bound ? bound.port : desiredPort;
    const addr = `http://${host}:${actualPort}`;

    console.log(APP_NAME + ' v' + VERSION);
    console.log(`面板:   ${addr}`);
    console.log(`存储:   ${storePathFromEnv()}`);
    console.log('CLI:    ' + APP_NAME + ' help（每个按钮都有对应命令，agent 可加 --json）');
    console.log('按 Ctrl+C 停止');

    if (canOpen) openBrowser(addr);

    // 关停只在第一次生效：连按两次 Ctrl+C 不该跑两遍 close 逻辑。
    // 长连（面板的 SSE）由 shutdownServer 主动断开，否则 close 的回调永远等不到。
    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      console.log('\n正在停止...');
      void shutdownServer(server).then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return new Promise<never>(() => undefined); // 常驻：由 SIGINT/SIGTERM 结束
  }
}
