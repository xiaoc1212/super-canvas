import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { INITIAL_DATA } from '../constants';
import { Project, ProjectGroup, SecretItem, WorkspaceNodeType, getWorkspaceGroupTypes, isSidebarTodo, normalizeCanvasFrames, normalizeProjectData, normalizeSecretItem } from '../types';
import { FOLDER_ICON_SIZE, placeNewCanvasItems, type CanvasPlacementOptions } from '../boardLayout';
import { moveCanvasFrame, syncCanvasFramesAfterItemMove } from '../utils/canvasFrames';
import {
  applyDrawingGroupPatch,
  commitHistoryState,
  isDrawingOnlyGroupPatch,
  redoHistoryState,
  undoHistoryState,
  type WorkspaceHistoryState,
} from './workspaceDrawingPatch';
import { applyDrafts, subscribeDrafts, subscribeOrphanDrafts } from './drafts';
import { registerFlush } from './flushWorkspace';
import { restoreTrashEntry, takeTrashedGroups, type TrashEntry } from './trash';
import { useTrash } from './useTrash';
import { describeHistoryChange, type HistoryChange } from './historyDescription';
import { readLastBoard, rememberBoard } from './lastBoard';
import { prepareGroupsForAppend, prepareProjectForImport } from './projectImport';
import type { WorkspaceBackup, WorkspaceDamage } from '../components/workspace/BackupDialog';

const LOCAL_STORAGE_KEY = 'config-vault-data-v1';
const LEGACY_UNDO_LIMIT_STORAGE_KEY = 'supercanvas-undo-limit';
const UNDO_LIMIT_STORAGE_KEY = 'supercanvas-undo-steps';
const LEGACY_DEFAULT_UNDO_LIMIT = 10;
const DEFAULT_UNDO_LIMIT = 50;
const MAX_UNDO_LIMIT = 200;

const SAVE_DELAY_MS = 500;
// 连续输入时最多隔这么久也要落盘一次
const SAVE_MAX_WAIT_MS = 3000;

type LoadResult =
  | { status: 'ok'; data: Project[] }
  | { status: 'missing' }
  | ({ status: 'damaged' } & WorkspaceDamage);

export interface UpdateStatus {
  version: string;
  notes: string[];
  /** 需要重启软件，而不只是刷新界面 */
  restart: boolean;
}

interface ElectronAPI {
  loadUserData: () => Promise<LoadResult>;
  saveUserData: (data: any) => Promise<boolean>;
  saveUserDataSync?: (data: any) => boolean;
  listBackups?: () => Promise<WorkspaceBackup[]>;
  restoreBackup?: (name: string) => Promise<void>;
  startFresh?: () => Promise<void>;
  openDataFolder?: () => Promise<string>;
  loadTrash?: () => unknown;
  saveTrash?: (entries: TrashEntry[]) => boolean;
  saveImageAsset?: (dataUrl: string) => Promise<string>;
  loadSettings: () => Promise<any>;
  saveSettings: (settings: any) => Promise<boolean>;
  getDataPath: () => Promise<string>;
  openExternal: (url: string) => Promise<void>;
  fetchLinkMetadata?: (url: string) => Promise<{ ok: boolean; title?: string; description?: string; thumbnailUrl?: string; blocked?: boolean; error?: string }>;
  getLinkPreview?: (url: string, force?: boolean) => Promise<{ ok: boolean; title?: string; description?: string; thumbnailUrl?: string; blocked?: boolean; error?: string }>;
  getPreviewImage?: (imageUrl: string, pageUrl: string, force?: boolean) => Promise<string | null>;
  getSiteIcon?: (url: string) => Promise<string | null>;
  getUpdateStatus?: () => Promise<UpdateStatus | null>;
  applyUpdate?: () => Promise<boolean>;
  onUpdateStatus?: (handler: (status: UpdateStatus | null) => void) => () => void;
  onHarnessRequest?: (handler: (req: { requestId: string; command: string; payload?: any }) => void) => () => void;
  sendHarnessResponse?: (res: { requestId: string; result?: any; error?: string }) => void;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

const isElectron = () => typeof window !== 'undefined' && !!window.electronAPI?.isElectron;

function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`[Storage] localStorage 写入失败 (${key}):`, err);
    return false;
  }
}

/** 界面热更新时可能仍连着旧版主进程，它直接返回数组或空值 */
function toLoadResult(raw: unknown): LoadResult {
  if (Array.isArray(raw)) return { status: 'ok', data: raw };
  if (raw && typeof raw === 'object' && 'status' in raw) return raw as LoadResult;
  return { status: 'missing' };
}

/** 文件夹卡片指向的画板不存在时：剪切过的取回原内容，否则新建空画板 */
function createLinkedGroups(trash: TrashEntry[], linkedId: string, name: string, parentId: string): ProjectGroup[] {
  return takeTrashedGroups(trash, linkedId, parentId) ?? [{
    id: linkedId,
    name,
    parentId,
    nodeType: 'canvas',
    groupType: 'project',
    checked: false,
    items: [],
  }];
}

function syncSettingsToElectron(partial: Record<string, any>): void {
  if (!isElectron() || !window.electronAPI?.loadSettings || !window.electronAPI?.saveSettings) return;
  window.electronAPI
    .loadSettings()
    .then((existing: any) => {
      const base = existing && typeof existing === 'object' ? existing : {};
      return window.electronAPI!.saveSettings({ ...base, ...partial });
    })
    .catch((err: any) => {
      console.warn('[Electron] 同步设置失败:', err);
    });
}

function collectGroupAndDescendantIds(groups: ProjectGroup[], groupId: string): Set<string> {
  const childrenMap = new Map<string, string[]>();
  groups.forEach(group => {
    if (!group.parentId) return;
    if (!childrenMap.has(group.parentId)) childrenMap.set(group.parentId, []);
    childrenMap.get(group.parentId)!.push(group.id);
  });

  const idsToDelete = new Set<string>();
  const collect = (id: string) => {
    if (idsToDelete.has(id)) return;
    idsToDelete.add(id);
    (childrenMap.get(id) || []).forEach(collect);
  };
  collect(groupId);
  return idsToDelete;
}

