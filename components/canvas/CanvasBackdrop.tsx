import { Layers } from 'lucide-react';
import { MotionValue } from 'motion/react';
import React from 'react';
import { SecretItem as Card, DrawingLayer, DrawingShape, DrawingStroke, ItemType, ShapeType, StrokeTool } from '../../types';
import { DrawingCanvas } from '../DrawingCanvas';
import { CanvasMinimap, GridCanvas } from './';
import { RecoverableCanvas } from './RecoverableCanvas';
import { BoxBounds } from './shapeGeometry';
import { EraserMode } from './strokeGeometry';

export interface RenderCanvasBackdropOptions {
    cameraX: MotionValue<number>;
    cameraY: MotionValue<number>;
    canvasScaleMV: MotionValue<number>;
    outerScrollRef: React.RefObject<HTMLDivElement>;
    emptyCanvas: boolean;
    isDrawingMode: boolean;
    isBoxSelecting: boolean;
    ghostDrag: { type: ItemType; x: number; y: number; startX: number; startY: number; };
    activeToolbarColor: string;
    activeToolbarSize: number;
    drawingStrokes: DrawingStroke[];
    setDrawingStrokes: (nextOrUpdater: DrawingStroke[] | ((prev: DrawingStroke[]) => DrawingStroke[])) => void;
    isEraserMode: boolean;
    eraserSize: number;
    eraserMode: EraserMode;
    drawingShapes: DrawingShape[];
    setDrawingShapes: (nextOrUpdater: DrawingShape[] | ((prev: DrawingShape[]) => DrawingShape[])) => void;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
    activeShapeTool: ShapeType;
    activeStrokeTool: StrokeTool;
    screenAdaptiveBrush: boolean;
    shapeFilled: boolean;
    drawingLayer: DrawingLayer;
    selectedShapeIds: Set<string>;
    selectedStrokeIds: Set<string>;
    selectionBounds: BoxBounds;
    fitItems: Card[];
    setCameraTransform: (x: number, y: number, scale?: number) => { x: number; y: number; };
    showMinimap: boolean;
}

export function renderCanvasBackdrop({
    cameraX,
    cameraY,
    canvasScaleMV,
    outerScrollRef,
    emptyCanvas,
    isDrawingMode,
    isBoxSelecting,
    ghostDrag,
    activeToolbarColor,
    activeToolbarSize,
    drawingStrokes,
    setDrawingStrokes,
    isEraserMode,
    eraserSize,
    eraserMode,
    drawingShapes,
    setDrawingShapes,
    setDrawingData,
    activeShapeTool,
    activeStrokeTool,
    screenAdaptiveBrush,
    shapeFilled,
    drawingLayer,
    selectedShapeIds,
    selectedStrokeIds,
    selectionBounds,
    fitItems,
    setCameraTransform,
    showMinimap,
}: RenderCanvasBackdropOptions) {
    return (
        <>
          <div
            className="canvas-ground pointer-events-none absolute inset-0 z-0"
          />
          <RecoverableCanvas>
            <GridCanvas
              cameraX={cameraX}
              cameraY={cameraY}
              canvasScaleMV={canvasScaleMV}
              containerRef={outerScrollRef}
            />
          </RecoverableCanvas>
          {emptyCanvas && !isDrawingMode && !isBoxSelecting && !ghostDrag && (
            <div className="blank-board pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 select-none">
              <div className="empty-sheets mb-2"><Layers size={24} /></div>
              <p className="text-sm font-medium text-foreground">从第一张卡片开始</p>
              <p className="text-list text-muted-foreground">点击或拖出下方工具，也可以直接粘贴文字和图片</p>
            </div>
          )}
          <RecoverableCanvas>
          <DrawingCanvas
            cameraX={cameraX}
            cameraY={cameraY}
            canvasScaleMV={canvasScaleMV}
            containerRef={outerScrollRef}
            isDrawing={isDrawingMode}
            brushColor={activeToolbarColor}
            brushSize={activeToolbarSize}
            strokes={drawingStrokes}
            onStrokesChange={setDrawingStrokes}
            isErasing={isEraserMode}
            eraserSize={eraserSize}
            eraserMode={eraserMode}
            shapes={drawingShapes}
            onShapesChange={setDrawingShapes}
            onDrawingDataChange={setDrawingData}
            activeShapeTool={activeShapeTool}
            activeStrokeTool={activeStrokeTool}
            screenAdaptiveBrush={screenAdaptiveBrush}
            shapeFilled={shapeFilled}
            drawingLayer={drawingLayer}
            selectedShapeIds={selectedShapeIds}
            selectedStrokeIds={selectedStrokeIds}
            showSelectionHighlight={!selectionBounds}
          />
          </RecoverableCanvas>
          <CanvasMinimap
            items={fitItems}
            shapes={drawingShapes}
            strokes={drawingStrokes}
            cameraX={cameraX}
            cameraY={cameraY}
            canvasScaleMV={canvasScaleMV}
            setCameraTransform={setCameraTransform}
            containerRef={outerScrollRef}
            collapsed={!showMinimap || emptyCanvas}
          />
        </>
    );
}
