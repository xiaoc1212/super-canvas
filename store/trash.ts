/**
 * trash.ts — 回收站纯函数
 *
 * 通过比较改动前后的数据识别被删除的文件夹与项目，因此所有删除入口
 * （画布、侧栏、网格、剪切、外部接口）都会进入回收站。
 */
import type { Project, ProjectGroup, SecretItem } from '../types.ts';

export const TRASH_MAX_ENTRIES = 50;
export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface TrashEntry {
  id: string;
  kind: 'folder' | 'project';
  name: string;
  deletedAt: number;
  projectId: string;
  projectName: string;
  /** 被删文件夹在前，后代在后；整个项目被删时为项目的全部文件夹 */
  groups: ProjectGroup[];
  /** 上级画板里的入口卡片，用于恢复原位置 */
  card?: SecretItem;
  project?: Project;
}

export interface FolderContents {
  folders: number;
  cards: number;
  drawings: number;
}

function collectDescendants(groups: ProjectGroup[], rootId: string): ProjectGroup[] {
  const result: ProjectGroup[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const group = groups.find(entry => entry.id === id);
    if (group) result.push(group);
    groups.filter(entry => entry.parentId === id).forEach(child => visit(child.id));
  };
  visit(rootId);
  return result;
}

function countContents(groups: ProjectGroup[]): Omit<FolderContents, 'folders'> {
  return {
    cards: groups.reduce((sum, group) => sum + group.items.filter(item => item.type !== 'board' && !item.sidebarTodoList).length, 0),
    drawings: groups.reduce((sum, group) => sum + (group.strokes?.length ?? 0) + (group.shapes?.length ?? 0), 0),
  };
}

/** 统计文件夹（含全部后代）里会一起被删除的内容 */
export function getFolderContents(groups: ProjectGroup[], groupId: string): FolderContents {
  const members = collectDescendants(groups, groupId);
  return { folders: Math.max(0, members.length - 1), ...countContents(members) };
}

export function hasFolderContents(contents: FolderContents): boolean {
  return contents.folders + contents.cards + contents.drawings > 0;
}

/** 找出从 prev 到 next 之间消失的项目与文件夹；空文件夹不进回收站 */
export function collectTrashEntries(
  prev: Project[],
  next: Project[],
  now: number,
  createId: () => string,
): TrashEntry[] {
  if (prev === next) return [];
  const nextById = new Map(next.map(project => [project.id, project]));
  // 跨项目移动不算删除
  const aliveGroupIds = new Set(next.flatMap(project => project.groups.map(group => group.id)));
  const entries: TrashEntry[] = [];

  for (const project of prev) {
    const current = nextById.get(project.id);
    if (current === project) continue;
    const base = { deletedAt: now, projectId: project.id, projectName: project.name };

    if (!current) {
      const contents = countContents(project.groups);
      if (project.groups.length > 1 || contents.cards + contents.drawings > 0) {
        entries.push({ ...base, id: createId(), kind: 'project', name: project.name, groups: [], project });
      }
      continue;
    }

    const removed = project.groups.filter(group => !aliveGroupIds.has(group.id));
    if (removed.length === 0) continue;
    const removedIds = new Set(removed.map(group => group.id));
    for (const root of removed) {
      if (root.parentId && removedIds.has(root.parentId)) continue;
      if (!hasFolderContents(getFolderContents(project.groups, root.id))) continue;
      const card = project.groups
        .find(group => group.id === root.parentId)?.items
        .find(item => item.type === 'board' && item.linkedGroupId === root.id);
      entries.push({
        ...base,
        id: createId(),
        kind: 'folder',
        name: root.name,
        groups: collectDescendants(project.groups, root.id).filter(group => removedIds.has(group.id)),
        ...(card ? { card } : {}),
      });
    }
  }
  return entries;
}

/** 已被撤销（Ctrl+Z）找回的条目不再显示 */
export function getVisibleTrash(entries: TrashEntry[], projects: Project[]): TrashEntry[] {
  const projectIds = new Set(projects.map(project => project.id));
  const groupIds = new Set(projects.flatMap(project => project.groups.map(group => group.id)));
  return entries.filter(entry => entry.kind === 'project'
    ? !projectIds.has(entry.projectId)
    : !groupIds.has(entry.groups[0].id));
}

export function pruneTrash(entries: TrashEntry[], now: number): TrashEntry[] {
  const oldest = now - TRASH_RETENTION_DAYS * DAY_MS;
  return entries
    .filter(entry => entry.deletedAt >= oldest)
    .sort((a, b) => b.deletedAt - a.deletedAt)
    .slice(0, TRASH_MAX_ENTRIES);
}

const areGroups = (groups: any): boolean =>
  Array.isArray(groups) && groups.every(group => typeof group?.id === 'string' && Array.isArray(group.items));

/** 校验外部读入的回收站数据 */
export function parseTrash(raw: unknown): TrashEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is TrashEntry =>
    Boolean(entry) && typeof entry.id === 'string' && typeof entry.name === 'string' &&
    typeof entry.projectId === 'string' && Number.isFinite(entry.deletedAt) && areGroups(entry.groups) &&
    (entry.kind === 'project' ? areGroups(entry.project?.groups) : entry.kind === 'folder' && entry.groups.length > 0));
}

/** 恢复一个条目；原项目或上级已不在时，放到仍存在的位置 */
export function restoreTrashEntry(projects: Project[], entry: TrashEntry, fallbackProjectId: string | null): Project[] {
  if (entry.kind === 'project' && entry.project) {
    return projects.some(project => project.id === entry.projectId) ? projects : [...projects, entry.project];
  }
  const target = projects.find(project => project.id === entry.projectId)
    ?? projects.find(project => project.id === fallbackProjectId)
    ?? projects[0];
  const [root] = entry.groups;
  if (!target) {
    return [{
      id: entry.projectId,
      name: entry.projectName,
      icon: 'Box',
      checked: false,
      groups: entry.groups.map(group => group.id === root.id ? { ...group, parentId: undefined } : group),
    }];
  }
  return projects.map(project => {
    if (project !== target) return project;
    const existing = new Set(project.groups.map(group => group.id));
    const parentAlive = Boolean(root.parentId && existing.has(root.parentId));
    const restored = entry.groups
      .filter(group => !existing.has(group.id))
      .map(group => group.id === root.id && !parentAlive ? { ...group, parentId: undefined } : group);
    if (restored.length === 0) return project;
    const groups = parentAlive && entry.card
      ? project.groups.map(group => group.id === root.parentId && !group.items.some(item => item.linkedGroupId === root.id)
        ? { ...group, items: [...group.items, entry.card!] }
        : group)
      : project.groups;
    return { ...project, groups: [...groups, ...restored] };
  });
}

/** 剪切后粘贴文件夹：从回收站取回原内容，并挂到目标画板下 */
export function takeTrashedGroups(entries: TrashEntry[], linkedGroupId: string, parentId: string): ProjectGroup[] | null {
  const entry = entries.find(candidate => candidate.kind === 'folder' && candidate.groups[0].id === linkedGroupId);
  if (!entry) return null;
  return entry.groups.map((group, index) => index === 0 ? { ...group, parentId } : group);
}
