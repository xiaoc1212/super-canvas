import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ThemeName } from '../../../ThemeContext';
import { ProjectGroup } from '../../../types';
import { type DrawingLayer, type DrawingShape, type DrawingStroke, type ShapeType, type StrokeTool } from '../../DrawingCanvas';
import { EMPTY_SHAPES, EMPTY_STROKES } from '../contentShared';
import { type EraserMode } from '../strokeGeometry';

export interface UseDrawingStateOptions {
    theme: ThemeName;
    group: ProjectGroup;
    groupRef: React.RefObject<ProjectGroup>;
    onUpdateGroupProps: (groupId: string, props: Record<string, any>) => void;
    onUndo: () => void;
    onRedo: () => void;
}

export function useDrawingState({ theme, group, groupRef, onUpdateGroupProps, onUndo, onRedo }: UseDrawingStateOptions) {
    const [isDrawingMode, setIsDrawingMode] = useState(false);
    const [isEraserMode, setIsEraserMode] = useState(false);
    const [brushColor, setBrushColor] = useState(() => (theme === 'dark' ? '#e2e8f0' : '#1e293b'));
    const [brushSize, setBrushSize] = useState(6);
    const [highlighterColor, setHighlighterColor] = useState('#facc15');
    const [highlighterSize, setHighlighterSize] = useState(24);
    const [activeStrokeTool, setActiveStrokeTool] = useState<StrokeTool>('pen');
    const [screenAdaptiveBrush, setScreenAdaptiveBrush] = useState(false);
    const [eraserSize, setEraserSize] = useState(18);
    const [eraserMode, setEraserMode] = useState<EraserMode>('stroke');
    const [drawingLayer, setDrawingLayer] = useState<DrawingLayer>('front');
    const [showBrushSettings, setShowBrushSettings] = useState(false);
    const [activeShapeTool, setActiveShapeTool] = useState<ShapeType | null>(null);
    const [shapeFilled, setShapeFilled] = useState(false);

    // 切换画板/文件夹时自动退出绘制模式，防止切板后误画
    const prevBoardGroupIdRef = useRef<string | undefined>(group?.id);
    useEffect(() => {
      const nextGroupId = group?.id;
      if (prevBoardGroupIdRef.current && nextGroupId && prevBoardGroupIdRef.current !== nextGroupId) {
        setIsDrawingMode(false);
        setIsEraserMode(false);
        setActiveShapeTool(null);
        setShowBrushSettings(false);
      }
      prevBoardGroupIdRef.current = nextGroupId;
    }, [group?.id]);

    // 浅/深色主题切换时，若当前是默认墨色笔刷，自动跟随切换以保证对比度
    useEffect(() => {
      setBrushColor(prev => {
        if (theme === 'dark' && prev === '#1e293b') return '#e2e8f0';
        if (theme === 'light' && (prev === '#e2e8f0' || prev === '#e2e2e2')) return '#1e293b';
        return prev;
      });
    }, [theme]);

    const drawingStrokes = group?.strokes || EMPTY_STROKES;
    const drawingShapes = group?.shapes || EMPTY_SHAPES;

    const setDrawingData = useCallback((updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[] }) => {
      const currentGroup = groupRef.current;
      if (!currentGroup || !onUpdateGroupProps) return;
      onUpdateGroupProps(currentGroup.id, updates);
    }, [onUpdateGroupProps]);

    const setDrawingStrokes = useCallback((nextOrUpdater: DrawingStroke[] | ((prev: DrawingStroke[]) => DrawingStroke[])) => {
      const currentGroup = groupRef.current;
      if (!currentGroup || !onUpdateGroupProps) return;
      const prev = currentGroup.strokes || EMPTY_STROKES;
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      onUpdateGroupProps(currentGroup.id, { strokes: next });
    }, [onUpdateGroupProps]);

    const setDrawingShapes = useCallback((nextOrUpdater: DrawingShape[] | ((prev: DrawingShape[]) => DrawingShape[])) => {
      const currentGroup = groupRef.current;
      if (!currentGroup || !onUpdateGroupProps) return;
      const prev = currentGroup.shapes || EMPTY_SHAPES;
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      onUpdateGroupProps(currentGroup.id, { shapes: next });
    }, [onUpdateGroupProps]);

    const handleUndoCanvas = useCallback(() => {
      if (onUndo) onUndo();
      else document.dispatchEvent(new Event('app-undo'));
    }, [onUndo]);

    const handleRedoCanvas = useCallback(() => {
      if (onRedo) onRedo();
      else document.dispatchEvent(new Event('app-redo'));
    }, [onRedo]);

    return {
      drawingShapes, isDrawingMode, setShowBrushSettings, drawingStrokes, setBrushColor, setBrushSize,
      setDrawingLayer, setShapeFilled, setDrawingData, isEraserMode, activeShapeTool, activeStrokeTool,
      highlighterColor, brushColor, highlighterSize, brushSize, setHighlighterColor, setHighlighterSize,
      setDrawingShapes, setIsDrawingMode, setIsEraserMode, setActiveShapeTool, setActiveStrokeTool,
      handleUndoCanvas, handleRedoCanvas, eraserSize, setEraserSize, eraserMode, setEraserMode, drawingLayer,
      screenAdaptiveBrush, setScreenAdaptiveBrush, showBrushSettings, shapeFilled, setDrawingStrokes,
    };
}
