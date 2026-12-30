import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Project } from '../types';
import type { WorkspaceHistoryState } from './workspaceDrawingPatch';
import { collectTrashEntries, getVisibleTrash, parseTrash, pruneTrash, type TrashEntry } from './trash';

const TRASH_STORAGE_KEY = 'supercanvas-trash-v1';
const TOAST_MS = 8000;

export interface DeletionToast {
  ids: string[];
  name: string;
  count: number;
}

function readTrash(): TrashEntry[] {
  try {
    const raw = window.electronAPI?.loadTrash
      ? window.electronAPI.loadTrash()
      : JSON.parse(window.localStorage.getItem(TRASH_STORAGE_KEY) ?? '[]');
    return pruneTrash(parseTrash(raw), Date.now());
  } catch (err) {
    console.error('[回收站] 读取失败:', err);
    return [];
  }
}

function writeTrash(entries: TrashEntry[]): boolean {
  try {
    if (window.electronAPI?.saveTrash) return window.electronAPI.saveTrash(entries);
    window.localStorage.setItem(TRASH_STORAGE_KEY, JSON.stringify(entries));
    return true;
  } catch (err) {
    console.error('[回收站] 保存失败:', err);
    return false;
  }
}

/** 监听工作区变化，把被删除的文件夹与项目收进回收站 */
export function useTrash(state: WorkspaceHistoryState, isReady: boolean, onSaveFailed: () => void) {
  const [entries, setEntries] = useState<TrashEntry[]>(readTrash);
  const entriesRef = useRef(entries);
  const [toast, setToast] = useState<DeletionToast | null>(null);
  const previousRef = useRef<{ projects: Project[]; futureLength: number } | null>(null);

  const commit = useCallback((next: TrashEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
    if (!writeTrash(next)) onSaveFailed();
  }, [onSaveFailed]);

  useEffect(() => {
    if (!isReady) return;
    const previous = previousRef.current;
    previousRef.current = { projects: state.projects, futureLength: state.future.length };
    // 撤销“新建”也会让文件夹消失，但可以重做，不算删除
    if (!previous || state.future.length > previous.futureLength) return;
    const removed = collectTrashEntries(previous.projects, state.projects, Date.now(), () => crypto.randomUUID());
    if (removed.length === 0) return;
    commit(pruneTrash([...removed, ...entriesRef.current], Date.now()));
    setToast({ ids: removed.map(entry => entry.id), name: removed[0].name, count: removed.length });
  }, [state, isReady, commit]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const removeEntries = useCallback((ids: string[]) => {
    const removing = new Set(ids);
    commit(entriesRef.current.filter(entry => !removing.has(entry.id)));
  }, [commit]);

  const visibleTrash = useMemo(() => getVisibleTrash(entries, state.projects), [entries, state.projects]);
  // Ctrl+Z 已经找回时，提示条随之消失
  const visibleToast = toast && visibleTrash.some(entry => toast.ids.includes(entry.id)) ? toast : null;

  return { entriesRef, visibleTrash, toast: visibleToast, dismissToast: useCallback(() => setToast(null), []), removeEntries };
}