function loadInitialProjects(): Project[] {
  const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
  if (saved && saved !== 'undefined' && saved !== 'null') {
    try {
      return normalizeProjectData(JSON.parse(saved));
    } catch (e) {
      console.error('Failed to parse saved data', e);
      return normalizeProjectData(INITIAL_DATA);
    }
  }
  return normalizeProjectData(INITIAL_DATA);
}

/** 旧版会自动写入默认的 10 步，无法与主动设置区分，因此只沿用其他取值 */
function resolveUndoLimit(current: unknown, legacy: unknown): number {
  for (const [value, ignored] of [[current, null], [legacy, LEGACY_DEFAULT_UNDO_LIMIT]]) {
    const parsed = Number(value ?? NaN);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed !== ignored) return Math.min(parsed, MAX_UNDO_LIMIT);
  }
  return DEFAULT_UNDO_LIMIT;
}

function loadUndoLimit(): number {
  return resolveUndoLimit(
    window.localStorage.getItem(UNDO_LIMIT_STORAGE_KEY),
    window.localStorage.getItem(LEGACY_UNDO_LIMIT_STORAGE_KEY)
  );
}

export function useProjectWorkspace() {
  const [workspaceState, setWorkspaceState] = useState<WorkspaceHistoryState>(() => ({
    projects: loadInitialProjects(),
    history: [],
    future: [],
  }));
  const { projects } = workspaceState;
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => readLastBoard().projectId);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [historyNotice, setHistoryNotice] = useState<(HistoryChange & { action: '撤销' | '重做' }) | null>(null);
  const [undoLimit, setUndoLimit] = useState(loadUndoLimit);
  const [damage, setDamage] = useState<WorkspaceDamage | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  const undoLimitRef = useRef(undoLimit);
  undoLimitRef.current = undoLimit;

  const setProjectsRaw = useCallback((valOrFunc: SetStateAction<Project[]>) => {
    setWorkspaceState(prev => {
      const next = typeof valOrFunc === 'function' ? valOrFunc(prev.projects) : valOrFunc;
      if (next === prev.projects) return prev;
      return { ...prev, projects: next };
    });
  }, []);

  // 同一次操作里的连续提交（如同时移动卡片和手绘）只算一步撤销
  const batchRef = useRef({ id: 0, open: false });

  const setProjects = useCallback((valOrFunc: SetStateAction<Project[]>) => {
    if (!batchRef.current.open) {
      batchRef.current = { id: batchRef.current.id + 1, open: true };
      queueMicrotask(() => { batchRef.current = { ...batchRef.current, open: false }; });
    }
    const batch = batchRef.current.id;
    setWorkspaceState(prev => {
      const next = typeof valOrFunc === 'function' ? valOrFunc(prev.projects) : valOrFunc;
      return commitHistoryState(prev, next, undoLimitRef.current, batch);
    });
  }, []);

  const electronInitDone = useRef(false);
  const electronReadyToSave = useRef(!isElectron());
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(() => !isElectron());
  useEffect(() => {
    if (!isElectron() || electronInitDone.current) return;
    electronInitDone.current = true;

    Promise.all([
      window.electronAPI!.loadUserData().catch((err: any) => {
        console.error('[Electron] 数据加载失败:', err);
        return { status: 'damaged', error: err?.message || '读取失败', preservedPath: null };
      }),
      window.electronAPI!.loadSettings().catch((err: any) => {
        console.error('[Electron] 设置加载失败:', err);
        return null;
      }),
    ]).then(([rawResult, settings]) => {
      if (settings && typeof settings === 'object') {
        setUndoLimit(resolveUndoLimit(settings.undoSteps, settings.undoLimit));
      }

      const result = toLoadResult(rawResult);
      if (result.status === 'damaged') {
        // 保持“未就绪”，此后不会有任何自动保存
        setDamage({ error: result.error, preservedPath: result.preservedPath });
        return;
      }
      if (result.status === 'ok') {
        setProjectsRaw(normalizeProjectData(result.data));
      }

      electronReadyToSave.current = true;
      setIsWorkspaceReady(true);
    });
  }, [setProjectsRaw]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        document.dispatchEvent(new Event(e.shiftKey ? 'app-redo' : 'app-undo'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        document.dispatchEvent(new Event('app-redo'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeGroupIdRef = useRef(activeGroupId);
  activeGroupIdRef.current = activeGroupId;
  const workspaceStateRef = useRef(workspaceState);
  workspaceStateRef.current = workspaceState;

  /** 改动不在当前画板时给出提示，否则看起来像没有反应 */
  const travelHistory = useCallback((action: '撤销' | '重做', travel: (state: WorkspaceHistoryState) => WorkspaceHistoryState) => {
    const current = workspaceStateRef.current;
    const next = travel(current);
    if (next === current) return;
    workspaceStateRef.current = next;
    setWorkspaceState(prev => prev === current ? next : travel(prev));
    const change = describeHistoryChange(current.projects, next.projects);
    setHistoryNotice(change && change.groupId !== activeGroupIdRef.current ? { ...change, action } : null);
  }, []);

  const undo = useCallback(() => {
    travelHistory('撤销', undoHistoryState);
  }, [travelHistory]);

  const redo = useCallback(() => {
    travelHistory('重做', state => redoHistoryState(state, undoLimitRef.current));
  }, [travelHistory]);

  useEffect(() => {
    if (!historyNotice) return;
    const timer = setTimeout(() => setHistoryNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [historyNotice]);

  useEffect(() => {
    document.addEventListener('app-undo', undo);
    document.addEventListener('app-redo', redo);
    return () => {
      document.removeEventListener('app-undo', undo);
      document.removeEventListener('app-redo', redo);
    };
  }, [undo, redo]);

  useEffect(() => {
    safeSetLocalStorage(UNDO_LIMIT_STORAGE_KEY, String(undoLimit));
    if (electronReadyToSave.current) {
      syncSettingsToElectron({ undoSteps: undoLimit });
    }
  }, [undoLimit]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSinceRef = useRef<number | null>(null);
  const savesInFlightRef = useRef(0);
  const latestProjectsRef = useRef(projects);
  latestProjectsRef.current = projects;

  const persist = useCallback(async () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (pendingSinceRef.current === null) return true;
    pendingSinceRef.current = null;
    const payload = applyDrafts(latestProjectsRef.current);
    let saved = false;
    if (isElectron()) {
      savesInFlightRef.current++;
      try {
        saved = await window.electronAPI!.saveUserData(payload);
      } catch (err) {
        console.error('[Electron] 数据保存失败:', err);
      } finally {
        savesInFlightRef.current--;
      }
    } else {
      saved = safeSetLocalStorage(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    }
    if (!saved) pendingSinceRef.current ??= Date.now();
    setSaveFailed(!saved);
    return saved;
  }, []);

  const scheduleSave = useCallback(() => {
    if (!electronReadyToSave.current) return;
    const now = Date.now();
    pendingSinceRef.current ??= now;
    const wait = Math.max(0, Math.min(SAVE_DELAY_MS, pendingSinceRef.current + SAVE_MAX_WAIT_MS - now));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(persist, wait);
  }, [persist]);

  const retrySave = useCallback(() => {
    pendingSinceRef.current ??= Date.now();
    void persist();
  }, [persist]);

  useEffect(() => registerFlush(async () => {
    if (!electronReadyToSave.current) return false;
    pendingSinceRef.current ??= Date.now();
    return persist();
  }), [persist]);

  useEffect(() => { scheduleSave(); }, [projects, isWorkspaceReady, scheduleSave]);

  // 编辑框里尚未提交的内容也参与自动保存
  useEffect(() => subscribeDrafts(scheduleSave), [scheduleSave]);
  useEffect(() => subscribeOrphanDrafts((itemId, patch) => {
    setProjects(prev => applyDrafts(prev, new Map([[itemId, patch]])));
  }), [setProjects]);

  // 窗口关闭前立即兜底刷盘，包含防抖等待中、写入中以及编辑框里的内容
  useEffect(() => {
    const flushPendingSave = () => {
      if (!electronReadyToSave.current) return;
      if (pendingSinceRef.current === null && savesInFlightRef.current === 0) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      pendingSinceRef.current = null;
      const payload = applyDrafts(latestProjectsRef.current);
      if (!isElectron()) {
        safeSetLocalStorage(LOCAL_STORAGE_KEY, JSON.stringify(payload));
      } else if (window.electronAPI?.saveUserDataSync) {
        window.electronAPI.saveUserDataSync(payload);
      } else {
        window.electronAPI?.saveUserData(payload);
      }
    };
    window.addEventListener('beforeunload', flushPendingSave);
    return () => window.removeEventListener('beforeunload', flushPendingSave);
  }, []);

  const reportSaveFailure = useCallback(() => setSaveFailed(true), []);
  const {
    entriesRef: trashEntriesRef,
    visibleTrash,
    toast: deletionToast,
    dismissToast: dismissDeletionToast,
    removeEntries: deleteFromTrash,
  } = useTrash(workspaceState, isWorkspaceReady, reportSaveFailure);

  useEffect(() => {
    if (!isWorkspaceReady) return;
    if (projects.length > 0 && !projects.some(p => p.id === activeProjectId)) {
      setActiveProjectId(projects[0].id);
    }
  }, [projects, activeProjectId, isWorkspaceReady]);

  useEffect(() => {
    if (!isWorkspaceReady) return;
    const activeProj = projects.find(p => p.id === activeProjectId);
    if (activeProj && activeProj.groups.length > 0) {
      const activeGroupExists = activeGroupId
        ? activeProj.groups.some(group => group.id === activeGroupId)
        : false;
      if (!activeGroupExists) {
        const lastBoardId = readLastBoard().boards[activeProj.id];
        const target = activeProj.groups.find(group => group.id === lastBoardId)
          ?? activeProj.groups.find(group => !group.parentId)
          ?? activeProj.groups[0];
        setActiveGroupId(target.id);
      } else if (activeGroupId) {
        rememberBoard(activeProj.id, activeGroupId);
      }
    } else if (activeProj && activeProj.groups.length === 0) {
      setActiveGroupId(null);
    }
  }, [activeProjectId, activeGroupId, projects, isWorkspaceReady]);

  const addProject = useCallback((name: string) => {
    const rootTaskId = crypto.randomUUID();
    const newProject: Project = {
      id: crypto.randomUUID(),
      name,
      icon: 'Box',
      checked: false,
      groups: [{ id: rootTaskId, name: '任务总览', checked: false, items: [] }]
    };
    setProjects(prev => [...prev, newProject]);
    setActiveProjectId(newProject.id);
    setActiveGroupId(rootTaskId);
    return newProject.id;
  }, [setProjects]);

  const importProject = useCallback((incoming: Project, options?: { open?: boolean }) => {
    const prepared = prepareProjectForImport(projects, incoming);
    const firstRoot = prepared.groups.find(group => !group.parentId) ?? prepared.groups[0] ?? null;
    setProjects(prev => [...prev, prepareProjectForImport(prev, prepared)]);
    if (options?.open !== false) {
      setActiveProjectId(prepared.id);
      setActiveGroupId(firstRoot?.id ?? null);
    }
    return { projectId: prepared.id, boardId: firstRoot?.id ?? null };
  }, [projects, setProjects]);

  const appendBoards = useCallback((incomingGroups: ProjectGroup[], options?: { projectId?: string; open?: boolean }) => {
    const targetProjectId = options?.projectId || activeProjectId;
    if (!targetProjectId || !projects.some(p => p.id === targetProjectId)) return null;
    const { groups: prepared, rootBoardId } = prepareGroupsForAppend(projects, incomingGroups);
    if (prepared.length === 0) return { projectId: targetProjectId, boardId: null, addedCount: 0 };
    setProjects(prev => prev.map(p => {
      if (p.id !== targetProjectId) return p;
      const safeBatch = prepareGroupsForAppend(prev, prepared).groups;
      return { ...p, groups: [...p.groups, ...safeBatch] };
    }));
    if (options?.open !== false && rootBoardId) {
      setActiveProjectId(targetProjectId);
      setActiveGroupId(rootBoardId);
    }
    return { projectId: targetProjectId, boardId: rootBoardId, addedCount: prepared.length };
  }, [activeProjectId, projects, setProjects]);

  const deleteProject = useCallback((id: string) => {
    setProjects(prev => prev.filter(p => p.id !== id));
    if (activeProjectId === id) {
      setActiveProjectId(null);
      setActiveGroupId(null);
    }
  }, [activeProjectId, setProjects]);

  const updateProject = useCallback((id: string, name: string) => {
    setProjects(prev => prev.map(p => p.id === id ? { ...p, name } : p));
  }, [setProjects]);

  const toggleProjectChecked = useCallback((id: string, checked: boolean) => {
    setProjects(prev => prev.map(p => p.id === id ? { ...p, checked } : p));
  }, [setProjects]);

  const addGroup = useCallback((
    projectId: string,
    name: string,
    parentId?: string,
    nodeType: WorkspaceNodeType = 'canvas',
    options?: {
      stayInCurrent?: boolean;
      position?: { x: number; y: number };
      startDate?: string;
      dueDate?: string;
      description?: string;
      groupType?: ProjectGroup['groupType'];
    }
  ) => {
    const newId = crypto.randomUUID();
    const newGroup: ProjectGroup = {
      id: newId,
      name,
      parentId,
      nodeType,
      groupType: options?.groupType ?? 'project',
      checked: false,
      items: [],
      startDate: options?.startDate,
      dueDate: options?.dueDate,
      description: options?.description,
    };
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        if (newGroup.groupType === 'todo') {
          return normalizeProjectData([{ ...p, groups: [...p.groups, newGroup] }])[0];
        }
        const updatedGroups = p.groups.map(g => {
          if (parentId && g.id === parentId) {
            const boardCard: SecretItem = {
              id: `board-card-${newId}`,
              type: 'board',
              label: name,
              value: '',
              linkedGroupId: newId,
              x: options?.position?.x,
              y: options?.position?.y,
              width: FOLDER_ICON_SIZE.w,
              height: FOLDER_ICON_SIZE.h,
            };
            return { ...g, items: [...g.items, ...placeNewCanvasItems([boardCard], g.items)] };
          }
          return g;
        });
        return { ...p, groups: [...updatedGroups, newGroup] };
      }
      return p;
    }));
    setActiveProjectId(projectId);
    if (!options?.stayInCurrent) {
      setActiveGroupId(newGroup.id);
    }
    return newId;
  }, [setProjects]);

  const deleteGroup = useCallback((projectId: string, groupId: string) => {
    const sourceProject = projects.find(p => p.id === projectId);
    if (!sourceProject) return;

    const idsToDelete = collectGroupAndDescendantIds(sourceProject.groups, groupId);

    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        return normalizeProjectData([{
          ...p,
          groups: p.groups
            .filter(g => !idsToDelete.has(g.id))
            .map(g => ({
              ...g,
              items: g.items.filter(i => !(i.type === 'board' && i.linkedGroupId && idsToDelete.has(i.linkedGroupId))),
            })),
        }])[0];
      }
      return p;
    }));
    if (activeGroupId && idsToDelete.has(activeGroupId)) setActiveGroupId(null);
  }, [activeGroupId, projects, setProjects]);

  const restoreFromTrash = useCallback((ids: string[]) => {
    const targets = trashEntriesRef.current.filter(entry => ids.includes(entry.id));
    if (targets.length === 0) return;
    setProjects(prev => normalizeProjectData(
      targets.reduce((current, entry) => restoreTrashEntry(current, entry, activeProjectId), prev)
    ));
  }, [activeProjectId, setProjects, trashEntriesRef]);

  const updateGroup = useCallback((projectId: string, groupId: string, name: string) => {
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        return {
          ...p,
          groups: p.groups.map(g => {
            const updatedName = g.id === groupId ? name : g.name;
            const hasLinkedCard = g.items.some(i => i.type === 'board' && i.linkedGroupId === groupId);
            const updatedItems = hasLinkedCard
              ? g.items.map(i => (i.type === 'board' && i.linkedGroupId === groupId ? { ...i, label: name } : i))
              : g.items;
            if (g.id === groupId || hasLinkedCard) {
              return { ...g, name: updatedName, items: updatedItems };
            }
            return g;
          }),
        };
      }
      return p;
    }));
  }, [setProjects]);

  const updateGroupProps = useCallback((projectId: string, groupId: string, props: Partial<ProjectGroup>) => {
    setProjects(prev => {
      if (isDrawingOnlyGroupPatch(props)) {
        let changed = false;
        const next = prev.map(p => {
          if (p.id !== projectId) return p;
          const patched = applyDrawingGroupPatch(p, groupId, props);
          if (patched !== p) changed = true;
          return patched;
        });
        return changed ? next : prev;
      }

      return prev.map(p => {
        if (p.id === projectId) {
          if ('canvasFrames' in props && Object.keys(props).length === 1) {
            return { ...p, groups: p.groups.map(g => g.id === groupId ? { ...g, canvasFrames: normalizeCanvasFrames(props.canvasFrames, g.items) } : g) };
          }
          const effectiveType = props.groupType === 'project' ? getWorkspaceGroupTypes(p.groups).get(groupId) : undefined;
          const updatedProject = {
            ...p,
            groups: p.groups.map(g => g.id === groupId ? {
              ...g,
              ...props,
              ...(props.groupType === 'project' && isSidebarTodo(g, effectiveType) ? { keepInTodoList: true } : {}),
            } : g),
          };
          return normalizeProjectData([updatedProject])[0];
        }
        return p;
      });
    });
  }, [setProjects]);

  const moveFrame = useCallback((projectId: string, groupId: string, frameId: string, dx: number, dy: number) => {
    setProjects(prev => prev.map(project => project.id === projectId ? {
      ...project,
      groups: project.groups.map(group => group.id === groupId ? moveCanvasFrame(group, frameId, dx, dy) : group),
    } : project));
  }, [setProjects]);

  const toggleGroupChecked = useCallback((projectId: string, groupId: string, checked: boolean) => {
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        return {
          ...p,
          groups: p.groups.map(g => g.id === groupId ? { ...g, checked } : g)
        };
      }
      return p;
    }));
  }, [setProjects]);

  const moveGroup = useCallback((projectId: string, groupId: string, targetGroupId: string | null, position: 'before' | 'after' | 'child') => {
    if (groupId === targetGroupId) return;
    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;

      if (targetGroupId && position === 'child') {
        const descendants = collectGroupAndDescendantIds(p.groups, groupId);
        if (descendants.has(targetGroupId)) return p;
      }

      const movedGroup = p.groups.find(g => g.id === groupId);
      if (!movedGroup) return p;
      const oldParentId = movedGroup.parentId;

      let groups = p.groups.filter(g => g.id !== groupId);
      let newParentId: string | undefined;

      if (position === 'child') {
        newParentId = targetGroupId || undefined;
        const updatedGroup = { ...movedGroup, parentId: newParentId };
        groups = [...groups, updatedGroup];
      } else {
        const targetGroup = targetGroupId ? groups.find(g => g.id === targetGroupId) : null;
        newParentId = targetGroup?.parentId;
        const updatedGroup = { ...movedGroup, parentId: newParentId };

        if (!targetGroupId) {
          groups = [...groups, updatedGroup];
        } else {
          const targetIndex = groups.findIndex(g => g.id === targetGroupId);
          const insertIndex = position === 'before' ? targetIndex : targetIndex + 1;
          groups = [...groups.slice(0, insertIndex), updatedGroup, ...groups.slice(insertIndex)];
        }
      }

      // 如果父节点发生变化，从旧父节点移除关联的 board 卡片，并由 normalizeProjectData 同步到新父节点
      if (oldParentId !== newParentId && oldParentId) {
        groups = groups.map(g =>
          g.id === oldParentId
            ? { ...g, items: g.items.filter(i => !(i.type === 'board' && i.linkedGroupId === groupId)) }
            : g
        );
      }

      return normalizeProjectData([{ ...p, groups }])[0];
    }));
  }, [setProjects]);

  const addItem = useCallback((item: SecretItem, options?: CanvasPlacementOptions) => {
    if (!activeProjectId || !activeGroupId || item.sidebarTodoList) return;
    const normalizedItem = normalizeSecretItem(item);
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        let finalItem = normalizedItem;
        let newChildGroups: ProjectGroup[] = [];

        if (finalItem.type === 'board') {
          const existingLinked = finalItem.linkedGroupId
            ? p.groups.find(g => g.id === finalItem.linkedGroupId)
            : undefined;
          if (!existingLinked) {
            const linkedId = finalItem.linkedGroupId || crypto.randomUUID();
            const boardName = (finalItem.label || finalItem.value || '新子画板').trim() || '新子画板';
            finalItem = {
              ...finalItem,
              label: boardName,
              linkedGroupId: linkedId,
            };
            newChildGroups = createLinkedGroups(trashEntriesRef.current, linkedId, boardName, activeGroupId);
          }
        }

        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            return { ...g, items: [...g.items, ...placeNewCanvasItems([finalItem], g.items, options)] };
          }
          return g;
        });
        return {
          ...p,
          groups: newChildGroups.length > 0 ? [...updatedGroups, ...newChildGroups] : updatedGroups,
        };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const deleteItem = useCallback((itemId: string) => {
    if (!activeProjectId || !activeGroupId) return;
    const removed = workspaceStateRef.current.projects.find(p => p.id === activeProjectId)
      ?.groups.find(g => g.id === activeGroupId)?.items.find(i => i.id === itemId);
    // Empty placement cancelled with Escape must never reappear as invisible text.
    const commit = removed?.type === 'caption' && !removed.value ? setProjectsRaw : setProjects;
    commit(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        let linkedGroupIdsToDelete = new Set<string>();
        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            if (g.items.some(i => i.id === itemId && i.sidebarTodoList)) return g;
            const idsToDelete = new Set<string>();
            const childrenMap = new Map<string, string[]>();
            g.items.forEach(i => {
              if (i.parentId) {
                const arr = childrenMap.get(i.parentId) || [];
                arr.push(i.id);
                if (!childrenMap.has(i.parentId)) {
                  childrenMap.set(i.parentId, arr);
                }
              }
            });
            const collectDescendants = (parentId: string) => {
              idsToDelete.add(parentId);
              const children = childrenMap.get(parentId) || [];
              children.forEach(childId => {
                if (!idsToDelete.has(childId)) {
                  collectDescendants(childId);
                }
              });
            };
            collectDescendants(itemId);
            g.items.forEach(i => {
              if (idsToDelete.has(i.id) && i.type === 'board' && i.linkedGroupId) {
                const groupDescendants = collectGroupAndDescendantIds(p.groups, i.linkedGroupId);
                groupDescendants.forEach(gid => linkedGroupIdsToDelete.add(gid));
              }
            });
            const items = g.items.filter(i => !idsToDelete.has(i.id));
            return { ...g, items, canvasFrames: normalizeCanvasFrames(g.canvasFrames, items) };
          }
          return g;
        });
        const finalGroups = linkedGroupIdsToDelete.size > 0
          ? updatedGroups.filter(g => !linkedGroupIdsToDelete.has(g.id))
          : updatedGroups;
        return { ...p, groups: finalGroups };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const updateItem = useCallback((itemId: string, updates: Partial<SecretItem>) => {
    if (!activeProjectId || !activeGroupId) return;
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        let linkedGroupToRename: { id: string; name: string } | null = null;
        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            const newItems = g.items.map(i => {
              if (i.id === itemId) {
                const next = { ...i, ...updates };
                if (next.type === 'board' && next.linkedGroupId && typeof updates.label === 'string' && updates.label.trim()) {
                  linkedGroupToRename = { id: next.linkedGroupId, name: updates.label.trim() };
                }
                return next;
              }
              return i;
            });
            return { ...g, items: newItems };
          }
          return g;
        });
        const finalGroups = linkedGroupToRename
          ? updatedGroups.map(g => (g.id === linkedGroupToRename!.id ? { ...g, name: linkedGroupToRename!.name } : g))
          : updatedGroups;
        return { ...p, groups: finalGroups };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  /** 静默更新卡片元数据（如异步链接预览回填），不压入 Ctrl+Z 撤销栈 */
  const updateItemSilent = useCallback((itemId: string, updates: Partial<SecretItem>) => {
    if (!activeProjectId || !activeGroupId) return;
    setProjectsRaw(prev => prev.map(p => {
      if (p.id !== activeProjectId) return p;
      return {
        ...p,
        groups: p.groups.map(g => {
          if (g.id !== activeGroupId) return g;
          return {
            ...g,
            items: g.items.map(i => (i.id === itemId ? { ...i, ...updates } : i)),
          };
        }),
      };
    }));
  }, [activeProjectId, activeGroupId, setProjectsRaw]);

  const updateItems = useCallback((updatesList: { id: string, updates: Partial<SecretItem> }[]) => {
    if (!activeProjectId || !activeGroupId || updatesList.length === 0) return;
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            const updatesMap = new Map(updatesList.map(u => [u.id, u.updates]));
            const movedIds = new Set<string>();
            updatesList.forEach(u => {
              if (u.updates.x !== undefined || u.updates.y !== undefined || u.updates.width !== undefined || u.updates.height !== undefined) {
                movedIds.add(u.id);
              }
            });
            const newItems = g.items.map(i => updatesMap.has(i.id) ? { ...i, ...updatesMap.get(i.id) } : i);
            const nextFrames = syncCanvasFramesAfterItemMove(g.canvasFrames, newItems, movedIds);
            return nextFrames === g.canvasFrames ? { ...g, items: newItems } : { ...g, items: newItems, canvasFrames: nextFrames };
          }
          return g;
        });
        return { ...p, groups: updatedGroups };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  /** 原子批量增删改卡片（合并为单步 Ctrl+Z 撤销栈，供思维导图新增/重排/删除收拢等复合操作使用） */
  const mutateItems = useCallback((
    mutation: {
      add?: SecretItem[];
      updates?: { id: string; updates: Partial<SecretItem> }[];
      removeIds?: string[];
    },
    addOptions?: CanvasPlacementOptions
  ) => {
    if (!activeProjectId || !activeGroupId) return;
    const hasAdd = Boolean(mutation.add && mutation.add.length > 0);
    const hasUpdates = Boolean(mutation.updates && mutation.updates.length > 0);
    const hasRemove = Boolean(mutation.removeIds && mutation.removeIds.length > 0);
    if (!hasAdd && !hasUpdates && !hasRemove) return;

    setProjects(prev => prev.map(p => {
      if (p.id !== activeProjectId) return p;
      const linkedGroupIdsToDelete = new Set<string>();
      const newChildGroups: ProjectGroup[] = [];
      let linkedGroupToRename: { id: string; name: string } | null = null;

      const updatedGroups = p.groups.map(g => {
        if (g.id !== activeGroupId) return g;
        let nextItems = g.items;

        if (hasRemove) {
          const removeSet = new Set(mutation.removeIds!.filter(id => !g.items.some(i => i.id === id && i.sidebarTodoList)));
          if (removeSet.size > 0) {
            g.items.forEach(i => {
              if (removeSet.has(i.id) && i.type === 'board' && i.linkedGroupId) {
                collectGroupAndDescendantIds(p.groups, i.linkedGroupId).forEach(gid => linkedGroupIdsToDelete.add(gid));
              }
            });
            nextItems = nextItems.filter(i => !removeSet.has(i.id));
          }
        }

        if (hasUpdates) {
          const updatesMap = new Map(mutation.updates!.map(u => [u.id, u.updates]));
          nextItems = nextItems.map(i => {
            const patch = updatesMap.get(i.id);
            if (!patch) return i;
            const next = { ...i, ...patch };
            if (next.type === 'board' && next.linkedGroupId && typeof patch.label === 'string' && patch.label.trim()) {
              linkedGroupToRename = { id: next.linkedGroupId, name: patch.label.trim() };
            }
            return next;
          });
        }

        if (hasAdd) {
          const normalizedAdds = mutation.add!.filter(item => !item.sidebarTodoList).map(normalizeSecretItem);
          const finalAdds = normalizedAdds.map(item => {
            if (item.type === 'board') {
              const existingLinked = item.linkedGroupId
                ? p.groups.find(grp => grp.id === item.linkedGroupId)
                : undefined;
              if (!existingLinked) {
                const linkedId = item.linkedGroupId || crypto.randomUUID();
                const boardName = (item.label || item.value || '新子画板').trim() || '新子画板';
                newChildGroups.push(...createLinkedGroups(trashEntriesRef.current, linkedId, boardName, activeGroupId));
                return { ...item, label: boardName, linkedGroupId: linkedId };
              }
            }
            return item;
          });
          const placed = placeNewCanvasItems(finalAdds, nextItems, addOptions ?? { preservePosition: true });
          nextItems = [...nextItems, ...placed];
        }

        return {
          ...g,
          items: nextItems,
          canvasFrames: hasRemove ? normalizeCanvasFrames(g.canvasFrames, nextItems) : g.canvasFrames,
        };
      });

      let finalGroups = linkedGroupIdsToDelete.size > 0
        ? updatedGroups.filter(g => !linkedGroupIdsToDelete.has(g.id))
        : updatedGroups;
      if (linkedGroupToRename) {
        finalGroups = finalGroups.map(g => (g.id === linkedGroupToRename!.id ? { ...g, name: linkedGroupToRename!.name } : g));
      }
      if (newChildGroups.length > 0) {
        finalGroups = [...finalGroups, ...newChildGroups];
      }
      return { ...p, groups: finalGroups };
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const addItems = useCallback((items: SecretItem[], options?: CanvasPlacementOptions) => {
    if (!activeProjectId || !activeGroupId || items.length === 0) return;
    const normalizedItems = items.filter(item => !item.sidebarTodoList).map(normalizeSecretItem);
    if (normalizedItems.length === 0) return;
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        const newChildGroups: ProjectGroup[] = [];
        const finalItems = normalizedItems.map(item => {
          if (item.type === 'board') {
            const existingLinked = item.linkedGroupId
              ? p.groups.find(g => g.id === item.linkedGroupId)
              : undefined;
            if (!existingLinked) {
              const linkedId = item.linkedGroupId || crypto.randomUUID();
              const boardName = (item.label || item.value || '新子画板').trim() || '新子画板';
              newChildGroups.push(...createLinkedGroups(trashEntriesRef.current, linkedId, boardName, activeGroupId));
              return { ...item, label: boardName, linkedGroupId: linkedId };
            }
          }
          return item;
        });
        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            return { ...g, items: [...g.items, ...placeNewCanvasItems(finalItems, g.items, options)] };
          }
          return g;
        });
        return {
          ...p,
          groups: newChildGroups.length > 0 ? [...updatedGroups, ...newChildGroups] : updatedGroups,
        };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const addGroupForAI = useCallback((
    name: string,
    parentId?: string,
    props?: { startDate?: string; dueDate?: string; description?: string; position?: { x: number; y: number }; stayInCurrent?: boolean }
  ): string => {
    if (!activeProjectId) return '';
    return addGroup(activeProjectId, name, parentId, 'canvas', {
      stayInCurrent: props?.stayInCurrent ?? true,
      position: props?.position,
      startDate: props?.startDate,
      dueDate: props?.dueDate,
      description: props?.description,
    });
  }, [activeProjectId, addGroup]);

  const updateGroupPropsForAI = useCallback((groupId: string, props: Record<string, any>) => {
    if (!activeProjectId) return;
    updateGroupProps(activeProjectId, groupId, props);
  }, [activeProjectId, updateGroupProps]);

  const deleteGroupForAI = useCallback((groupId: string) => {
    if (!activeProjectId) return;
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        const idsToDelete = collectGroupAndDescendantIds(p.groups, groupId);
        return {
          ...p,
          groups: p.groups
            .filter(g => !idsToDelete.has(g.id))
            .map(g => ({
              ...g,
              items: g.items.filter(i => !(i.type === 'board' && i.linkedGroupId && idsToDelete.has(i.linkedGroupId))),
            })),
        };
      }
      return p;
    }));
    if (activeGroupId === groupId) {
      setActiveGroupId(null);
    }
  }, [activeGroupId, activeProjectId, setProjects]);

  const setActiveGroupForAI = useCallback((groupId: string) => {
    setActiveGroupId(groupId);
  }, []);

  const selectProject = useCallback((id: string) => {
    setActiveProjectId(id);
    setActiveGroupId(null);
  }, []);

  const selectGroup = useCallback((projectId: string, groupId: string) => {
    setActiveProjectId(projectId);
    setActiveGroupId(groupId);
  }, []);

  // ── 支持从左侧树直接对指定画板中的卡片进行增、改、删、移 ──
  const addGroupItem = useCallback((projectId: string, groupId: string, item: SecretItem) => {
    if (item.sidebarTodoList) return;
    const normalizedItem = normalizeSecretItem(item);
    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;
      return {
        ...p,
        groups: p.groups.map(g => g.id === groupId ? { ...g, items: [...g.items, ...placeNewCanvasItems([normalizedItem], g.items)] } : g),
      };
    }));
  }, [setProjects]);

  const updateGroupItem = useCallback((projectId: string, groupId: string, itemId: string, updates: Partial<SecretItem>) => {
    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;
      let linkedGroupToRename: { id: string; name: string } | null = null;
      const updatedGroups = p.groups.map(g => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map(i => {
            if (i.id !== itemId) return i;
            const next = { ...i, ...updates };
            if (next.type === 'board' && next.linkedGroupId && typeof updates.label === 'string' && updates.label.trim()) {
              linkedGroupToRename = { id: next.linkedGroupId, name: updates.label.trim() };
            }
            return next;
          }),
        };
      });
      const finalGroups = linkedGroupToRename
        ? updatedGroups.map(g => (g.id === linkedGroupToRename!.id ? { ...g, name: linkedGroupToRename!.name } : g))
        : updatedGroups;
      return { ...p, groups: finalGroups };
    }));
  }, [setProjects]);

  const deleteGroupItem = useCallback((projectId: string, groupId: string, itemId: string) => {
    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;
      const linkedGroupIdsToDelete = new Set<string>();
      const updatedGroups = p.groups.map(g => {
        if (g.id !== groupId) return g;
        if (g.items.some(i => i.id === itemId && i.sidebarTodoList)) return g;
        const idsToDelete = new Set<string>();
        const childrenMap = new Map<string, string[]>();
        g.items.forEach(i => {
          if (i.parentId) {
            const arr = childrenMap.get(i.parentId) || [];
            arr.push(i.id);
            childrenMap.set(i.parentId, arr);
          }
        });
        const collectDescendants = (parentId: string) => {
          idsToDelete.add(parentId);
          (childrenMap.get(parentId) || []).forEach(cid => {
            if (!idsToDelete.has(cid)) collectDescendants(cid);
          });
        };
        collectDescendants(itemId);
        g.items.forEach(i => {
          if (idsToDelete.has(i.id) && i.type === 'board' && i.linkedGroupId) {
            collectGroupAndDescendantIds(p.groups, i.linkedGroupId).forEach(gid => linkedGroupIdsToDelete.add(gid));
          }
        });
        const items = g.items.filter(i => !idsToDelete.has(i.id));
        return { ...g, items, canvasFrames: normalizeCanvasFrames(g.canvasFrames, items) };
      });
      const finalGroups = linkedGroupIdsToDelete.size > 0
        ? updatedGroups.filter(g => !linkedGroupIdsToDelete.has(g.id))
        : updatedGroups;
      return { ...p, groups: finalGroups };
    }));
  }, [setProjects]);

  const moveGroupItems = useCallback((projectId: string, sourceGroupId: string, itemIds: string[], targetGroupId: string): number => {
    if (sourceGroupId === targetGroupId || itemIds.length === 0) return 0;
    const sourceProj = projects.find(p => p.id === projectId);
    const sourceGrp = sourceProj?.groups.find(g => g.id === sourceGroupId);
    const targetGrp = sourceProj?.groups.find(g => g.id === targetGroupId);
    if (!sourceProj || !sourceGrp || !targetGrp) return 0;

    // 过滤掉将子文件夹移入自身或其后代文件夹的循环操作
    const allowedSeedIds = itemIds.filter(id => {
      const card = sourceGrp.items.find(i => i.id === id);
      if (!card || card.sidebarTodoList) return false;
      if (card.type === 'board' && card.linkedGroupId) {
        if (card.linkedGroupId === targetGroupId) return false;
        const descendants = collectGroupAndDescendantIds(sourceProj.groups, card.linkedGroupId);
        if (descendants.has(targetGroupId)) return false;
      }
      return true;
    });

    if (allowedSeedIds.length === 0) return 0;

    setProjects(prev => prev.map(p => {
      if (p.id !== projectId) return p;
      const sGroup = p.groups.find(g => g.id === sourceGroupId);
      const tGroup = p.groups.find(g => g.id === targetGroupId);
      if (!sGroup || !tGroup) return p;
      const promoteTarget = getWorkspaceGroupTypes(p.groups).get(targetGroupId) === 'todo';

      const idsToMove = new Set<string>();
      const childrenMap = new Map<string, string[]>();
      sGroup.items.forEach(i => {
        if (i.parentId) {
          const arr = childrenMap.get(i.parentId) || [];
          arr.push(i.id);
          childrenMap.set(i.parentId, arr);
        }
      });
      const collect = (id: string) => {
        idsToMove.add(id);
        (childrenMap.get(id) || []).forEach(cid => {
          if (!idsToMove.has(cid)) collect(cid);
        });
      };
      allowedSeedIds.forEach(collect);

      const rawMovingItems = sGroup.items.filter(i => idsToMove.has(i.id) && !i.sidebarTodoList);
      if (rawMovingItems.length === 0) return p;

      // 保持多张卡片彼此相对排布，并落位在目标画板中心或已有卡片下方
      let minX = Infinity;
      let minY = Infinity;
      rawMovingItems.forEach(i => {
        const ix = i.x ?? 7280;
        const iy = i.y ?? 7300;
        if (ix < minX) minX = ix;
        if (iy < minY) minY = iy;
      });
      if (!Number.isFinite(minX)) minX = 7280;
      if (!Number.isFinite(minY)) minY = 7300;

      let anchorX = 7200;
      let anchorY = 7260;
      if (tGroup.items.length > 0) {
        let maxBottom = -Infinity;
        tGroup.items.forEach(i => {
          const bottom = (i.y ?? 7260) + (i.height ?? 180);
          if (bottom > maxBottom) maxBottom = bottom;
        });
        if (Number.isFinite(maxBottom)) {
          anchorY = Math.min(14200, Math.round((maxBottom + 40) / 20) * 20);
        }
      }

      const movingItems = rawMovingItems.map(i => ({
        ...i,
        x: Math.max(200, Math.min(14400, anchorX + ((i.x ?? minX) - minX))),
        y: Math.max(200, Math.min(14400, anchorY + ((i.y ?? minY) - minY))),
      }));

      // 如果移动了子文件夹卡片（board），同步更新该子文件夹在目录树中的 parentId
      const reparentedGroupIds = new Set<string>(
        movingItems
          .filter(i => i.type === 'board' && i.linkedGroupId)
          .map(i => i.linkedGroupId as string)
      );

      const nextGroups = p.groups.map(g => {
        let updated = g;
        if (g.id === sourceGroupId) {
          updated = { ...updated, items: updated.items.filter(i => !idsToMove.has(i.id) || i.sidebarTodoList) };
        } else if (g.id === targetGroupId) {
          updated = {
            ...updated,
            items: [...updated.items, ...placeNewCanvasItems(movingItems, updated.items)],
            ...(promoteTarget ? { groupType: 'project' as const, keepInTodoList: true } : {}),
          };
        }
        if (reparentedGroupIds.has(g.id)) {
          updated = { ...updated, parentId: targetGroupId };
        }
        return updated;
      });

      return normalizeProjectData([{ ...p, groups: nextGroups }])[0];
    }));

    return allowedSeedIds.length;
  }, [projects, setProjects]);

  const moveGroupItem = useCallback((projectId: string, sourceGroupId: string, itemId: string, targetGroupId: string) => {
    moveGroupItems(projectId, sourceGroupId, [itemId], targetGroupId);
  }, [moveGroupItems]);

  const activeProject = useMemo(
    () => projects.find(p => p.id === activeProjectId) || null,
    [activeProjectId, projects]
  );
  const activeGroup = useMemo(
    () => activeProject?.groups.find(g => g.id === activeGroupId) || null,
    [activeGroupId, activeProject]
  );

  return {
    projects,
    isWorkspaceReady,
    activeProject,
    activeGroup,
    activeProjectId,
    activeGroupId,
    undoLimit,
    canUndo: workspaceState.history.length > 0,
    canRedo: workspaceState.future.length > 0,
    undo,
    redo,
    damage,
    saveFailed,
    retrySave,
    trash: visibleTrash,
    deletionToast,
    historyNotice,
    dismissHistoryNotice: () => setHistoryNotice(null),
    setUndoLimit: setUndoLimit as Dispatch<SetStateAction<number>>,
    dismissDeletionToast,
    restoreFromTrash,
    deleteFromTrash,
    selectProject,
    selectGroup,
    addProject,
    importProject,
    appendBoards,
    deleteProject,
    updateProject,
    toggleProjectChecked,
    addGroup,
    deleteGroup,
    updateGroup,
    updateGroupProps,
    moveFrame,
    toggleGroupChecked,
    moveGroup,
    addItem,
    addItems,
    deleteItem,
    updateItem,
    updateItemSilent,
    updateItems,
    mutateItems,
    addGroupItem,
    updateGroupItem,
    deleteGroupItem,
    moveGroupItem,
    moveGroupItems,
    addGroupForAI,
    updateGroupPropsForAI,
    deleteGroupForAI,
    setActiveGroupForAI,
  };
}
