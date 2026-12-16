// Skill 页的会话级状态：多选勾选、数据纪元、编辑器弹窗。
//
// 新 store 只保留 bootstrap 与写后失效；旧 UI 依赖的 selSkills / dataEpoch /
// patchUi / dropSel 在本模块内实现，作用域只在 Skill 模块内。
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../../../api/client.js';
import { useLiveTopic } from '../../../api/live.js';
import { useStore } from '../../../store.js';

export type EditorState =
  | { mode: 'create' }
  | { mode: 'edit'; skill: { name: string; description?: string; content?: string } };

interface SkillsCtxValue {
  sel: Set<string>;
  selNames: string[];
  toggleSel: (name: string) => void;
  setSelNames: (updater: string[] | ((cur: string[]) => string[])) => void;
  clearSel: () => void;
  dropSel: (names: string[]) => void;
  dataEpoch: number;
  invalidate: () => void;
  afterWrite: () => Promise<void>;
  editor: EditorState | null;
  openEditor: (state: EditorState) => void;
  closeEditor: () => void;
}

const SkillsCtx = createContext<SkillsCtxValue | null>(null);

export function SkillsProvider({ children }: { children: ReactNode }) {
  const { afterWrite: bootAfterWrite } = useStore();
  const [selNames, setSelNamesState] = useState<string[]>([]);
  const [dataEpoch, setDataEpoch] = useState(0);
  const [editor, setEditor] = useState<EditorState | null>(null);

  const invalidate = useCallback(() => setDataEpoch((n) => n + 1), []);

  const afterWrite = useCallback(async () => {
    invalidate();
    bootAfterWrite();
  }, [invalidate, bootAfterWrite]);

  // 别的进程/页面写入 → SSE → 数据纪元自增，各子页重新拉取
  useLiveTopic('store', invalidate);
  useLiveTopic('settings', invalidate);

  const toggleSel = useCallback((name: string) => {
    setSelNamesState((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name],
    );
  }, []);

  const setSelNames = useCallback((updater: string[] | ((cur: string[]) => string[])) => {
    setSelNamesState((cur) => (typeof updater === 'function' ? updater(cur) : updater));
  }, []);

  const clearSel = useCallback(() => setSelNamesState([]), []);

  const dropSel = useCallback((names: string[]) => {
    const gone = new Set(names || []);
    if (!gone.size) return;
    setSelNamesState((cur) => {
      const next = cur.filter((n) => !gone.has(n));
      return next.length === cur.length ? cur : next;
    });
  }, []);

  const openEditor = useCallback((state: EditorState) => setEditor(state), []);
  const closeEditor = useCallback(() => setEditor(null), []);

  const sel = useMemo(() => new Set(selNames), [selNames]);

  const value = useMemo<SkillsCtxValue>(
    () => ({
      sel,
      selNames,
      toggleSel,
      setSelNames,
      clearSel,
      dropSel,
      dataEpoch,
      invalidate,
      afterWrite,
      editor,
      openEditor,
      closeEditor,
    }),
    [sel, selNames, toggleSel, setSelNames, clearSel, dropSel, dataEpoch, invalidate, afterWrite, editor, openEditor, closeEditor],
  );

  return <SkillsCtx.Provider value={value}>{children}</SkillsCtx.Provider>;
}

export function useSkillsCtx(): SkillsCtxValue {
  const ctx = useContext(SkillsCtx);
  if (!ctx) throw new Error('useSkillsCtx 必须在 SkillsProvider 内使用');
  return ctx;
}

/** 订阅源 + 平台维度的一份数据（总览 / 平台子页 / 订阅源子页共用）。 */
export function useSkillsData({ platform, source }: { platform?: string; source?: string } = {}) {
  const { dataEpoch } = useSkillsCtx();
  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (platform) qs.set('platform', platform);
    if (source) qs.set('source', source);
    const q = qs.toString();
    return await api<any>('/api/skills' + (q ? '?' + q : '')).catch(() => null);
  }, [platform, source]);
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    load().then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [load, dataEpoch]);
  return { data, reload: load };
}

/** 当前项目目录里的 skill（扫全部适配器项目级目录）。 */
export function useProjectSkills() {
  const { dataEpoch } = useSkillsCtx();
  const load = useCallback(async () => {
    return await api<any>('/api/skills/project-skills').catch(() => null);
  }, []);
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    load().then((d) => {
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [load, dataEpoch]);
  return { data, reload: load };
}
