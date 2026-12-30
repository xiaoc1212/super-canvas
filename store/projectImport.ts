import {
  normalizeProjectData,
  sidebarTodoListId,
  type CanvasFrame,
  type DrawingShape,
  type DrawingStroke,
  type Project,
  type ProjectGroup,
  type SecretItem,
} from '../types.ts';

function cloneItem(item: SecretItem, groupIdMap: ReadonlyMap<string, string>, nextGroupId: string): SecretItem {
  const nextLinkedGroupId = item.linkedGroupId ? (groupIdMap.get(item.linkedGroupId) ?? item.linkedGroupId) : undefined;
  return {
    ...item,
    ...(item.sidebarTodoList ? { id: sidebarTodoListId(nextGroupId) } : {}),
    ...(nextLinkedGroupId !== undefined ? { linkedGroupId: nextLinkedGroupId } : {}),
  };
}

function cloneFrames(frames: CanvasFrame[] | undefined): CanvasFrame[] | undefined {
  if (!Array.isArray(frames)) return undefined;
  return frames.map(frame => ({
    ...frame,
    cardIds: [...frame.cardIds],
  }));
}

function cloneStrokes(strokes: DrawingStroke[] | undefined): DrawingStroke[] | undefined {
  if (!Array.isArray(strokes)) return undefined;
  return strokes.map(stroke => ({
    ...stroke,
    points: stroke.points.map(point => ({ ...point })),
  }));
}

function cloneShapes(shapes: DrawingShape[] | undefined): DrawingShape[] | undefined {
  if (!Array.isArray(shapes)) return undefined;
  return shapes.map(shape => ({ ...shape }));
}

/**
 * 为即将导入的新项目生成无冲突的独立副本。
 * 绝不修改 existingProjects 或 incoming，且任何与既有项目/画板冲突的 ID 都会自动重新分配。
 */
export function prepareProjectForImport(
  existingProjects: readonly Project[],
  incoming: Project,
  idFactory: () => string = () => crypto.randomUUID()
): Project {
  const existingProjectIds = new Set(existingProjects.map(project => project.id));
  const existingGroupIds = new Set(
    existingProjects.flatMap(project => (project.groups || []).map(group => group.id))
  );

  const allocUniqueId = (used: Set<string>, preferred?: string): string => {
    if (preferred && !used.has(preferred)) {
      used.add(preferred);
      return preferred;
    }
    let next = idFactory();
    while (!next || used.has(next)) {
      next = idFactory();
    }
    used.add(next);
    return next;
  };

  const nextProjectId = allocUniqueId(existingProjectIds, incoming.id);
  const groupIdMap = new Map<string, string>();
  const rawGroups = Array.isArray(incoming.groups) ? incoming.groups : [];

  const assignedGroupIds = rawGroups.map(group => {
    const nextId = allocUniqueId(existingGroupIds, group.id);
    if (group.id) groupIdMap.set(group.id, nextId);
    return nextId;
  });

  const clonedGroups: ProjectGroup[] = rawGroups.map((group, index) => {
    const nextId = assignedGroupIds[index];
    const nextParentId = group.parentId ? (groupIdMap.get(group.parentId) ?? group.parentId) : undefined;
    return {
      ...group,
      id: nextId,
      ...(nextParentId !== undefined ? { parentId: nextParentId } : { parentId: undefined }),
      items: (group.items || []).map(item => cloneItem(item, groupIdMap, nextId)),
      canvasFrames: cloneFrames(group.canvasFrames),
      strokes: cloneStrokes(group.strokes),
      shapes: cloneShapes(group.shapes),
    };
  });

  const prepared: Project = {
    ...incoming,
    id: nextProjectId,
    name: incoming.name?.trim() || '新建演示项目',
    icon: incoming.icon || 'Box',
    checked: Boolean(incoming.checked),
    groups: clonedGroups.length > 0
      ? clonedGroups
      : [{ id: allocUniqueId(existingGroupIds), name: '主画板', checked: false, items: [] }],
  };

  return normalizeProjectData([prepared])[0];
}

/**
 * 为追加到既有空间项目的新画板树生成无冲突的独立副本。
 * 不会修改 existingProjects 或 incomingGroups，仅对新追加的画板进行 ID 去冲突和规范化。
 */
export function prepareGroupsForAppend(
  existingProjects: readonly Project[],
  incomingGroups: readonly ProjectGroup[],
  idFactory: () => string = () => crypto.randomUUID()
): { groups: ProjectGroup[]; rootBoardId: string | null } {
  const usedGroupIds = new Set(
    existingProjects.flatMap(project => (project.groups || []).map(group => group.id))
  );
  const allocUniqueId = (preferred?: string): string => {
    if (preferred && !usedGroupIds.has(preferred)) {
      usedGroupIds.add(preferred);
      return preferred;
    }
    let next = idFactory();
    while (!next || usedGroupIds.has(next)) {
      next = idFactory();
    }
    usedGroupIds.add(next);
    return next;
  };

  const groupIdMap = new Map<string, string>();
  const assignedIds = incomingGroups.map(group => {
    const nextId = allocUniqueId(group.id);
    if (group.id) groupIdMap.set(group.id, nextId);
    return nextId;
  });

  const clonedGroups: ProjectGroup[] = incomingGroups.map((group, index) => {
    const nextId = assignedIds[index];
    const nextParentId = group.parentId ? (groupIdMap.get(group.parentId) ?? group.parentId) : undefined;
    return {
      ...group,
      id: nextId,
      ...(nextParentId !== undefined ? { parentId: nextParentId } : { parentId: undefined }),
      items: (group.items || []).map(item => cloneItem(item, groupIdMap, nextId)),
      canvasFrames: cloneFrames(group.canvasFrames),
      strokes: cloneStrokes(group.strokes),
      shapes: cloneShapes(group.shapes),
    };
  });

  const normalized = normalizeProjectData([
    { id: '__append-batch__', name: '__append__', icon: 'Box', groups: clonedGroups },
  ])[0].groups;
  const firstRoot = normalized.find(group => !group.parentId) ?? normalized[0] ?? null;
  return { groups: normalized, rootBoardId: firstRoot?.id ?? null };
}
