import { MotionValue } from 'motion/react';
import React from 'react';
import { CanvasFrame, SecretItem as Card, DrawingLayer, DrawingShape, DrawingStroke, ProjectGroup, ShapeType, StrokeTool } from '../../types';
import { type FrameRectEntry } from '../../utils/canvasFrames';
import { LinkedGroupSummary } from '../cards/cardShared';
import { renderCanvasBackdrop } from './CanvasBackdrop';
import { renderCardLayer } from './CardLayer';
import { renderGridView } from './GridView';
import { MindmapNodeVisualMeta } from './mindmapEngine';
import { PlacementOverlay } from './PlacementOverlay';
import type { PlacementState } from './placementUtils';
import { renderSelectionToolbar } from './SelectionToolbar';
import { BoxBounds } from './shapeGeometry';
import { EraserMode } from './strokeGeometry';

export interface RenderBoardSurfaceOptions {
    viewMode: "grid" | "canvas";
    outerScrollRef: React.RefObject<HTMLDivElement>;
    isViewportPanning: boolean;
    canvasPointerRef: React.MutableRefObject<{ x: number; y: number; } | null>;
    isDrawingMode: boolean;
    isEraserMode: boolean;
    activeShapeTool: ShapeType | null;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    hiddenCardIdsRef: React.MutableRefObject<Set<string>>;
    selectFrame: (id: string | null, additive?: boolean) => void;
    setFrameMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; frameId?: string; cardIds?: string[]; canvasPoint?: { x: number; y: number; }; } | null>>;
    screenToCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number; };
    setIsAdding: React.Dispatch<React.SetStateAction<boolean>>;
    cameraX: MotionValue<number>;
    cameraY: MotionValue<number>;
    canvasScaleMV: MotionValue<number>;
    emptyCanvas: boolean;
    isBoxSelecting: boolean;
    placement: PlacementState | null;
    isTodoMatrixOpen: boolean;
    cameraXRef: React.MutableRefObject<number>;
    cameraYRef: React.MutableRefObject<number>;
    spaceHeldRef: React.MutableRefObject<boolean>;
    onCommitStamp: (
      geometry: { x: number; y: number; width: number; height: number },
      shiftKey: boolean
    ) => void;
    onCaptionWidthDragChange: (active: boolean) => void;
    activeToolbarColor: string;
    activeToolbarSize: number;
    drawingStrokes: DrawingStroke[];
    setDrawingStrokes: (nextOrUpdater: DrawingStroke[] | ((prev: DrawingStroke[]) => DrawingStroke[])) => void;
    eraserSize: number;
    eraserMode: EraserMode;
    drawingShapes: DrawingShape[];
    setDrawingShapes: (nextOrUpdater: DrawingShape[] | ((prev: DrawingShape[]) => DrawingShape[])) => void;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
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
    selectionToolbarElRef: React.RefObject<HTMLDivElement>;
    selectionCount: number;
    selectedCards: Card[];
    selectedDrawingCount: number;
    showBrushSettings: boolean;
    onToggleBrushSettings: () => void;
    createCanvasFrame: (cardIds: string[]) => void;
    handleAlignLeft: () => void;
    handleAlignRight: () => void;
    handleAlignTop: () => void;
    handleAlignBottom: () => void;
    handleArrangeHorizontal: () => void;
    handleArrangeVertical: () => void;
    handleArrangeGridSelected: (sortBy?: "position" | "name" | "count") => void;
    handleDeleteSelection: () => void;
    isCanvasTransforming: boolean;
    canvasBgElRef: React.RefObject<HTMLDivElement>;
    isCardOverview: boolean;
    canvasRasterKey: number;
    cardVisualGap: number;
    cardFrameInset: number;
    canvasItems: Card[];
    frameRects: FrameRectEntry[];
    frameRectsRef: React.MutableRefObject<FrameRectEntry[]>;
    selectedFrameIds: Set<string>;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    renamingFrameId: string | null;
    snapMode: boolean;
    canvasScaleRef: React.MutableRefObject<number>;
    updateFrame: (frameId: string, updates: Partial<CanvasFrame> | null) => void;
    setRenamingFrameId: React.Dispatch<React.SetStateAction<string | null>>;
    onMoveCanvasFrame?: (groupId: string, frameId: string, dx: number, dy: number) => void;
    handleMoveSelection: (dx: number, dy: number) => void;
    group: ProjectGroup;
    snapGuideLineRefs: React.RefObject<SVGLineElement[]>;
    selectionBoxElRef: React.RefObject<HTMLDivElement>;
    selectionOverlayElRef: React.RefObject<HTMLDivElement>;
    guideVElRef: React.RefObject<HTMLDivElement>;
    guideHElRef: React.RefObject<HTMLDivElement>;
    visibleItems: Card[];
    selectedIds: Set<string>;
    isSimplifiedLod: boolean;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    handleUpdateCard: (itemId: string, updates: Partial<Card>) => void;
    onUpdateItemSilent: (itemId: string, updates: Partial<Card>) => void;
    onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
    handleDuplicateCards: (targetIds?: string[]) => void;
    handleAddChildForCard: (item: Card, pendingValue?: string) => void;
    handleAddSiblingForCard: (item: Card, pendingValue?: string) => void;
    handleRelayoutMindmap: (targetNodeId?: string) => void;
    handleDropMindmapNode: (draggedId: string, dropCenter: { x: number; y: number; }, targetParentId?: string | null) => void;
    handleExportMindmapMarkdown: (nodeId: string) => void;
    handleConvertCardToMindmap: (card: Card) => void;
    mindmapVisualMetaMap: Map<string, MindmapNodeVisualMeta>;
    draggedOriginsRef: React.RefObject<Record<string, { x: number; y: number; }>>;
    handleCopy: (text: string) => void;
    handleDeleteSingleCard: (itemId: string) => void;
    handleUpdateMultipleItems: (dx: number, dy: number) => void;
    handleMoveCardsFromCanvas: (itemIds: string[], targetGroupId: string) => number;
    handleEdgeAutoPan: (clientX: number, clientY: number) => { actualScreenDx: number; actualScreenDy: number; };
    allItemsRef: React.RefObject<Card[]>;
    setGuidesManually: (newGuides: { type: "h" | "v"; pos: number; }[]) => void;
    noOverlap: boolean;
    autoLayout: boolean;
    textEditRequest: { id: string; token: number; };
    onSetActiveGroup: (groupId: string) => void;
    linkedGroupSummaryMap: Map<string, LinkedGroupSummary>;
    sidebarTasks: ProjectGroup[];
    onUpdateGroupProps: (groupId: string, props: Record<string, any>) => void;
    isAdding: boolean;
    confirmFolderDelete: (ids: string[], confirm: () => void) => void;
    onDeleteItem: (itemId: string) => void;
}

