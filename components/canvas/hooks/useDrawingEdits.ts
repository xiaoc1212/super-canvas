import React, { useCallback, useMemo } from 'react';
import { GRID_STEP } from '../../../boardLayout';
import { ProjectGroup } from '../../../types';
import { type DrawingLayer, type DrawingShape, type DrawingStroke, type ShapeType, type StrokeTool } from '../../DrawingCanvas';
import { EMPTY_SHAPES, EMPTY_STROKES } from '../contentShared';
import { duplicateDrawingElements } from '../strokeGeometry';

export interface UseDrawingEditsOptions {
    setBrushColor: React.Dispatch<React.SetStateAction<string>>;
    setBrushSize: React.Dispatch<React.SetStateAction<number>>;
    setDrawingLayer: React.Dispatch<React.SetStateAction<DrawingLayer>>;
    setShapeFilled: React.Dispatch<React.SetStateAction<boolean>>;
    isDrawingMode: boolean;
    selectedShapeIdsRef: React.RefObject<Set<string>>;
    selectedStrokeIdsRef: React.RefObject<Set<string>>;
    groupRef: React.RefObject<ProjectGroup>;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
    isEraserMode: boolean;
    activeShapeTool: ShapeType;
    activeStrokeTool: StrokeTool;
    highlighterColor: string;
    brushColor: string;
    highlighterSize: number;
    brushSize: number;
    setHighlighterColor: React.Dispatch<React.SetStateAction<string>>;
    setHighlighterSize: React.Dispatch<React.SetStateAction<number>>;
    setDrawingShapes: (nextOrUpdater: DrawingShape[] | ((prev: DrawingShape[]) => DrawingShape[])) => void;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    selectedShapeIds: Set<string>;
    drawingShapes: DrawingShape[];
}

