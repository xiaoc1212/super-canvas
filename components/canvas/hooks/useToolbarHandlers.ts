import React, { useCallback } from 'react';
import { BoardActionContext, executeAction } from '../../../store/boardActions';
import { DrawingShape, DrawingStroke, ItemType } from '../../../types';
import { safeSetLocalStorage } from '../contentShared';

export interface UseToolbarHandlersOptions {
    actionContext: BoardActionContext;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
    setIsDrawingMode: React.Dispatch<React.SetStateAction<boolean>>;
    selectedShapeIdsRef: React.RefObject<Set<string>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedStrokeIdsRef: React.RefObject<Set<string>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    handleZoomCenter: (newScale: number) => void;
    scrollToCenter: (scale?: number) => void;
    handleZoomToFit: (opening?: boolean) => void;
    setShowMinimap: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useToolbarHandlers({
  actionContext, setDrawingData, setIsDrawingMode, selectedShapeIdsRef, setSelectedShapeIds,
  selectedStrokeIdsRef, setSelectedStrokeIds, handleZoomCenter, scrollToCenter, handleZoomToFit,
  setShowMinimap,
}: UseToolbarHandlersOptions) {
    const handleCopy = useCallback((text: string) => {
      navigator.clipboard.writeText(text);
    }, []);

    const handleQuickAdd = useCallback((type: ItemType) => {
      executeAction({ type: 'create_card', cardType: type }, actionContext);
    }, [actionContext]);

    const handleClearDrawings = useCallback(() => {
      setDrawingData({ strokes: [], shapes: [] });
    }, [setDrawingData]);
    const handleToolbarDrawingChange = useCallback((drawing: boolean) => {
      setIsDrawingMode(drawing);
      if (drawing) {
        if (selectedShapeIdsRef.current.size > 0) {
          const empty = new Set<string>();
          selectedShapeIdsRef.current = empty;
          setSelectedShapeIds(empty);
        }
        if (selectedStrokeIdsRef.current.size > 0) {
          const empty = new Set<string>();
          selectedStrokeIdsRef.current = empty;
          setSelectedStrokeIds(empty);
        }
      }
    }, []);
    const handleToolbarZoomReset = useCallback(() => {
      handleZoomCenter(1);
      requestAnimationFrame(() => scrollToCenter());
    }, [handleZoomCenter, scrollToCenter]);
    const handleToolbarZoomToFit = useCallback(() => handleZoomToFit(), [handleZoomToFit]);
    const handleToggleMinimap = useCallback(() => {
      setShowMinimap(prev => {
        const next = !prev;
        safeSetLocalStorage('supercanvas-show-minimap', String(next));
        return next;
      });
    }, []);
    return {
      handleQuickAdd, handleClearDrawings, handleToolbarDrawingChange, handleToolbarZoomReset,
      handleToolbarZoomToFit, handleToggleMinimap, handleCopy,
    };
}
