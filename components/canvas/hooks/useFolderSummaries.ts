import { useMemo, useRef } from 'react';
import { getHiddenGroupIds } from '../../../store/hiddenContent';
import { ProjectGroup } from '../../../types';
import { type LinkedGroupSummary } from '../../cards/cardShared';

export interface UseFolderSummariesOptions {
    taskTreeGroups: ProjectGroup[];
}

export function useFolderSummaries({ taskTreeGroups }: UseFolderSummariesOptions) {
    const linkedGroupSummaryMap = useMemo(() => {
      const map = new Map<string, LinkedGroupSummary>();
      const groups = taskTreeGroups || [];
      const hiddenIds = getHiddenGroupIds(groups);
      groups.forEach(g => {
        const subGroupCount = groups.filter(c => c.parentId === g.id).length;
        const nonBoardItems = (g.items || []).filter(i => i.type !== 'board' && !i.sidebarTodoList);
        const previewLabels = (hiddenIds.has(g.id) ? [] : nonBoardItems.slice(0, 3)).map(i => {
          const raw = (i.label || i.value || '').replace(/^[-*#\s\[\]xX]+/gm, '').trim();
          const firstLine = raw.split(/\r?\n/)[0]?.trim() || '';
          if (firstLine) return firstLine.slice(0, 18);
          if (i.type === 'image') return '图片';
          if (i.type === 'link') return '书签';
          if (i.type === 'todo') return '待办';
          return '笔记';
        });
        map.set(g.id, {
          id: g.id,
          name: g.name,
          nodeType: g.nodeType || 'canvas',
          cardCount: nonBoardItems.length,
          subGroupCount,
          color: g.color,
          previewLabels,
        });
      });
      return map;
    }, [taskTreeGroups]);
    const linkedGroupSummaryMapRef = useRef(linkedGroupSummaryMap);
    linkedGroupSummaryMapRef.current = linkedGroupSummaryMap;

    return {
        linkedGroupSummaryMapRef,
        linkedGroupSummaryMap,
    };
}
