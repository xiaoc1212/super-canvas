/**
 * sidebarDragStore.ts — 左侧树的拖动状态
 *
 * 和选中状态一样放在组件外，拖动经过一行时只更新相关的行，不重绘整棵树。
 */
import { useSyncExternalStore } from 'react';
import type { DragState } from './sidebarTree.ts';

export type DragMark = 'dragging' | 'before' | 'after' | 'child' | null;

const IDLE: DragState = { dragId: null, dragKind: 'group', sourceGroupId: null, targetId: null, position: null };
let state = IDLE;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const getDragState = (): DragState => state;
export function setDragState(update: Partial<DragState>): void {
  state = { ...state, ...update };
  listeners.forEach(listener => listener());
}
export const resetDragState = (): void => setDragState(IDLE);

/** 这一行正在被拖动，还是拖放的落点 */
export function getDragMark(id: string): DragMark {
  if (state.dragId === id) return 'dragging';
  return state.dragId && state.targetId === id ? state.position : null;
}

export const useDragMark = (id: string | undefined): DragMark => useSyncExternalStore(subscribe, () => id ? getDragMark(id) : null);
export const useIsDragging = (): boolean => useSyncExternalStore(subscribe, () => state.dragId !== null);
