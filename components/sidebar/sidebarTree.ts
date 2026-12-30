import { Book, Briefcase, Camera, CircleDollarSign, Code, Coffee, FileText, Flame, Folder, FolderKanban, Globe, Hash, Heart, Image as ImageIcon, Key, Link2, ListTodo, type LucideIcon, Monitor, Music, Network, Palette, Rocket, ShoppingCart, Smile, Star, StickyNote, Target, Umbrella, Zap } from 'lucide-react';
import { itemMatchesQuery } from '../../store/workspaceSearch.ts';
import { type ItemType, type ProjectGroup } from '../../types.ts';

export const TREE_INDENT = 16;

export const TREE_BASE_OFFSET = 8;

export const TREE_GUIDE_OFFSET = 9;

export const ICONS_MAP: Record<string, LucideIcon> = {
  Target, Star, CircleDollarSign, Zap, Monitor, Heart, Folder,
  Smile, Briefcase, Camera, Book, Coffee, Music, Code, Flame, Globe, Palette, ShoppingCart, Umbrella, Rocket, Hash
};

export const DEFAULT_ICONS = Object.keys(ICONS_MAP);

export const PRESET_COLORS = [
  '#00D084', '#06B6D4', '#3B82F6', '#8B5CF6', '#EC4899', '#F43F5E',
  '#EF4444', '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#10B981',
  '#14B8A6', '#0EA5E9', '#6366F1', '#A855F7', '#D946EF', '#E11D48'
];

export interface SectionMeta {
  accent: string;
  Icon: LucideIcon;
}

export function getSectionMeta(_name: string): SectionMeta {
  return { accent: 'var(--folder)', Icon: FolderKanban };
}

export function buildGroupTree(groups: ProjectGroup[]) {
  const groupIds = new Set(groups.map(group => group.id));
  const childrenMap = new Map<string, ProjectGroup[]>();
  const groupMap = new Map<string, ProjectGroup>();

  groups.forEach(group => {
    groupMap.set(group.id, group);
    if (!group.parentId || !groupIds.has(group.parentId)) return;
    if (!childrenMap.has(group.parentId)) childrenMap.set(group.parentId, []);
    childrenMap.get(group.parentId)!.push(group);
  });

  const descendantCountMap = new Map<string, number>();
  const computeDescendantCount = (id: string): number => {
    if (descendantCountMap.has(id)) return descendantCountMap.get(id)!;
    const grp = groupMap.get(id);
    const ownCardsCount = (grp?.items || []).filter(i => i.type !== 'board' && !i.sidebarTodoList && !i.parentId).length;
    const children = childrenMap.get(id) || [];
    let count = children.length + ownCardsCount + (grp?.canvasFrames?.length ?? 0);
    for (const child of children) {
      count += computeDescendantCount(child.id);
    }
    descendantCountMap.set(id, count);
    return count;
  };
  groups.forEach(group => computeDescendantCount(group.id));

  const rootGroups = groups.filter(group => !group.parentId || !groupIds.has(group.parentId));
  return { rootGroups, childrenMap, descendantCountMap };
}

/** 从直接上级到最外层的各级上级 */
export function getAncestorIds(groups: ProjectGroup[], groupId: string): string[] {
  const parents = new Map(groups.map(group => [group.id, group.parentId]));
  const ancestors: string[] = [];
  for (let id = parents.get(groupId); id && parents.has(id) && !ancestors.includes(id); id = parents.get(id)) ancestors.push(id);
  return ancestors;
}

export type GroupTree = ReturnType<typeof buildGroupTree>;

/** 统计某个空间项目下的一级主文件夹数量 */
export function countRootFolders(groups: readonly ProjectGroup[] | undefined): number {
  if (!Array.isArray(groups) || groups.length === 0) return 0;
  const ids = new Set(groups.map(group => group.id));
  return groups.filter(group => !group.parentId || !ids.has(group.parentId)).length;
}

export function getDescendants(groupId: string, childrenMap: Map<string, ProjectGroup[]>): ProjectGroup[] {
  const result: ProjectGroup[] = [];
  const collect = (id: string) => {
    const children = childrenMap.get(id) || [];
    children.forEach(child => {
      result.push(child);
      collect(child.id);
    });
  };
  collect(groupId);
  return result;
}

export function groupMatchesQuery(group: ProjectGroup, childrenMap: Map<string, ProjectGroup[]>, query: string): boolean {
  if (!query) return true;
  const normalized = query.toLowerCase();
  const matches = (entry: ProjectGroup) =>
    entry.name.toLowerCase().includes(normalized) ||
    (entry.canvasFrames || []).some(frame => frame.title.toLowerCase().includes(normalized)) ||
    (entry.items || []).some(i => i.type !== 'board' && !i.sidebarTodoList && itemMatchesQuery(i, normalized));
  return matches(group) || getDescendants(group.id, childrenMap).some(matches);
}

export function childShouldRender(group: ProjectGroup, childrenMap: Map<string, ProjectGroup[]>, query: string): boolean {
  if (!query) return true;
  return groupMatchesQuery(group, childrenMap, query);
}

export type DropPosition = 'before' | 'after' | 'child' | null;

export interface DeleteRequest {
  type: 'project' | 'group' | 'bulk';
  projId: string;
  groupId?: string;
  name: string;
}

export interface DragState {
  dragId: string | null;
  dragKind?: 'group' | 'item' | 'bulk';
  sourceGroupId?: string | null;
  targetId: string | null;
  position: DropPosition;
}
