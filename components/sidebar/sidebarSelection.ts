/**
 * sidebarSelection.ts — 左侧树的当前项与多选
 *
 * 状态放在组件外，每一行只订阅自己的变化。切换画板时只有两行需要更新，不必重绘整棵树。
 */
import { useSyncExternalStore } from 'react';
import type { Project } from '../../types.ts';

export type RowKey = string;
export const groupKey = (groupId: string): RowKey => `group:${groupId}`;
export const itemKey = (groupId: string, itemId: string): RowKey => `item:${groupId}:${itemId}`;
export const frameKey = (groupId: string, frameId: string): RowKey => `frame:${groupId}:${frameId}`;

export type RowState = 'idle' | 'active' | 'selected';

let activeKey: RowKey | null = null;
let selected: ReadonlySet<RowKey> = new Set();
let anchor: RowKey | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function getRowState(key: RowKey): RowState {
  const isCustomSelection = selected.size > 1 || (selected.size === 1 && activeKey !== null && !selected.has(activeKey));
  if (isCustomSelection) return selected.has(key) ? 'selected' : 'idle';
  return activeKey === key ? 'active' : 'idle';
}

export const getSelectedKeys = (): ReadonlySet<RowKey> => selected;
export const useRowState = (key: RowKey): RowState => useSyncExternalStore(subscribe, () => getRowState(key));
export const useSelectionCount = (): number => useSyncExternalStore(subscribe, () => selected.size);

/** 当前项是否就是这个画板，或它里面的卡片、分组 */
export function isActiveWithin(groupId: string): boolean {
  return activeKey !== null && (activeKey === groupKey(groupId) ||
    activeKey.startsWith(`item:${groupId}:`) || activeKey.startsWith(`frame:${groupId}:`));
}

/** 普通点击或外部切换画板：只保留这一项 */
export function activateRow(key: RowKey | null): void {
  if (activeKey === key && selected.size === (key ? 1 : 0) && (!key || selected.has(key))) return;
  activeKey = key;
  selected = new Set(key ? [key] : []);
  anchor = key;
  notify();
}

/** Ctrl 点击：加入或移出选择，第一次加选会带上当前项 */
export function toggleRow(key: RowKey): void {
  const next = new Set(selected);
  if (!next.delete(key)) next.add(key);
  selected = next;
  anchor = key;
  notify();
}

/** Shift 点击：选中起点到当前行之间的可见行；同时按住 Ctrl 时保留原有选择 */
export function extendSelection(key: RowKey, visibleKeys: RowKey[], keepExisting = false): void {
  const start = anchor ? visibleKeys.indexOf(anchor) : -1;
  const end = visibleKeys.indexOf(key);
  if (end < 0) return;
  const range = start < 0 ? [key] : visibleKeys.slice(Math.min(start, end), Math.max(start, end) + 1);
  selected = new Set([...(keepExisting ? selected : []), ...range]);
  if (start < 0) anchor = key;
  notify();
}

export function clearSelection(): void {
  if (selected.size <= 1) return;
  selected = new Set(activeKey ? [activeKey] : []);
  anchor = activeKey;
  notify();
}

export interface SelectionTargets {
  groupIds: string[];
  items: { groupId: string; itemId: string }[];
}

/** 把选中的行换算成操作对象；已包含在选中文件夹里的内容不重复处理 */
export function resolveSelection(project: Project, keys: Iterable<RowKey>): SelectionTargets {
  const groups = new Map(project.groups.map(group => [group.id, group]));
  const keySet = new Set(keys);
  const isInsideSelected = (groupId: string | undefined): boolean => {
    const visited = new Set<string>();
    for (let id = groupId; id && !visited.has(id); id = groups.get(id)?.parentId) {
      if (keySet.has(groupKey(id))) return true;
      visited.add(id);
    }
    return false;
  };
  const groupIds = project.groups
    .filter(group => keySet.has(groupKey(group.id)) && !isInsideSelected(group.parentId))
    .map(group => group.id);
  const items = project.groups.flatMap(group => isInsideSelected(group.id) ? [] : group.items
    .filter(item => keySet.has(itemKey(group.id, item.id)))
    .map(item => ({ groupId: group.id, itemId: item.id })));
  return { groupIds, items };
}

/** 目标不能是选中的文件夹本身或它的下级 */
export function canMoveInto(project: Project, targets: SelectionTargets, targetGroupId: string): boolean {
  const parents = new Map(project.groups.map(group => [group.id, group.parentId]));
  const moving = new Set(targets.groupIds);
  const visited = new Set<string>();
  for (let id: string | undefined = targetGroupId; id && !visited.has(id); id = parents.get(id)) {
    if (moving.has(id)) return false;
    visited.add(id);
  }
  return parents.has(targetGroupId);
}
