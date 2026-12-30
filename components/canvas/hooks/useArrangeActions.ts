import React, { useCallback } from 'react';
import { BoardActionContext, executeAction } from '../../../store/boardActions';
import { ProjectGroup } from '../../../types';
import { type LinkedGroupSummary } from '../../cards/cardShared';

export interface UseArrangeActionsOptions {
    getSelectedCardIds: () => string[];
    actionContext: BoardActionContext;
    groupRef: React.RefObject<ProjectGroup>;
    linkedGroupSummaryMapRef: React.RefObject<Map<string, LinkedGroupSummary>>;
}

export function useArrangeActions({ getSelectedCardIds, actionContext, groupRef, linkedGroupSummaryMapRef }: UseArrangeActionsOptions) {
    const handleAlignLeft = useCallback(() => {
      executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'left' }, actionContext);
    }, [getSelectedCardIds, actionContext]);
    const handleAlignRight = useCallback(() => {
      executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'right' }, actionContext);
    }, [getSelectedCardIds, actionContext]);
    const handleAlignTop = useCallback(() => {
      executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'top' }, actionContext);
    }, [getSelectedCardIds, actionContext]);
    const handleAlignBottom = useCallback(() => {
      executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'bottom' }, actionContext);
    }, [getSelectedCardIds, actionContext]);
    const handleArrangeHorizontal = useCallback(() => {
      executeAction({ type: 'arrange_cards', cardIds: getSelectedCardIds(), direction: 'horizontal' }, actionContext);
    }, [getSelectedCardIds, actionContext]);
    const handleArrangeVertical = useCallback(() => {
      executeAction({ type: 'arrange_cards', cardIds: getSelectedCardIds(), direction: 'vertical' }, actionContext);
    }, [getSelectedCardIds, actionContext]);

    const buildFolderCountsMap = useCallback((ids: string[]): Record<string, number> => {
      const items = groupRef.current?.items || [];
      const counts: Record<string, number> = {};
      const idSet = new Set(ids);
      for (const item of items) {
        if (!idSet.has(item.id) || item.type !== 'board' || !item.linkedGroupId) continue;
        const summary = linkedGroupSummaryMapRef.current.get(item.linkedGroupId);
        counts[item.id] = summary ? summary.cardCount + summary.subGroupCount : 0;
      }
      return counts;
    }, []);

    const handleArrangeGridForIds = useCallback((cardIds: string[], sortBy: 'position' | 'name' | 'count' = 'position') => {
      if (cardIds.length < 2) return;
      executeAction({
        type: 'arrange_grid',
        cardIds,
        sortBy,
        countsById: sortBy === 'count' ? buildFolderCountsMap(cardIds) : undefined,
      }, actionContext);
    }, [actionContext, buildFolderCountsMap]);

    const handleArrangeGridSelected = useCallback((sortBy: 'position' | 'name' | 'count' = 'position') => {
      handleArrangeGridForIds(getSelectedCardIds(), sortBy);
    }, [getSelectedCardIds, handleArrangeGridForIds]);

    return {
      handleAlignLeft, handleAlignRight, handleAlignTop, handleAlignBottom, handleArrangeHorizontal,
      handleArrangeVertical, handleArrangeGridSelected, handleArrangeGridForIds,
    };
}