export function renderBoardSurface({
    viewMode,
    outerScrollRef,
    isViewportPanning,
    canvasPointerRef,
    isDrawingMode,
    isEraserMode,
    activeShapeTool,
    selectedIdsRef,
    hiddenCardIdsRef,
    selectFrame,
    setFrameMenu,
    screenToCanvasPoint,
    setIsAdding,
    cameraX,
    cameraY,
    canvasScaleMV,
    emptyCanvas,
    isBoxSelecting,
    placement,
    isTodoMatrixOpen,
    cameraXRef,
    cameraYRef,
    spaceHeldRef,
    onCommitStamp,
    onCaptionWidthDragChange,
    activeToolbarColor,
    activeToolbarSize,
    drawingStrokes,
    setDrawingStrokes,
    eraserSize,
    eraserMode,
    drawingShapes,
    setDrawingShapes,
    setDrawingData,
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
    selectionToolbarElRef,
    selectionCount,
    selectedCards,
    selectedDrawingCount,
    showBrushSettings,
    onToggleBrushSettings,
    createCanvasFrame,
    handleAlignLeft,
    handleAlignRight,
    handleAlignTop,
    handleAlignBottom,
    handleArrangeHorizontal,
    handleArrangeVertical,
    handleArrangeGridSelected,
    handleDeleteSelection,
    isCanvasTransforming,
    canvasBgElRef,
    isCardOverview,
    canvasRasterKey,
    cardVisualGap,
    cardFrameInset,
    canvasItems,
    frameRects,
    frameRectsRef,
    selectedFrameIds,
    selectedFrameIdsRef,
    setSelectedFrameIds,
    renamingFrameId,
    snapMode,
    canvasScaleRef,
    updateFrame,
    setRenamingFrameId,
    onMoveCanvasFrame,
    handleMoveSelection,
    group,
    snapGuideLineRefs,
    selectionBoxElRef,
    selectionOverlayElRef,
    guideVElRef,
    guideHElRef,
    visibleItems,
    selectedIds,
    isSimplifiedLod,
    setSelectedIds,
    selectedShapeIdsRef,
    setSelectedShapeIds,
    selectedStrokeIdsRef,
    setSelectedStrokeIds,
    setShowBrushSettings,
    handleUpdateCard,
    onUpdateItemSilent,
    onUpdateItem,
    handleDuplicateCards,
    handleAddChildForCard,
    handleAddSiblingForCard,
    handleRelayoutMindmap,
    handleDropMindmapNode,
    handleExportMindmapMarkdown,
    handleConvertCardToMindmap,
    mindmapVisualMetaMap,
    draggedOriginsRef,
    handleCopy,
    handleDeleteSingleCard,
    handleUpdateMultipleItems,
    handleMoveCardsFromCanvas,
    handleEdgeAutoPan,
    allItemsRef,
    setGuidesManually,
    noOverlap,
    autoLayout,
    textEditRequest,
    onSetActiveGroup,
    linkedGroupSummaryMap,
    sidebarTasks,
    onUpdateGroupProps,
    isAdding,
    confirmFolderDelete,
    onDeleteItem,
}: RenderBoardSurfaceOptions) {
    return (
        <div
          className={`min-w-0 min-h-0 flex-1 relative isolate z-0 ${viewMode === 'canvas' ? 'overflow-clip' : 'desk-pad overflow-y-auto custom-scrollbar-mac'}`}
          ref={outerScrollRef}
          data-viewport-panning={isViewportPanning ? 'true' : 'false'}
          onPointerMoveCapture={event => {
            if (event.pointerType !== 'touch') canvasPointerRef.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerLeave={() => { canvasPointerRef.current = null; }}
          onPointerDownCapture={event => {
            if (event.pointerType !== 'touch') canvasPointerRef.current = { x: event.clientX, y: event.clientY };
          }}
          onContextMenuCapture={event => {
            if (viewMode !== 'canvas' || isDrawingMode || isEraserMode || activeShapeTool) return;
            if (placement?.phase === 'stamp') {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            const target = event.target as Element;
            if (target.closest('input, textarea, [contenteditable="true"], .toolbar-container')) return;
            const frameId = target.closest<HTMLElement>('[data-canvas-frame]')?.dataset.canvasFrame;
            const targetCard = target.closest<HTMLElement>('[data-item-id]')?.dataset.itemId;
            const ids = Array.from(selectedIdsRef.current).filter(id => !hiddenCardIdsRef.current.has(id));
            if (frameId) {
              event.preventDefault();
              event.stopPropagation();
              selectFrame(frameId);
              setFrameMenu({ x: Math.max(4, Math.min(event.clientX, window.innerWidth - 208)), y: Math.max(4, Math.min(event.clientY, window.innerHeight - 210)), frameId });
              return;
            }
            if (ids.length >= 2 && (!targetCard || selectedIdsRef.current.has(targetCard))) {
              event.preventDefault();
              event.stopPropagation();
              setFrameMenu({ x: Math.max(4, Math.min(event.clientX, window.innerWidth - 208)), y: Math.max(4, Math.min(event.clientY, window.innerHeight - 190)), cardIds: ids });
              return;
            }
            if (!targetCard) {
              event.preventDefault();
              event.stopPropagation();
              const pt = screenToCanvasPoint(event.clientX, event.clientY);
              setFrameMenu({
                x: Math.max(4, Math.min(event.clientX, window.innerWidth - 216)),
                y: Math.max(4, Math.min(event.clientY, window.innerHeight - 220)),
                canvasPoint: { x: Math.round(pt.x), y: Math.round(pt.y) },
              });
            }
          }}
          onPointerDown={(e) => {
            if (viewMode !== 'canvas' && e.target === e.currentTarget) {
              setIsAdding(false);
            }
          }}
        >
          {/* Canvas View */}
          {viewMode === 'canvas' ? (
            renderCanvasBackdrop({
                cameraX,
                cameraY,
                canvasScaleMV,
                outerScrollRef,
                emptyCanvas,
                isDrawingMode,
                isBoxSelecting,
                isPlacingObject: Boolean(placement && placement.phase !== 'pending'),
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
            })
          ) : null}

          {selectionBounds && (
            renderSelectionToolbar({
                selectionToolbarElRef,
                selectionCount,
                selectedCards,
                selectedDrawingCount,
                showBrushSettings,
                onToggleBrushSettings,
                createCanvasFrame,
                handleAlignLeft,
                handleAlignRight,
                handleAlignTop,
                handleAlignBottom,
                handleArrangeHorizontal,
                handleArrangeVertical,
                handleArrangeGridSelected,
                handleDeleteSelection,
            })
          )}

          {viewMode === 'canvas' ? (
            renderCardLayer({
                cameraX,
                cameraY,
                canvasScaleMV,
                isCanvasTransforming,
                canvasBgElRef,
                isCardOverview,
                canvasRasterKey,
                cardVisualGap,
                cardFrameInset,
                canvasItems,
                frameRects,
                frameRectsRef,
                hiddenCardIdsRef,
                selectedFrameIds,
                selectedFrameIdsRef,
                setSelectedFrameIds,
                renamingFrameId,
                snapMode,
                canvasScaleRef,
                selectFrame,
                updateFrame,
                setRenamingFrameId,
                onMoveCanvasFrame,
                handleMoveSelection,
                group,
                snapGuideLineRefs,
                selectionBoxElRef,
                selectionBounds,
                selectionOverlayElRef,
                guideVElRef,
                guideHElRef,
                visibleItems,
                selectedIds,
                isSimplifiedLod,
                setSelectedIds,
                selectedIdsRef,
                selectedShapeIdsRef,
                setSelectedShapeIds,
                selectedStrokeIdsRef,
                setSelectedStrokeIds,
                setShowBrushSettings,
                handleUpdateCard,
                onUpdateItemSilent,
                onUpdateItem,
                handleDuplicateCards,
                handleAddChildForCard,
                handleAddSiblingForCard,
                handleRelayoutMindmap,
                handleDropMindmapNode,
                handleExportMindmapMarkdown,
                handleConvertCardToMindmap,
                mindmapVisualMetaMap,
                draggedOriginsRef,
                handleCopy,
                handleDeleteSingleCard,
                handleUpdateMultipleItems,
                handleMoveCardsFromCanvas,
                handleEdgeAutoPan,
                allItemsRef,
                setGuidesManually,
                noOverlap,
                autoLayout,
                textEditRequest,
                onSetActiveGroup,
                linkedGroupSummaryMap,
                sidebarTasks,
                onUpdateGroupProps,
            })
          ) : (
            /* List / Grid View */
            renderGridView({
                viewMode,
                group,
                isAdding,
                canvasItems,
                handleCopy,
                confirmFolderDelete,
                onDeleteItem,
                onUpdateItem,
                onUpdateItemSilent,
                onSetActiveGroup,
                linkedGroupSummaryMap,
                sidebarTasks,
                onUpdateGroupProps,
            })
          )}

          {viewMode === 'canvas' && placement?.phase === 'stamp' && !isTodoMatrixOpen && (
            <PlacementOverlay
              type={placement.type}
              snapMode={snapMode}
              cameraXRef={cameraXRef}
              cameraYRef={cameraYRef}
              canvasScaleRef={canvasScaleRef}
              spaceHeldRef={spaceHeldRef}
              toCanvas={screenToCanvasPoint}
              onCommit={onCommitStamp}
              onCaptionWidthDragChange={onCaptionWidthDragChange}
            />
          )}
        </div>
    );
}
