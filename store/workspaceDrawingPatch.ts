/**
 * workspaceDrawingPatch.ts
 * 画布涂鸦（strokes / shapes）O(1) 更新快路径与统一撤销栈状态转移纯函数
 */
import type { Project, ProjectGroup } from '../types.ts';

export interface WorkspaceHistoryState {
  projects: Project[];
  history: Project[][];
  future: Project[][];
  /** 最近一次提交所属的批次；同一批次内的多次提交合并为一步撤销 */
  batch?: number;
}

export function isDrawingOnlyGroupPatch(props: Partial<ProjectGroup>): boolean {
  const keys = Object.keys(props);
  if (keys.length === 0) return false;
  return keys.every(key => key === 'strokes' || key === 'shapes');
}

export function applyDrawingGroupPatch(
  project: Project,
  groupId: string,
  props: Pick<Partial<ProjectGroup>, 'strokes' | 'shapes'>
): Project {
  const index = project.groups.findIndex(g => g.id === groupId);
  if (index === -1) return project;

  const current = project.groups[index];
  const hasStrokes = 'strokes' in props;
  const hasShapes = 'shapes' in props;
  const nextStrokes = hasStrokes ? props.strokes : current.strokes;
  const nextShapes = hasShapes ? props.shapes : current.shapes;

  if (nextStrokes === current.strokes && nextShapes === current.shapes) {
    return project;
  }

  const nextGroups = project.groups.slice();
  nextGroups[index] = {
    ...current,
    ...(hasStrokes ? { strokes: nextStrokes } : {}),
    ...(hasShapes ? { shapes: nextShapes } : {}),
  };

  return {
    ...project,
    groups: nextGroups,
  };
}

export function commitHistoryState(
  prev: WorkspaceHistoryState,
  nextProjects: Project[],
  undoLimit: number,
  batch?: number
): WorkspaceHistoryState {
  if (nextProjects === prev.projects) return prev;
  const limit = Math.max(1, undoLimit);
  const mergesWithPrevious = batch !== undefined && batch === prev.batch;
  return {
    projects: nextProjects,
    history: mergesWithPrevious ? prev.history : [...prev.history, prev.projects].slice(-limit),
    future: [],
    batch,
  };
}

export function undoHistoryState(prev: WorkspaceHistoryState): WorkspaceHistoryState {
  if (prev.history.length === 0) return prev;
  const previousProjects = prev.history[prev.history.length - 1];
  return {
    projects: previousProjects,
    history: prev.history.slice(0, -1),
    future: [prev.projects, ...prev.future],
  };
}

export function redoHistoryState(
  prev: WorkspaceHistoryState,
  undoLimit: number
): WorkspaceHistoryState {
  if (prev.future.length === 0) return prev;
  const nextProjects = prev.future[0];
  const limit = Math.max(1, undoLimit);
  return {
    projects: nextProjects,
    history: [...prev.history, prev.projects].slice(-limit),
    future: prev.future.slice(1),
  };
}
