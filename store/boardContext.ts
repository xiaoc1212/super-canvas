/**
 * boardContext.ts — 画板状态查询
 *
 * 提供画板当前状态的结构化快照，用于：
 * 1. AI 模型理解当前画板内容（上下文注入）
 * 2. 调试和日志记录
 * 3. 未来 MCP Server 的资源查询
 */

import { ProjectGroup, SecretItem, ItemType } from '../types';
import { getDefaultCardSize } from '../boardLayout';

// ─── 快照类型 ───

export interface CardSnapshot {
  id: string;
  type: ItemType;
  title: string;
  content: string;
  position: { x: number; y: number };
  size: { w: number; h: number };
  parentId?: string;
}

export interface BoardSnapshot {
  groupId: string;
  groupName: string;
  items: CardSnapshot[];
  stats: {
    totalCards: number;
    byType: Record<string, number>;
  };
}

// ─── 快照创建 ───

function itemToSnapshot(item: SecretItem): CardSnapshot {
  const dim = getDefaultCardSize(item.type);
  return {
    id: item.id,
    type: item.type,
    title: item.label || '',
    content: item.value || '',
    position: { x: item.x || 0, y: item.y || 0 },
    size: { w: item.width || dim.w, h: item.height || dim.h },
    parentId: item.parentId,
  };
}

function computeStats(items: SecretItem[]): BoardSnapshot['stats'] {
  const byType: Record<string, number> = {};
  items.forEach(item => {
    byType[item.type] = (byType[item.type] || 0) + 1;
  });
  return {
    totalCards: items.length,
    byType,
  };
}

/**
 * 创建完整的画板快照
 */
export function createBoardSnapshot(group: ProjectGroup): BoardSnapshot {
  return {
    groupId: group.id,
    groupName: group.name,
    items: group.items.map(itemToSnapshot),
    stats: computeStats(group.items),
  };
}

/**
 * 仅对选中的卡片创建快照
 */
export function getSelectedItemsSnapshot(
  group: ProjectGroup,
  selectedIds: Set<string>
): BoardSnapshot {
  const selectedItems = group.items.filter(i => selectedIds.has(i.id));
  return {
    groupId: group.id,
    groupName: group.name,
    items: selectedItems.map(itemToSnapshot),
    stats: computeStats(selectedItems),
  };
}

/**
 * 生成简洁的文本描述，适合作为 AI prompt 的上下文
 */
export function getBoardContextText(group: ProjectGroup, selectedIds?: Set<string>): string {
  const snapshot = selectedIds && selectedIds.size > 0
    ? getSelectedItemsSnapshot(group, selectedIds)
    : createBoardSnapshot(group);

  const lines: string[] = [
    `画板: ${snapshot.groupName}`,
    `卡片总数: ${snapshot.stats.totalCards}`,
    `类型分布: ${Object.entries(snapshot.stats.byType).map(([t, n]) => `${t}(${n})`).join(', ')}`,
    '',
    '卡片列表:',
  ];

  snapshot.items.forEach((item, i) => {
    const title = item.title ? `[${item.title}] ` : '';
    const content = item.content.length > 80
      ? item.content.substring(0, 80) + '...'
      : item.content;
    lines.push(`  ${i + 1}. [${item.type}] ${title}${content}`);
  });

  return lines.join('\n');
}
