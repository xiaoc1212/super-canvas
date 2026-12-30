/**
 * boardContext.ts — 画板与目录树状态快照（无头 Harness 查询层）
 *
 * 提供工作区层级文件夹树与画板卡片的结构化只读快照，供外部 AI Harness / MCP / CLI 安全读取。
 * 注意：password 类型卡片内容一律脱敏为 [REDACTED]，绝不向外暴露明文凭证。
 */

import type { Project, ProjectGroup, SecretItem, ItemType } from '../types.ts';
import { getDefaultCardSize } from '../boardLayout.ts';

export interface CardSnapshot {
  id: string;
  type: ItemType;
  title: string;
  content: string;
  position: { x: number; y: number };
  size: { w: number; h: number };
  parentId?: string;
  linkedGroupId?: string;
  quadrant?: 1 | 2 | 3 | 4;
  todoStatus?: 'todo' | 'doing' | 'done';
}

export interface BoardSnapshot {
  groupId: string;
  groupName: string;
  parentId?: string;
  items: CardSnapshot[];
  stats: {
    totalCards: number;
    byType: Record<string, number>;
    strokeCount: number;
    shapeCount: number;
  };
}

export interface BoardTreeNode {
  id: string;
  name: string;
  parentId?: string;
  checked?: boolean;
  cardCount: number;
  children: BoardTreeNode[];
}

export interface WorkspaceSnapshot {
  activeProjectId: string | null;
  activeProjectName: string | null;
  activeBoardId: string | null;
  projects: Array<{
    id: string;
    name: string;
    boards: BoardTreeNode[];
  }>;
  activeBoard: BoardSnapshot | null;
}

function redactContent(item: SecretItem): string {
  if (item.type === 'password') {
    return item.value ? '[REDACTED]' : '';
  }
  return item.value || '';
}

function itemToSnapshot(item: SecretItem): CardSnapshot {
  const dim = getDefaultCardSize(item.type);
  return {
    id: item.id,
    type: item.type,
    title: item.label || '',
    content: redactContent(item),
    position: { x: item.x || 0, y: item.y || 0 },
    size: { w: item.width || dim.w, h: item.height || dim.h },
    parentId: item.parentId,
    linkedGroupId: item.linkedGroupId,
    quadrant: item.quadrant,
    todoStatus: item.todoStatus,
  };
}

function computeStats(
  items: SecretItem[],
  strokeCount = 0,
  shapeCount = 0
): BoardSnapshot['stats'] {
  const byType: Record<string, number> = {};
  items.forEach(item => {
    byType[item.type] = (byType[item.type] || 0) + 1;
  });
  return {
    totalCards: items.length,
    byType,
    strokeCount,
    shapeCount,
  };
}

export function createBoardSnapshot(group: ProjectGroup): BoardSnapshot {
  return {
    groupId: group.id,
    groupName: group.name,
    parentId: group.parentId,
    items: group.items.map(itemToSnapshot),
    stats: computeStats(group.items, group.strokes?.length ?? 0, group.shapes?.length ?? 0),
  };
}

export function getSelectedItemsSnapshot(
  group: ProjectGroup,
  selectedIds: Set<string>
): BoardSnapshot {
  const selectedItems = group.items.filter(i => selectedIds.has(i.id));
  return {
    groupId: group.id,
    groupName: group.name,
    parentId: group.parentId,
    items: selectedItems.map(itemToSnapshot),
    stats: computeStats(selectedItems),
  };
}

export function buildBoardTree(groups: ProjectGroup[]): BoardTreeNode[] {
  const childrenMap = new Map<string, ProjectGroup[]>();
  const roots: ProjectGroup[] = [];

  groups.forEach(g => {
    if (g.parentId) {
      const arr = childrenMap.get(g.parentId) || [];
      arr.push(g);
      childrenMap.set(g.parentId, arr);
    } else {
      roots.push(g);
    }
  });

  const toNode = (g: ProjectGroup): BoardTreeNode => ({
    id: g.id,
    name: g.name,
    parentId: g.parentId,
    checked: g.checked,
    cardCount: g.items.length,
    children: (childrenMap.get(g.id) || []).map(toNode),
  });

  return roots.map(toNode);
}

export function createWorkspaceSnapshot(
  projects: Project[],
  activeProjectId: string | null,
  activeGroupId: string | null,
  requestedGroupId?: string
): WorkspaceSnapshot {
  const activeProject = projects.find(p => p.id === activeProjectId) || projects[0] || null;
  const targetId = requestedGroupId || activeGroupId;
  const targetGroup = activeProject?.groups.find(g => g.id === targetId) || null;

  return {
    activeProjectId: activeProject?.id || null,
    activeProjectName: activeProject?.name || null,
    activeBoardId: activeGroupId,
    projects: projects.map(p => ({
      id: p.id,
      name: p.name,
      boards: buildBoardTree(p.groups),
    })),
    activeBoard: targetGroup ? createBoardSnapshot(targetGroup) : null,
  };
}

export function getBoardContextText(group: ProjectGroup, selectedIds?: Set<string>): string {
  const snapshot = selectedIds && selectedIds.size > 0
    ? getSelectedItemsSnapshot(group, selectedIds)
    : createBoardSnapshot(group);

  const lines: string[] = [
    `画板文件夹: ${snapshot.groupName}`,
    `卡片总数: ${snapshot.stats.totalCards}`,
    `类型分布: ${Object.entries(snapshot.stats.byType).map(([t, n]) => `${t}(${n})`).join(', ')}`,
    ...(snapshot.stats.strokeCount > 0 || snapshot.stats.shapeCount > 0
      ? [`涂鸦元素: ${snapshot.stats.strokeCount} 笔画, ${snapshot.stats.shapeCount} 形状`]
      : []),
    '',
    '卡片列表:',
  ];

  snapshot.items.forEach((item, i) => {
    const title = item.title ? `[${item.title}] ` : '';
    const content = item.content.length > 80
      ? item.content.substring(0, 80) + '...'
      : item.content;
    lines.push(`  ${i + 1}. [${item.type}] (id:${item.id}) ${title}${content}`);
  });

  return lines.join('\n');
}
