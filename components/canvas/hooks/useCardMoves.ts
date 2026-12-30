import React, { useCallback } from 'react';
import { SecretItem as Card, ProjectGroup } from '../../../types';
import { collectMovedCardIds } from '../../../utils/canvasFrames';
import { type DrawingShape, type DrawingStroke } from '../../DrawingCanvas';
import { EMPTY_SHAPES, EMPTY_STROKES } from '../contentShared';
import { translateShapes } from '../shapeGeometry';
import { translateStrokes } from '../strokeGeometry';

export interface UseCardMovesOptions {
    groupRef: React.RefObject<ProjectGroup>;
    draggedOriginsRef: React.MutableRefObject<Record<string, { x: number; y: number; }>>;
    selectedIdsRef: React.RefObject<Set<string>>;
    selectedFrameIdsRef: React.RefObject<Set<string>>;
    onUpdateItems: (updates: { id: string; updates: Partial<Card>; }[]) => void;
    onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
    selectedShapeIdsRef: React.RefObject<Set<string>>;
    selectedStrokeIdsRef: React.RefObject<Set<string>>;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
}

export function useCardMoves({
  groupRef, draggedOriginsRef, selectedIdsRef, selectedFrameIdsRef, onUpdateItems, onUpdateItem,
  selectedShapeIdsRef, selectedStrokeIdsRef, setDrawingData,
}: UseCardMovesOptions) {
    const commitCardTranslation = useCallback((
      dx: number,
      dy: number,
      cardIds: Iterable<string>,
      origins?: Record<string, { x: number; y: number }>
    ) => {
      const currentGroup = groupRef.current;
      if (!currentGroup) return;
      const itemMap = new Map(currentGroup.items.map((item: Card) => [item.id, item]));
      const updates: { id: string; updates: Partial<Card> }[] = [];

      for (const id of cardIds) {
        const item = itemMap.get(id);
        if (!item) continue;
        const origin = origins?.[id] || { x: item.x || 0, y: item.y || 0 };
        updates.push({
          id,
          updates: {
            x: origin.x + dx,
            y: origin.y + dy,
          },
        });
      }

      if (updates.length === 0) return;
      if (onUpdateItems) {
        onUpdateItems(updates);
      } else {
        updates.forEach(update => onUpdateItem(update.id, update.updates));
      }
    }, [onUpdateItems, onUpdateItem]);

    const commitSelectedDrawingTranslation = useCallback((dx: number, dy: number) => {
      if ((selectedShapeIdsRef.current.size === 0 && selectedStrokeIdsRef.current.size === 0) || (dx === 0 && dy === 0)) {
        return;
      }
      const movedShapes = new Set(selectedShapeIdsRef.current);
      const movedStrokes = new Set(selectedStrokeIdsRef.current);
      const drawingUpdates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
      if (movedShapes.size > 0) {
        drawingUpdates.shapes = translateShapes(groupRef.current?.shapes || EMPTY_SHAPES, movedShapes, dx, dy);
      }
      if (movedStrokes.size > 0) {
        drawingUpdates.strokes = translateStrokes(groupRef.current?.strokes || EMPTY_STROKES, movedStrokes, dx, dy);
      }
      setDrawingData(drawingUpdates);
    }, [setDrawingData]);

    const handleUpdateMultipleItems = useCallback((dx: number, dy: number) => {
      const currentGroup = groupRef.current;
      if (!currentGroup) return;

      const dragOrigins = draggedOriginsRef.current;
      const draggedIds = Object.keys(dragOrigins);
      const seedIds = draggedIds.length > 0 ? draggedIds : Array.from(selectedIdsRef.current);
      const draggingSelected = draggedIds.length === 0 || draggedIds.some(id => selectedIdsRef.current.has(id));
      const frameIdsToMove = draggingSelected ? selectedFrameIdsRef.current : undefined;
      const targetIds = collectMovedCardIds(
        currentGroup.items,
        seedIds,
        currentGroup.canvasFrames ?? [],
        frameIdsToMove
      );

      commitCardTranslation(dx, dy, targetIds, dragOrigins);
      if (draggingSelected) {
        commitSelectedDrawingTranslation(dx, dy);
      }

      draggedOriginsRef.current = {};
    }, [commitCardTranslation, commitSelectedDrawingTranslation]);

    const handleMoveSelection = useCallback((dx: number, dy: number) => {
      const currentGroup = groupRef.current;
      if (!currentGroup || (!dx && !dy)) return;
      const targetIds = collectMovedCardIds(
        currentGroup.items,
        selectedIdsRef.current,
        currentGroup.canvasFrames ?? [],
        selectedFrameIdsRef.current
      );
      commitCardTranslation(dx, dy, targetIds);
      commitSelectedDrawingTranslation(dx, dy);
    }, [commitCardTranslation, commitSelectedDrawingTranslation]);

    const handleCommitMovedCards = useCallback((dx: number, dy: number, cardIds: string[]) => {
      const currentGroup = groupRef.current;
      if (!currentGroup || (!dx && !dy)) return;
      const targetIds = collectMovedCardIds(
        currentGroup.items,
        cardIds,
        currentGroup.canvasFrames ?? [],
        selectedFrameIdsRef.current
      );
      if (targetIds.size === 0) return;
      commitCardTranslation(dx, dy, targetIds);
    }, [commitCardTranslation]);

    return {
        handleCommitMovedCards,
        handleUpdateMultipleItems,
        handleMoveSelection,
    };
}