export function useDrawingEdits({
  setBrushColor, setBrushSize, setDrawingLayer, setShapeFilled, isDrawingMode, selectedShapeIdsRef,
  selectedStrokeIdsRef, groupRef, setDrawingData, isEraserMode, activeShapeTool, activeStrokeTool,
  highlighterColor, brushColor, highlighterSize, brushSize, setHighlighterColor, setHighlighterSize,
  setDrawingShapes, setSelectedShapeIds, setSelectedStrokeIds, setShowBrushSettings, selectedShapeIds,
  drawingShapes,
}: UseDrawingEditsOptions) {
    const handleSyncBrushFromShape = useCallback((shape: DrawingShape) => {
      setBrushColor(shape.color);
      setBrushSize(shape.strokeWidth);
      setDrawingLayer(shape.layer ?? 'front');
      if (shape.type === 'rectangle' || shape.type === 'circle') {
        setShapeFilled(Boolean(shape.filled));
      }
    }, []);

    const handleSyncBrushFromStroke = useCallback((stroke: DrawingStroke) => {
      setBrushColor(stroke.color);
      setBrushSize(Math.round(stroke.size));
      setDrawingLayer(stroke.layer ?? 'front');
    }, []);

    const handleDrawingLayerChange = useCallback((layer: DrawingLayer) => {
      setDrawingLayer(layer);
      if (!isDrawingMode) {
        const targetShapeIds = selectedShapeIdsRef.current;
        const targetStrokeIds = selectedStrokeIdsRef.current;
        if (targetShapeIds.size > 0 || targetStrokeIds.size > 0) {
          const nextLayer = layer === 'back' ? ('back' as const) : undefined;
          const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
          if (targetShapeIds.size > 0) {
            updates.shapes = (groupRef.current?.shapes || EMPTY_SHAPES).map(s =>
              targetShapeIds.has(s.id) ? { ...s, layer: nextLayer } : s
            );
          }
          if (targetStrokeIds.size > 0) {
            updates.strokes = (groupRef.current?.strokes || EMPTY_STROKES).map(st =>
              targetStrokeIds.has(st.id) ? { ...st, layer: nextLayer } : st
            );
          }
          setDrawingData(updates);
        }
      }
    }, [isDrawingMode, setDrawingData]);

    const isHighlighterToolActive =
      isDrawingMode && !isEraserMode && !activeShapeTool && activeStrokeTool === 'highlighter';
    const activeToolbarColor = isHighlighterToolActive ? highlighterColor : brushColor;
    const activeToolbarSize = isHighlighterToolActive ? highlighterSize : brushSize;

    const handleBrushColorChange = useCallback((color: string) => {
      if (isHighlighterToolActive) {
        setHighlighterColor(color);
        return;
      }
      setBrushColor(color);
      if (!isDrawingMode) {
        const targetShapeIds = selectedShapeIdsRef.current;
        const targetStrokeIds = selectedStrokeIdsRef.current;
        if (targetShapeIds.size > 0 || targetStrokeIds.size > 0) {
          const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
          if (targetShapeIds.size > 0) {
            updates.shapes = (groupRef.current?.shapes || EMPTY_SHAPES).map(s =>
              targetShapeIds.has(s.id) ? { ...s, color } : s
            );
          }
          if (targetStrokeIds.size > 0) {
            updates.strokes = (groupRef.current?.strokes || EMPTY_STROKES).map(st =>
              targetStrokeIds.has(st.id) ? { ...st, color } : st
            );
          }
          setDrawingData(updates);
        }
      }
    }, [isDrawingMode, isHighlighterToolActive, setDrawingData]);

    const handleBrushSizeChange = useCallback((size: number) => {
      if (isHighlighterToolActive) {
        setHighlighterSize(size);
        return;
      }
      setBrushSize(size);
      if (!isDrawingMode) {
        const targetShapeIds = selectedShapeIdsRef.current;
        const targetStrokeIds = selectedStrokeIdsRef.current;
        if (targetShapeIds.size > 0 || targetStrokeIds.size > 0) {
          const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
          if (targetShapeIds.size > 0) {
            updates.shapes = (groupRef.current?.shapes || EMPTY_SHAPES).map(s =>
              targetShapeIds.has(s.id) ? { ...s, strokeWidth: size } : s
            );
          }
          if (targetStrokeIds.size > 0) {
            updates.strokes = (groupRef.current?.strokes || EMPTY_STROKES).map(st =>
              targetStrokeIds.has(st.id) ? { ...st, size } : st
            );
          }
          setDrawingData(updates);
        }
      }
    }, [isDrawingMode, isHighlighterToolActive, setDrawingData]);

    const handleShapeFilledChange = useCallback((filled: boolean) => {
      setShapeFilled(filled);
      if (!isDrawingMode && selectedShapeIdsRef.current.size > 0) {
        const targetIds = selectedShapeIdsRef.current;
        setDrawingShapes(prev =>
          prev.map(s =>
            targetIds.has(s.id) && (s.type === 'rectangle' || s.type === 'circle')
              ? { ...s, filled }
              : s
          )
        );
      }
    }, [isDrawingMode, setDrawingShapes]);

    const handleDeleteSelectedDrawings = useCallback(() => {
      const shapesToRemove = selectedShapeIdsRef.current;
      const strokesToRemove = selectedStrokeIdsRef.current;
      if (shapesToRemove.size === 0 && strokesToRemove.size === 0) return;
      const shapeSet = new Set(shapesToRemove);
      const strokeSet = new Set(strokesToRemove);
      const emptyShapes = new Set<string>();
      const emptyStrokes = new Set<string>();
      selectedShapeIdsRef.current = emptyShapes;
      selectedStrokeIdsRef.current = emptyStrokes;
      setSelectedShapeIds(emptyShapes);
      setSelectedStrokeIds(emptyStrokes);
      setShowBrushSettings(false);
      const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
      if (shapeSet.size > 0) {
        updates.shapes = (groupRef.current?.shapes || EMPTY_SHAPES).filter(s => !shapeSet.has(s.id));
      }
      if (strokeSet.size > 0) {
        updates.strokes = (groupRef.current?.strokes || EMPTY_STROKES).filter(st => !strokeSet.has(st.id));
      }
      setDrawingData(updates);
    }, [setDrawingData]);

    const handleDuplicateDrawings = useCallback(() => {
      const shapeIds = selectedShapeIdsRef.current;
      const strokeIds = selectedStrokeIdsRef.current;
      if (shapeIds.size === 0 && strokeIds.size === 0) return;
      const currentShapes = groupRef.current?.shapes || EMPTY_SHAPES;
      const currentStrokes = groupRef.current?.strokes || EMPTY_STROKES;
      const offset = GRID_STEP * 2;
      const { newShapes, newStrokes } = duplicateDrawingElements(
        currentShapes,
        currentStrokes,
        shapeIds,
        strokeIds,
        offset,
        offset,
        () => `draw-${crypto.randomUUID()}`
      );
      if (newShapes.length === 0 && newStrokes.length === 0) return;
      const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
      if (newShapes.length > 0) updates.shapes = [...currentShapes, ...newShapes];
      if (newStrokes.length > 0) updates.strokes = [...currentStrokes, ...newStrokes];
      setDrawingData(updates);

      const nextShapeIds = new Set(newShapes.map(s => s.id));
      const nextStrokeIds = new Set(newStrokes.map(st => st.id));
      selectedShapeIdsRef.current = nextShapeIds;
      selectedStrokeIdsRef.current = nextStrokeIds;
      setSelectedShapeIds(nextShapeIds);
      setSelectedStrokeIds(nextStrokeIds);
    }, [setDrawingData]);

    const hasSelectedFillableShape = useMemo(() => {
      if (selectedShapeIds.size === 0) return false;
      return drawingShapes.some(
        s => selectedShapeIds.has(s.id) && (s.type === 'rectangle' || s.type === 'circle')
      );
    }, [drawingShapes, selectedShapeIds]);

    return {
      handleDeleteSelectedDrawings, handleDuplicateDrawings, handleSyncBrushFromShape,
      handleSyncBrushFromStroke, activeToolbarColor, handleBrushColorChange, activeToolbarSize,
      handleBrushSizeChange, handleDrawingLayerChange, handleShapeFilledChange, hasSelectedFillableShape,
    };
}
