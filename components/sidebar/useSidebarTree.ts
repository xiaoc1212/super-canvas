import React, { useEffect, useLayoutEffect, useState } from 'react';
import type { Project } from '../../types';
import { activateRow, groupKey } from './sidebarSelection';
import { getAncestorIds } from './sidebarTree';
import { useStoredFlag } from './useStoredFlag';

const SHOW_CARDS_KEY = 'supercanvas-sidebar-show-cards';
const EXPANDED_KEY = 'supercanvas-sidebar-expanded';

function readExpanded(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  } catch {
    return {};
  }
}

interface UseSidebarTreeOptions {
  project: Project | null;
  activeGroupId: string | null;
  isSearching: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * 左侧树显示哪些内容。默认只列文件夹；展开和收起只由用户决定，并在下次打开时保留。
 * expanded 里没有记录的文件夹视为展开。
 */
export function useSidebarTree({ project, activeGroupId, isSearching, scrollContainerRef }: UseSidebarTreeOptions) {
  const [showCards, setShowCards] = useStoredFlag(SHOW_CARDS_KEY);
  const [expanded, setExpanded] = useState(readExpanded);
  const cardsVisible = showCards || isSearching;
  const groups = project?.groups ?? [];

  useEffect(() => {
    try { localStorage.setItem(EXPANDED_KEY, JSON.stringify(expanded)); } catch { /* 存储不可用时只在本次生效 */ }
  }, [expanded]);

  // 打开的画板藏在收起的文件夹里时，只展开它的上级，不收起任何文件夹
  useLayoutEffect(() => {
    if (!activeGroupId) return;
    const closed = getAncestorIds(groups, activeGroupId).filter(id => expanded[id] === false);
    if (closed.length > 0) setExpanded(prev => ({ ...prev, ...Object.fromEntries(closed.map(id => [id, true])) }));
    const frame = requestAnimationFrame(() => {
      scrollContainerRef.current?.querySelector('[data-row-key][aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroupId, project?.id]);

  // 卡片隐藏后，不能再留着看不见的选中项
  useEffect(() => {
    if (!cardsVisible) activateRow(activeGroupId ? groupKey(activeGroupId) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsVisible]);

  const parentIds = new Set(groups.map(group => group.parentId));
  const hasCollapsed = groups.some(group => parentIds.has(group.id) && expanded[group.id] === false);

  return {
    expanded, setExpanded, cardsVisible, showCards, hasCollapsed,
    toggleCards: () => setShowCards(!showCards),
    /** 有收起的就全部展开，否则全部收起；其他项目的状态不受影响 */
    toggleAll: () => setExpanded(prev => ({ ...prev, ...Object.fromEntries(groups.map(group => [group.id, hasCollapsed])) })),
  };
}
