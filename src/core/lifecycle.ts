// 进程级清理钩子：让「持有外部资源」的模块在 CLI 一次命令结束时主动释放。
//
// 为什么需要它：MCP 的 stdio 客户端会 spawn 子进程并挂住事件循环——`nx-rh mcp call`
// 打印完结果进程却退不出去（Ctrl+C 才行）。运行时不该知道 MCP 的存在，所以这里
// 只提供一条无名钩子：模块注册清理函数，CLI 在每条命令结束后统一跑一遍。
// 注册者是幂等的（disconnectAll 对没连接的服务器是空操作），跑多次没有副作用。

export type Cleanup = () => void | Promise<void>;

const hooks: Cleanup[] = [];

/** 注册一个清理函数（模块加载期调用一次）。 */
export function registerCleanup(fn: Cleanup): void {
  hooks.push(fn);
}

/** 按注册顺序执行全部清理（单个失败不影响其余）。 */
export async function runCleanups(): Promise<void> {
  for (const fn of hooks) {
    try {
      await fn();
    } catch {
      // 清理失败不该改变命令的退出码
    }
  }
}
