// 全局面板状态：bootstrap 数据 + 写后失效。
//
// 这里**只放跨页面共享的东西**。当前在哪一页、筛选条件、选中项一律不进 store——
// 它们是 URL 的一部分（路由与 searchParams），刷新/分享/后退天然可用。
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api/client.js';
import { useLiveTopic } from './api/live.js';
import type { CommandEntry } from '../../runtime/help.js';

export interface BootData {
  app: { name: string; title: string; description: string; version: string };
  version: string;
  appStorePath: string;
  storePath: string;
  storeEnv: string;
  projectRoot: string;
  cwdScope: string;
  recents: Array<{ scope: string; path: string; lastUsedAt: string }>;
  settings: Record<string, unknown>;
  adapters: Array<Record<string, unknown>>;
  hub: { path?: string; current?: string; [k: string]: unknown };
  sources: Array<{ path: string; exists?: boolean; current?: boolean }>;
  commands: CommandEntry[];
}

/** 设置响应（兼容模板壳/主题组件的形状）。 */
export interface SettingsResponse {
  settings: Record<string, any>;
  schema: Array<{ key: string; hint: string }>;
}

interface StoreValue {
  boot: BootData | null;
  settings: SettingsResponse | null;
  /** 写操作之后调用：广播数据失效并后台重拉 bootstrap */
  afterWrite: () => void;
  refreshBoot: () => Promise<BootData>;
  refreshSettings: () => Promise<SettingsResponse>;
}

const StoreCtx = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<BootData | null>(null);

  const refreshBoot = useCallback(async () => {
    const b = await api<BootData>('/api/bootstrap');
    setBoot(b);
    return b;
  }, []);

  const afterWrite = useCallback(() => {
    refreshBoot().catch(() => {});
  }, [refreshBoot]);

  useEffect(() => {
    refreshBoot().catch(() => {});
  }, [refreshBoot]);

  // 别的进程/页面写入 → SSE 通知 → 重新拉 bootstrap（通知只是信号，不带数据）
  useLiveTopic('store', refreshBoot);
  useLiveTopic('settings', refreshBoot);
  useLiveTopic('recents', refreshBoot);

  const settings = useMemo<SettingsResponse | null>(
    () => (boot ? { settings: boot.settings, schema: [] } : null),
    [boot],
  );
  const refreshSettings = useCallback(async () => {
    const b = await refreshBoot();
    return { settings: b.settings, schema: [] };
  }, [refreshBoot]);

  const value = useMemo(
    () => ({ boot, settings, afterWrite, refreshBoot, refreshSettings }),
    [boot, settings, afterWrite, refreshBoot, refreshSettings],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore 必须在 StoreProvider 内使用');
  return ctx;
}

/** 面板里所有写操作的收尾：成功后广播失效（调用方自己负责 toast）。 */
export function useWrite(): <T>(fn: () => Promise<T>) => Promise<T> {
  const { afterWrite } = useStore();
  return useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      const result = await fn();
      afterWrite();
      return result;
    },
    [afterWrite],
  );
}
