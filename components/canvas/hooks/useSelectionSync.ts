import React, { useEffect } from 'react';
import { CanvasFrame, SecretItem as Card } from '../../../types';
import { type DrawingShape, type DrawingStroke } from '../../DrawingCanvas';

export interface UseSelectionSyncOptions {
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    selectedIds: Set<string>;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    selectedFrameIds: Set<string>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    canvasFrames?: CanvasFrame[];
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    selectedShapeIds: Set<string>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    selectedStrokeIds: Set<string>;
    allItemsRef: React.MutableRefObject<Card[]>;
    canvasItems: Card[];
    drawingShapes: DrawingShape[];
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    isDrawingMode: boolean;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    drawingStrokes: DrawingStroke[];
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
}

export function useSelectionSync({
  selectedIdsRef, selectedIds, selectedFrameIdsRef, selectedFrameIds, setSelectedFrameIds, canvasFrames,
  selectedShapeIdsRef, selectedShapeIds, selectedStrokeIdsRef, selectedStrokeIds, allItemsRef,
  canvasItems, drawingShapes, setSelectedShapeIds, isDrawingMode, setShowBrushSettings, drawingStrokes,
  setSelectedStrokeIds,
}: UseSelectionSyncOptions) {
    useEffect(() => { selectedIdsRef.current = selectedIds; }, [selectedIds]);
    useEffect(() => { selectedFrameIdsRef.current = selectedFrameIds; }, [selectedFrameIds]);
    useEffect(() => { selectedShapeIdsRef.current = selectedShapeIds; }, [selectedShapeIds]);
    useEffect(() => { selectedStrokeIdsRef.current = selectedStrokeIds; }, [selectedStrokeIds]);
    useEffect(() => { allItemsRef.current = canvasItems; }, [canvasItems]);

    useEffect(() => {
      if (selectedFrameIdsRef.current.size === 0) return;
      const validIds = new Set((canvasFrames ?? []).map(frame => frame.id));
      const filtered = new Set<string>();
      selectedFrameIdsRef.current.forEach(id => {
        if (validIds.has(id)) filtered.add(id);
      });
      if (filtered.size !== selectedFrameIdsRef.current.size) {
        selectedFrameIdsRef.current = filtered;
        setSelectedFrameIds(filtered);
      }
    }, [canvasFrames]);

    // 当形状或笔迹被撤销/清空/擦除时，自动清理失效的选中 ID
    useEffect(() => {
      if (selectedShapeIdsRef.current.size === 0) return;
      const validIds = new Set(drawingShapes.map(s => s.id));
      const filtered = new Set<string>();
      selectedShapeIdsRef.current.forEach(id => {
        if (validIds.has(id)) filtered.add(id);
      });
      if (filtered.size !== selectedShapeIdsRef.current.size) {
        selectedShapeIdsRef.current = filtered;
        setSelectedShapeIds(filtered);
        if (filtered.size === 0 && selectedStrokeIdsRef.current.size === 0 && !isDrawingMode) {
          setShowBrushSettings(false);
        }
      }
    }, [drawingShapes, isDrawingMode]);

    useEffect(() => {
      if (selectedStrokeIdsRef.current.size === 0) return;
      const validIds = new Set(drawingStrokes.map(s => s.id));
      const filtered = new Set<string>();
      selectedStrokeIdsRef.current.forEach(id => {
        if (validIds.has(id)) filtered.add(id);
      });
      if (filtered.size !== selectedStrokeIdsRef.current.size) {
        selectedStrokeIdsRef.current = filtered;
        setSelectedStrokeIds(filtered);
        if (filtered.size === 0 && selectedShapeIdsRef.current.size === 0 && !isDrawingMode) {
          setShowBrushSettings(false);
        }
      }
    }, [drawingStrokes, isDrawingMode]);
}
