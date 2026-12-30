import React, { useCallback, useMemo } from 'react';
import { getDefaultCardSize, GRID_STEP } from '../../../boardLayout';
import { SecretItem as Card } from '../../../types';
import { type FrameRectEntry, getDisplayedFrameBounds } from '../../../utils/canvasFrames';
import { type DrawingShape, type DrawingStroke } from '../../DrawingCanvas';
import { getCachedCardSize } from '../canvasPerfStore';
import { type BoxBounds, getBoardContentBounds } from '../shapeGeometry';

export interface UseSelectionBoundsOptions {
    cardVisualGapRef: React.RefObject<number>;
    canvasItems: Card[];
    selectedIds: Set<string>;
    frameRects: FrameRectEntry[];
    selectedFrameIds: Set<string>;
    drawingShapes: DrawingShape[];
    selectedShapeIds: Set<string>;
    drawingStrokes: DrawingStroke[];
    selectedStrokeIds: Set<string>;
    viewMode: "grid" | "canvas";
    isBoxSelecting: boolean;
}

export function useSelectionBounds({
  cardVisualGapRef, canvasItems, selectedIds, frameRects, selectedFrameIds, drawingShapes, selectedShapeIds,
  drawingStrokes, selectedStrokeIds, viewMode, isBoxSelecting,
}: UseSelectionBoundsOptions) {
    const getCardSize = useCallback((item: Card) => {
      const dim = getDefaultCardSize(item.type);
      let finalW = item.width || dim.w;
      let finalH = item.height || dim.h;
      const gap = cardVisualGapRef.current;

      // 优先从全局 ResizeObserver 尺寸缓存读取自适应高度卡片的实际尺寸，避免同步回流
      const cached = getCachedCardSize(item.id);
      if (cached) {
        if (!item.width && cached.w > 0) {
          finalW = Math.ceil((cached.w + gap) / GRID_STEP) * GRID_STEP;
        }
        if (!item.height && cached.h > 0) {
          finalH = Math.ceil((cached.h + gap) / GRID_STEP) * GRID_STEP;
        }
      }

      return { w: finalW, h: finalH };
    }, []);

    const selectedCards = useMemo(() => canvasItems.filter(item => selectedIds.has(item.id)), [canvasItems, selectedIds]);
    const selectedFrames = useMemo(() => frameRects.filter(({ frame }) => selectedFrameIds.has(frame.id)), [frameRects, selectedFrameIds]);
    const collapsedSelectedFrames = useMemo(() => selectedFrames.filter(({ frame }) => frame.collapsed), [selectedFrames]);
    const selectedShapes = useMemo(() => drawingShapes.filter(shape => selectedShapeIds.has(shape.id)), [drawingShapes, selectedShapeIds]);
    const selectedStrokes = useMemo(() => drawingStrokes.filter(stroke => selectedStrokeIds.has(stroke.id)), [drawingStrokes, selectedStrokeIds]);
    const selectedDrawingCount = selectedShapes.length + selectedStrokes.length;
    const selectionCount = selectedCards.length + collapsedSelectedFrames.length + selectedDrawingCount;
    const selectionBounds = useMemo(() => {
      if (viewMode !== 'canvas' || isBoxSelecting || selectionCount < 2) return null;
      const base = getBoardContentBounds(selectedCards, selectedShapes, selectedStrokes, getCardSize);
      let minX = base ? base.minX : Infinity;
      let minY = base ? base.minY : Infinity;
      let maxX = base ? base.maxX : -Infinity;
      let maxY = base ? base.maxY : -Infinity;

      for (const { frame, bounds } of selectedFrames) {
        const rect = getDisplayedFrameBounds(bounds, frame.collapsed);
        if (rect.x < minX) minX = rect.x;
        if (rect.y < minY) minY = rect.y;
        if (rect.x + rect.w > maxX) maxX = rect.x + rect.w;
        if (rect.y + rect.h > maxY) maxY = rect.y + rect.h;
      }

      if (!Number.isFinite(minX)) return null;
      return { minX, minY, maxX, maxY } as BoxBounds;
    }, [viewMode, isBoxSelecting, selectionCount, selectedCards, selectedFrames, selectedShapes, selectedStrokes, getCardSize]);

    return {
        getCardSize,
        selectionBounds,
        selectionCount,
        selectedCards,
        selectedDrawingCount,
    };
}
