import { AnimatePresence } from 'motion/react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CARD_FRAME_MARGIN_TOTAL,
  type CanvasPlacementOptions
} from '../boardLayout';
import { BoardActionContext } from '../store/boardActions';
import { useHarnessBridge } from '../store/harnessBridge';
import { useTheme } from '../ThemeContext';
import { SecretItem as Card, Project, ProjectGroup, WorkspaceNodeType } from '../types';
import { getSoundEnabled } from '../utils/audio';
import { isBoolean, usePreference } from '../utils/preferences';
import { AppLogo } from './AppLogo';
import { renderBoardSurface } from './canvas/BoardSurface';
import { CanvasToolbar } from './canvas/CanvasToolbar';
import { CARD_GAP_STORAGE_KEY, clampCardVisualGap } from './canvas/contentShared';
import { renderFolderMoveToast } from './canvas/FolderMoveToast';
import { renderFrameMenu } from './canvas/FrameMenu';
import { renderGhostCard } from './canvas/GhostCard';
import { useArrangeActions } from './canvas/hooks/useArrangeActions';
import { useBoardContext } from './canvas/hooks/useBoardContext';
import { useCanvasFocus } from './canvas/hooks/useCanvasFocus';
import { useCanvasFrames } from './canvas/hooks/useCanvasFrames';
import { useCanvasPaste } from './canvas/hooks/useCanvasPaste';
import { useCardCommands } from './canvas/hooks/useCardCommands';
import { useCardMoves } from './canvas/hooks/useCardMoves';
import { useCardReveal } from './canvas/hooks/useCardReveal';
import { useDrawingEdits } from './canvas/hooks/useDrawingEdits';
import { useDrawingState } from './canvas/hooks/useDrawingState';
import { useEdgeAutoPan } from './canvas/hooks/useEdgeAutoPan';
import { useFolderSummaries } from './canvas/hooks/useFolderSummaries';
import { useObjectPlacement } from './canvas/hooks/useObjectPlacement';
import { useRasterRefresh } from './canvas/hooks/useRasterRefresh';
import { useSelectionBounds } from './canvas/hooks/useSelectionBounds';
import { useSelectionSync } from './canvas/hooks/useSelectionSync';
import { useSelectionToolbarPosition } from './canvas/hooks/useSelectionToolbarPosition';
import { useSnapGuides } from './canvas/hooks/useSnapGuides';
import { useToolbarHandlers } from './canvas/hooks/useToolbarHandlers';
import { useViewportMemory } from './canvas/hooks/useViewportMemory';
import {
  type ItemBatchMutation
} from './canvas/mindmapEngine';
import { useCameraControls } from './canvas/useCameraControls';
import { useCanvasPointerEvents } from './canvas/useCanvasPointerEvents';
import { useKeyboardShortcuts } from './canvas/useKeyboardShortcuts';
import { useViewportCulling } from './canvas/useViewportCulling';
import { renderWorkspaceHeader } from './canvas/WorkspaceHeader';
import { SuperTodoBoard } from './SuperTodoBoard';
import { FolderDeleteDialog } from './workspace/FolderDeleteDialog';

// TOOL_ITEMS 已迁移至 canvas/CanvasToolbar.tsx
// 缩放纯函数（dampedZoom/clampPan/getCenteredPan 等）已迁移至 canvas/useCameraControls.ts

interface ContentAreaProps {
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
  allProjects?: Project[];
  projectName?: string;
  group: ProjectGroup | null;
  onAddItem: (item: Card, options?: CanvasPlacementOptions) => void;
  onAddItems?: (items: Card[], options?: CanvasPlacementOptions) => void;
  onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
  onUpdateItemSilent?: (itemId: string, updates: Partial<Card>) => void;
  onUpdateItems?: (updates: { id: string, updates: Partial<Card> }[]) => void;
  onMutateItems?: (mutation: ItemBatchMutation, addOptions?: CanvasPlacementOptions) => void;
  onDeleteItem: (itemId: string) => void;
  onMoveItemsToGroup?: (itemIds: string[], targetGroupId: string) => number;
  // ── 空间文件夹树操作 & Harness 桥接 ──
  taskTreeGroups?: ProjectGroup[];
  isWorkspaceReady?: boolean;
  activeProjectId?: string | null;
  activeGroupId?: string | null;
  onAddGroup?: (name: string, parentId?: string, props?: { startDate?: string; dueDate?: string; description?: string; position?: { x: number; y: number } }) => string;
  onCreateWorkspaceGroup?: (name: string, parentId?: string, nodeType?: WorkspaceNodeType, options?: { stayInCurrent?: boolean; position?: { x: number; y: number } }) => string;
  onDeleteGroup?: (groupId: string) => void;
  onUpdateGroupProps?: (groupId: string, props: Record<string, any>) => void;
  onMoveCanvasFrame?: (groupId: string, frameId: string, dx: number, dy: number) => void;
  onSetActiveGroup?: (groupId: string) => void;
  onImportProject?: (project: Project, options?: { open?: boolean }) => { projectId: string; boardId: string | null };
  onAppendBoards?: (groups: ProjectGroup[], options?: { projectId?: string; open?: boolean }) => { projectId: string; boardId: string | null; addedCount: number } | null;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}
export const CANVAS_RASTER_REFRESH_DELAY_MS = 160;
export const selectionActionClass = 'flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground';

export const ContentArea: React.FC<ContentAreaProps> = ({
  allProjects,
  sidebarHidden, onToggleSidebar,
  projectName = '当前项目',
  group,
  onAddItem,
  onAddItems,
  onDeleteItem,
  onUpdateItem,
  onUpdateItemSilent,
  onUpdateItems,
  onMutateItems,
  onMoveItemsToGroup,
  taskTreeGroups,
  isWorkspaceReady = true,
  activeProjectId,
  activeGroupId: activeGroupIdProp,
  onAddGroup,
  onCreateWorkspaceGroup,
  onDeleteGroup,
  onUpdateGroupProps,
  onMoveCanvasFrame,
  onSetActiveGroup,
  onImportProject,
  onAppendBoards,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  const [viewMode, setViewMode] = usePreference<'grid' | 'canvas'>('supercanvas-view-mode', 'canvas',
    (value): value is 'grid' | 'canvas' => value === 'grid' || value === 'canvas');
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [snapMode, setSnapMode] = usePreference('supercanvas-snap', true, isBoolean);
  const [noOverlap, setNoOverlap] = usePreference('supercanvas-no-overlap', false, isBoolean);
  const [autoLayout, setAutoLayout] = usePreference('supercanvas-mindmap-layout', true, isBoolean);
  const [cardVisualGap, setCardVisualGap] = useState(() => {
    if (typeof window === 'undefined') return CARD_FRAME_MARGIN_TOTAL;
    const saved = window.localStorage.getItem(CARD_GAP_STORAGE_KEY);
    return saved == null ? CARD_FRAME_MARGIN_TOTAL : clampCardVisualGap(Number(saved));
  });
  const cardVisualGapRef = useRef(cardVisualGap);
  cardVisualGapRef.current = cardVisualGap;
  const cardFrameInset = cardVisualGap / 2;
  const canvasBgElRef = useRef<HTMLDivElement>(null);
  const gapValueLabelRef = useRef<HTMLSpanElement>(null);

  const applyAtomicItemMutation = useCallback((mutation: ItemBatchMutation) => {
    if (onMutateItems) {
      onMutateItems(mutation, { preservePosition: true });
      return;
    }
    if (mutation.removeIds?.length) {
      mutation.removeIds.forEach(id => onDeleteItem(id));
    }
    if (mutation.add?.length) {
      if (onAddItems) onAddItems(mutation.add, { preservePosition: true });
      else mutation.add.forEach(item => onAddItem(item, { preservePosition: true }));
    }
    if (mutation.updates?.length) {
      if (onUpdateItems) onUpdateItems(mutation.updates);
      else mutation.updates.forEach(u => onUpdateItem(u.id, u.updates));
    }
  }, [onMutateItems, onDeleteItem, onAddItems, onAddItem, onUpdateItems, onUpdateItem]);

  const { theme } = useTheme();
  const [isAdding, setIsAdding] = useState(false);
  const [isTodoMatrixOpen, setIsTodoMatrixOpen] = useState(false);
  const [soundEnabled, setSoundEnabledState] = useState(() => getSoundEnabled());
  const [showMinimap, setShowMinimap] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('supercanvas-show-minimap');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [folderMoveToast, setFolderMoveToast] = useState<{
    count: number;
    targetGroupId: string;
    targetName: string;
  } | null>(null);

  useEffect(() => {
    if (!folderMoveToast) return;
    const timer = setTimeout(() => setFolderMoveToast(null), 4500);
    return () => clearTimeout(timer);
  }, [folderMoveToast]);

  // Keep group in a ref for access in native event listeners (avoid stale closures)
  const groupRef = useRef(group);
  groupRef.current = group;

  // ── 画笔与形状系统状态（持久化到当前 ProjectGroup） ──
  const {
    drawingShapes, isDrawingMode, setShowBrushSettings, drawingStrokes, setBrushColor, setBrushSize,
    setDrawingLayer, setShapeFilled, setDrawingData, isEraserMode, activeShapeTool, activeStrokeTool,
    highlighterColor, brushColor, highlighterSize, brushSize, setHighlighterColor, setHighlighterSize,
    setDrawingShapes, setIsDrawingMode, setIsEraserMode, setActiveShapeTool, setActiveStrokeTool,
    handleUndoCanvas, handleRedoCanvas, eraserSize, setEraserSize, eraserMode, setEraserMode, drawingLayer,
    screenAdaptiveBrush, setScreenAdaptiveBrush, showBrushSettings, shapeFilled, setDrawingStrokes,
  } = useDrawingState({ theme, group, groupRef, onUpdateGroupProps, onUndo, onRedo });

  const outerScrollRef = useRef<HTMLDivElement>(null);
  const canvasPointerRef = useRef<{ x: number; y: number } | null>(null);
  const latestPasteRef = useRef(0);

  const selectionBoxRef = useRef<{ startX: number, startY: number, endX: number, endY: number } | null>(null);
  const selectionBoxElRef = useRef<HTMLDivElement>(null);
  const guideVElRef = useRef<HTMLDivElement>(null);
  const guideHElRef = useRef<HTMLDivElement>(null);
  const snapGuideLineRefs = useRef<(SVGLineElement | null)[]>([]);
  const layoutCacheRef = useRef<Record<string, { w: number, h: number }>>({});
  const boxSelectFrameRef = useRef<number | null>(null); // rAF throttle for box-select hit-test
  const selectedIdsRef = useRef<Set<string>>(new Set()); // mirror for dirty-check without re-render
  const selectedFrameIdsRef = useRef<Set<string>>(new Set());
  const selectedShapeIdsRef = useRef<Set<string>>(new Set());
  const selectedStrokeIdsRef = useRef<Set<string>>(new Set());
  const allItemsRef = useRef<Card[]>(group?.items || []); // stable ref for DraggableItem — avoids memo invalidation

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedFrameIds, setSelectedFrameIds] = useState<Set<string>>(new Set());
  const [selectedShapeIds, setSelectedShapeIds] = useState<Set<string>>(new Set());
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(new Set());
  const [textEditRequest, setTextEditRequest] = useState<{ id: string; token: number } | null>(null);
  const [renamingFrameId, setRenamingFrameId] = useState<string | null>(null);
  const [frameMenu, setFrameMenu] = useState<{ x: number; y: number; frameId?: string; cardIds?: string[]; canvasPoint?: { x: number; y: number } } | null>(null);
  const groupUpdaterRef = useRef(onUpdateGroupProps);
  groupUpdaterRef.current = onUpdateGroupProps;
  const {
    canvasItems, fitItemsRef, hiddenCardIdsRef, selectFrame, updateFrame, fitItems, createCanvasFrame,
    frameRects, frameRectsRef, mindmapVisualMetaMap,
  } = useCanvasFrames({
    group, selectedFrameIdsRef, setSelectedFrameIds, selectedIdsRef, setSelectedIds, selectedShapeIdsRef,
    setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds, setShowBrushSettings, groupRef,
    groupUpdaterRef,
  });

  // Keep ref in sync with state
  useSelectionSync({
    selectedIdsRef, selectedIds, selectedFrameIdsRef, selectedFrameIds, setSelectedFrameIds,
    canvasFrames: group?.canvasFrames, selectedShapeIdsRef, selectedShapeIds, selectedStrokeIdsRef,
    selectedStrokeIds, allItemsRef, canvasItems, drawingShapes, setSelectedShapeIds, isDrawingMode,
    setShowBrushSettings, drawingStrokes, setSelectedStrokeIds,
  });

  const {
    handleDeleteSelectedDrawings, handleDuplicateDrawings, handleSyncBrushFromShape,
    handleSyncBrushFromStroke, activeToolbarColor, handleBrushColorChange, activeToolbarSize,
    handleBrushSizeChange, handleDrawingLayerChange, handleShapeFilledChange, hasSelectedFillableShape,
  } = useDrawingEdits({
    setBrushColor, setBrushSize, setDrawingLayer, setShapeFilled, isDrawingMode, selectedShapeIdsRef,
    selectedStrokeIdsRef, groupRef, setDrawingData, isEraserMode, activeShapeTool, activeStrokeTool,
    highlighterColor, brushColor, highlighterSize, brushSize, setHighlighterColor, setHighlighterSize,
    setDrawingShapes, setSelectedShapeIds, setSelectedStrokeIds, setShowBrushSettings, selectedShapeIds,
    drawingShapes,
  });

  // 高频拖拽中的吸附线直接更新 SVG，避免每帧触发 ContentArea 重渲染
  const { updateSelectionBoxStyle, setGuidesManually } = useSnapGuides({ snapGuideLineRefs, selectionBoxElRef, guideVElRef, guideHElRef });

  // Canvas interaction refs
  const draggedOriginsRef = useRef<Record<string, { x: number, y: number }>>({});
  const pointerDownOnCanvasRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const isBoxSelectingRef = useRef(false);
  const [isBoxSelecting, setIsBoxSelecting] = useState(false);

  // Pan state
  const isPanningRef = useRef(false);
  const panStartRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const spaceHeldRef = useRef(false);

  // ---- 相机/缩放控制（已提取至 canvas/useCameraControls.ts）----
  const {
    cameraX, cameraY, canvasScaleMV,
    canvasScale, isViewportPanning,
    canvasScaleRef, cameraXRef, cameraYRef,
    pendingWheelRef, wheelFrameRef,
    setViewportPanningActive, setCameraTransform,
    applyPanDeltaSync,
    screenToCanvasPoint, getViewportCenterCanvasPoint,
    zoomAtClientPoint, handleZoomCenter, scrollToCenter, handleZoomToFit, restoreScale,
  } = useCameraControls({ containerRef: outerScrollRef, groupRef, fitItemsRef, cardVisualGap });

  const { lastRasterScaleRef, isCardOverview, isCanvasTransforming, canvasRasterKey } = useRasterRefresh({
    canvasScaleRef, isViewportPanning, canvasScale, canvasScaleMV, outerScrollRef, viewMode, group,
  });

  // ---- 画布视图状态记忆（按 group.id 保存 camera x / y / scale）----
  useViewportMemory({
    handleZoomToFit, outerScrollRef, cameraXRef, cameraYRef, canvasScaleRef, isWorkspaceReady, viewMode,
    group, fitItemsRef, groupRef, lastRasterScaleRef, restoreScale, setCameraTransform,
  });

  const {
    handleDeleteSelection, handleDeleteCards, handleDuplicateCards, handleAddChildForCard,
    handleAddSiblingForCard, handleNavigateMindmap, handleUpdateCard, handleRelayoutMindmap,
    handleDropMindmapNode, handleExportMindmapMarkdown, handleConvertCardToMindmap, handleDeleteSingleCard,
    confirmFolderDelete, pendingDelete, setPendingDelete,
  } = useCardCommands({
    groupRef, selectedIdsRef, selectedFrameIdsRef, setSelectedFrameIds, snapMode, onAddItems, onAddItem,
    setSelectedIds, autoLayout, applyAtomicItemMutation, taskTreeGroups, handleDeleteSelectedDrawings,
    onUpdateItem,
  });

  // ---- 全局键盘快捷键（已提取至 canvas/useKeyboardShortcuts.ts）----
  useKeyboardShortcuts({
    viewMode,
    selectedIds,
    selectedIdsRef,
    selectedFrameIdsRef,
    setSelectedFrameIds,
    selectedShapeIdsRef,
    setSelectedShapeIds,
    selectedStrokeIdsRef,
    setSelectedStrokeIds,
    onDeleteSelectedDrawings: handleDeleteSelectedDrawings,
    groupRef,
    hiddenCardIdsRef,
    onDeleteSelection: handleDeleteSelection,
    onDeleteItems: handleDeleteCards,
    setSelectedIds,
    setTextEditRequest,
    onDuplicateCards: handleDuplicateCards,
    onDuplicateDrawings: handleDuplicateDrawings,
    onAddMindmapChild: handleAddChildForCard,
    onAddMindmapSibling: handleAddSiblingForCard,
    onNavigateMindmap: handleNavigateMindmap,
  });

  // 监听左侧栏点击某个笔记/卡片时触发的画布定位聚焦事件
  const { focusItemOnCanvas } = useCanvasFocus({
    outerScrollRef, canvasScaleRef, setCameraTransform, groupRef, viewMode, setViewMode, selectFrame,
    updateFrame, selectedFrameIdsRef, setSelectedFrameIds, selectedIdsRef, setSelectedIds, setIsAdding,
    selectedShapeIdsRef, setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds,
    setRenamingFrameId, setFrameMenu, setTextEditRequest, group,
  });

  useEffect(() => {
    if (!frameMenu) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target as Element)?.closest?.('[data-frame-menu]')) setFrameMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFrameMenu(null);
    };
    window.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('keydown', escape);
    };
  }, [frameMenu]);

  useCanvasPaste({
    groupRef, viewMode, canvasPointerRef, outerScrollRef, screenToCanvasPoint, getViewportCenterCanvasPoint,
    latestPasteRef, selectedIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef, selectedFrameIdsRef,
    onAddItems, onAddItem, viewModeRef, setSelectedIds, setSelectedShapeIds, setSelectedStrokeIds,
    setSelectedFrameIds, setShowBrushSettings, setDrawingData, cardVisualGapRef,
  });

  const { getCardSize, selectionBounds, selectionCount, selectedCards, selectedDrawingCount } = useSelectionBounds({
    cardVisualGapRef, canvasItems, selectedIds, frameRects, selectedFrameIds, drawingShapes,
    selectedShapeIds, drawingStrokes, selectedStrokeIds, viewMode, isBoxSelecting,
  });

  const handleMoveCardsFromCanvas = useCallback((itemIds: string[], targetGroupId: string): number => {
    if (!onMoveItemsToGroup || itemIds.length === 0) return 0;
    const movedCount = onMoveItemsToGroup(itemIds, targetGroupId);
    if (movedCount > 0) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        itemIds.forEach(id => next.delete(id));
        selectedIdsRef.current = next;
        return next;
      });
      const targetGroup = (taskTreeGroups || []).find(g => g.id === targetGroupId);
      setFolderMoveToast({
        count: movedCount,
        targetGroupId,
        targetName: targetGroup?.name || '目标文件夹',
      });
    }
    return movedCount;
  }, [onMoveItemsToGroup, taskTreeGroups]);

  const { getVisibleRect, revealItem } = useCardReveal({ outerScrollRef, viewModeRef, screenToCanvasPoint, groupRef, focusItemOnCanvas });

  // ── Action Layer 上下文（必须在条件 return 之前声明，保证 Hook 顺序）──
  const actionContext: BoardActionContext = useMemo(() => ({
    addItem: onAddItem,
    addItems: onAddItems,
    deleteItem: onDeleteItem,
    updateItem: onUpdateItem,
    updateItems: onUpdateItems,
    getItems: () => group?.items || [],
    getViewportCenter: getViewportCenterCanvasPoint,
    getSnapMode: () => snapMode,
    getVisibleRect,
    revealItem,
    getCardSize,
    // ── 空间文件夹（画板目录树）操作 ──
    addGroup: onAddGroup,
    deleteGroup: onDeleteGroup,
    updateGroupProps: onUpdateGroupProps,
    getGroups: () => taskTreeGroups || [],
    setActiveGroup: onSetActiveGroup,
    moveCardsToGroup: handleMoveCardsFromCanvas,
    activeBoardId: activeGroupIdProp ?? group?.id ?? undefined,
    importProject: onImportProject,
    appendBoards: onAppendBoards,
  }), [onAddItem, onAddItems, onDeleteItem, onUpdateItem, onUpdateItems, group?.items, getViewportCenterCanvasPoint, getVisibleRect, revealItem, snapMode, getCardSize, onAddGroup, onDeleteGroup, onUpdateGroupProps, taskTreeGroups, onSetActiveGroup, handleMoveCardsFromCanvas, activeGroupIdProp, group?.id, onImportProject, onAppendBoards]);

  const actionContextRef = useRef<BoardActionContext | null>(actionContext);
  actionContextRef.current = actionContext;

  // 挂载无头 Harness 接口（window.superCanvasHarness + Electron 127.0.0.1 回环接口）
  useHarnessBridge({
    projects: allProjects || [],
    activeProjectId: activeProjectId ?? null,
    activeGroupId: activeGroupIdProp ?? group?.id ?? null,
    actionContextRef,
  });

  const { handleCommitMovedCards, handleUpdateMultipleItems, handleMoveSelection } = useCardMoves({
    groupRef, draggedOriginsRef, selectedIdsRef, selectedFrameIdsRef, onUpdateItems, onUpdateItem,
    selectedShapeIdsRef, selectedStrokeIdsRef, setDrawingData,
  });

  const handleSelectCreated = useCallback((createdIds: string[]) => {
    selectFrame(null);
    const emptyShapes = new Set<string>();
    selectedShapeIdsRef.current = emptyShapes;
    setSelectedShapeIds(emptyShapes);
    const emptyStrokes = new Set<string>();
    selectedStrokeIdsRef.current = emptyStrokes;
    setSelectedStrokeIds(emptyStrokes);
    const nextIds = new Set(createdIds);
    selectedIdsRef.current = nextIds;
    setSelectedIds(nextIds);
  }, [selectFrame, setSelectedShapeIds, setSelectedStrokeIds]);

  const handleClearSelection = useCallback(() => {
    selectFrame(null);
    if (selectedIdsRef.current.size > 0) {
      const empty = new Set<string>();
      selectedIdsRef.current = empty;
      setSelectedIds(empty);
    }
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
  }, [selectFrame, setSelectedShapeIds, setSelectedStrokeIds]);

  const handleExitDrawingModes = useCallback(() => {
    setActiveShapeTool(null);
    setIsDrawingMode(false);
    setIsEraserMode(false);
    setShowBrushSettings(false);
  }, [setActiveShapeTool, setIsDrawingMode, setIsEraserMode, setShowBrushSettings]);

  const {
    placement,
    placementRef,
    activePlacementType,
    ghostCardWrapperRef,
    ghostCardInnerRef,
    ghostPathElRef,
    syncGhostDOM,
    cancelPlacement,
    handlePlacementButtonDown,
    handlePlacementPointerMove,
    handlePlacementButtonRelease,
    handleToggleStamp,
    handleStampCommit,
    handleCaptionWidthDragChange,
  } = useObjectPlacement({
    containerRef: outerScrollRef,
    cameraX,
    cameraY,
    canvasScaleMV,
    cameraXRef,
    cameraYRef,
    canvasScaleRef,
    isPanningRef,
    snapMode,
    screenToCanvasPoint,
    actionContext,
    onSelectCreated: handleSelectCreated,
    onClearSelection: handleClearSelection,
    onExitDrawingModes: handleExitDrawingModes,
  });

  const handleToggleCaptionStamp = useCallback(
    (pointer: { x: number; y: number } | null) => handleToggleStamp('caption', pointer),
    [handleToggleStamp]
  );

  useEffect(() => {
    cancelPlacement();
  }, [group?.id, viewMode, isTodoMatrixOpen, cancelPlacement]);

  useEffect(() => {
    if (isDrawingMode) cancelPlacement();
  }, [isDrawingMode, cancelPlacement]);

  // ---- 画布鼠标及指针交互（已提取至 Hook） ----
  useCanvasPointerEvents({
    placementRef,
    canvasPointerRef,
    onPlacementPointerMove: handlePlacementPointerMove,
    onPlacementButtonRelease: handlePlacementButtonRelease,
    onToggleCaptionStamp: handleToggleCaptionStamp,
    onCancelPlacement: cancelPlacement,
    onSyncGhostDOM: syncGhostDOM,
    viewMode,
    snapMode,
    containerRef: outerScrollRef,
    groupRef,
    hiddenCardIdsRef,
    frameRectsRef,
    cameraXRef,
    cameraYRef,
    canvasScaleRef,
    spaceHeldRef,
    selectionBoxRef,
    isBoxSelectingRef,
    setIsBoxSelecting,
    pointerDownOnCanvasRef,
    pointerDownPosRef,
    boxSelectFrameRef,
    isPanningRef,
    panStartRef,
    setViewportPanningActive,
    applyPanDeltaSync,
    screenToCanvasPoint,
    zoomAtClientPoint,
    wheelFrameRef,
    pendingWheelRef,
    isDrawingMode,
    setIsDrawingMode,
    isEraserMode,
    setIsEraserMode,
    setShowBrushSettings,
    activeShapeTool,
    setActiveShapeTool,
    activeStrokeTool,
    setActiveStrokeTool,
    setSelectedIds,
    selectedIdsRef,
    setSelectedFrameIds,
    selectedFrameIdsRef,
    setSelectedShapeIds,
    selectedShapeIdsRef,
    setSelectedStrokeIds,
    selectedStrokeIdsRef,
    onShapesChange: setDrawingShapes,
    onDrawingDataChange: setDrawingData,
    onSyncBrushFromShape: handleSyncBrushFromShape,
    onSyncBrushFromStroke: handleSyncBrushFromStroke,
    onCommitMovedCards: handleCommitMovedCards,
    setIsAdding,
    layoutCacheRef,
    updateSelectionBoxStyle,
    actionContext,
    cardVisualGap,
    cardVisualGapRef,
  });

  // ---- 视口虚拟化裁剪 + 边缘拖拽自动平移 ----
  const visibleItems = useViewportCulling({
    items: canvasItems,
    selectedIds,
    cameraX,
    cameraY,
    canvasScaleMV,
    containerRef: outerScrollRef,
    enabled: viewMode === 'canvas',
  });
  const isSimplifiedLod = isCardOverview;

  const { handleEdgeAutoPan } = useEdgeAutoPan({ outerScrollRef, viewMode, cameraXRef, cameraYRef, applyPanDeltaSync });

  const { selectionToolbarElRef, selectionOverlayElRef } = useSelectionToolbarPosition({ outerScrollRef, selectionBounds, canvasScaleMV, cameraX, cameraY });

  // ---- Event handlers — 必须在 if (!group) 之前定义以保证 Hook 顺序不变 ----

  const {
    handleQuickAdd, handleClearDrawings, handleToolbarDrawingChange, handleToolbarZoomReset,
    handleToolbarZoomToFit, handleToggleMinimap, handleCopy,
  } = useToolbarHandlers({
    actionContext, setDrawingData, setIsDrawingMode, selectedShapeIdsRef, setSelectedShapeIds,
    selectedStrokeIdsRef, setSelectedStrokeIds, handleZoomCenter, scrollToCenter, handleZoomToFit,
    setShowMinimap,
  });

  // 汇总每个空间文件夹的卡片数量与摘要预览，用于网格视图展示
  const { linkedGroupSummaryMapRef, linkedGroupSummaryMap } = useFolderSummaries({ taskTreeGroups });

  // ---- Alignment handlers (via Action Layer) ----
  const getSelectedCardIds = useCallback(() => Array.from(selectedIdsRef.current), []);

  const {
    handleAlignLeft, handleAlignRight, handleAlignTop, handleAlignBottom, handleArrangeHorizontal,
    handleArrangeVertical, handleArrangeGridSelected, handleArrangeGridForIds,
  } = useArrangeActions({ getSelectedCardIds, actionContext, groupRef, linkedGroupSummaryMapRef });

  const { breadcrumbTrail, sidebarTasks } = useBoardContext({ group, taskTreeGroups });

  const emptyCanvas = !fitItems.length && !drawingStrokes.length && !drawingShapes.length;

  if (!group && !isWorkspaceReady) return <div className="h-full bg-background" />;

  if (!group) {
    return (
      <div className="flex h-full flex-1 items-center justify-center bg-background p-8">
        <div className="text-center max-w-md">
          <div className="mb-5 inline-flex items-center justify-center">
            <AppLogo size={52} />
          </div>
          <h1 className="text-xl font-semibold text-foreground mb-2">欢迎使用超级画板</h1>
          <p className="text-sm text-muted-foreground">在左侧选择或新建一个画板</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-background relative">
      {/* 顶栏和左侧栏是同一种浮动面板，画布从它们下面延伸过去 */}
      {renderWorkspaceHeader({
        sidebarHidden, onToggleSidebar, group, onSetActiveGroup, breadcrumbTrail, projectName,
        handleQuickAdd, viewMode, setViewMode, setSnapMode, snapMode, setNoOverlap, noOverlap, setAutoLayout,
        autoLayout, soundEnabled, setSoundEnabledState, gapValueLabelRef, cardVisualGap, cardVisualGapRef,
        canvasBgElRef, setCardVisualGap, setIsTodoMatrixOpen, isTodoMatrixOpen,
        canUndo, canRedo, onUndo: handleUndoCanvas, onRedo: handleRedoCanvas,
      })}

      {/* 画布与内容工作区 */}
      <div className="board-viewport flex-1 min-h-0 relative flex overflow-hidden flex-row">
        {/* Super Todo Board UI Overlay */}
        <AnimatePresence>
          {isTodoMatrixOpen && (
            <SuperTodoBoard
              items={group.items.filter((item: Card) => item.quadrant !== undefined)}
              onUpdateItem={onUpdateItem}
              onImportItems={onAddItems}
              onClose={() => setIsTodoMatrixOpen(false)}
            />
          )}
        </AnimatePresence>

        {/* 底部统一创建工具栏 + 右下角缩放胶囊 + 画笔设置面板 */}
        {viewMode === 'canvas' && (
          <>
            <CanvasToolbar
              activePlacementType={activePlacementType}
              onCancelPlacement={cancelPlacement}
              onQuickAdd={handleQuickAdd}
              brushColor={activeToolbarColor}
              onBrushColorChange={handleBrushColorChange}
              brushSize={activeToolbarSize}
              onBrushSizeChange={handleBrushSizeChange}
              drawingStrokes={drawingStrokes}
              onClearDrawings={handleClearDrawings}
              isDrawingMode={isDrawingMode}
              onIsDrawingChange={handleToolbarDrawingChange}
              isEraserMode={isEraserMode}
              onIsEraserChange={setIsEraserMode}
              eraserSize={eraserSize}
              onEraserSizeChange={setEraserSize}
              eraserMode={eraserMode}
              onEraserModeChange={setEraserMode}
              drawingLayer={drawingLayer}
              onDrawingLayerChange={handleDrawingLayerChange}
              activeStrokeTool={activeStrokeTool}
              onActiveStrokeToolChange={setActiveStrokeTool}
              screenAdaptiveBrush={screenAdaptiveBrush}
              onScreenAdaptiveBrushChange={setScreenAdaptiveBrush}
              showBrushSettings={showBrushSettings}
              onShowBrushSettingsChange={setShowBrushSettings}
              drawingShapes={drawingShapes}
              activeShapeTool={activeShapeTool}
              onActiveShapeToolChange={setActiveShapeTool}
              shapeFilled={shapeFilled}
              onShapeFilledChange={handleShapeFilledChange}
              selectedShapeCount={selectedShapeIds.size}
              selectedStrokeCount={selectedStrokeIds.size}
              hasSelectedFillableShape={hasSelectedFillableShape}
              onDeleteSelectedDrawings={handleDeleteSelectedDrawings}
              canvasScaleMV={canvasScaleMV}
              canvasScaleRef={canvasScaleRef}
              onZoomAtStep={handleZoomCenter}
              onZoomReset={handleToolbarZoomReset}
              onZoomToFit={handleToolbarZoomToFit}
              showMinimap={showMinimap}
              onToggleMinimap={handleToggleMinimap}
              onPlacementButtonDown={handlePlacementButtonDown}
            />
            {/* 统一跟手虚影预览（拖出态附带贝塞尔箭头，点击拾取态仅显示虚影） */}
            {placement && placement.phase !== 'pending' && (
              renderGhostCard({
                ghostPathElRef,
                placement,
                ghostCardWrapperRef,
                ghostCardInnerRef,
                canvasScaleRef,
                cardVisualGap,
              })
            )}
          </>
        )}

        {/* Content Area */}
        {renderBoardSurface({
          viewMode, outerScrollRef, isViewportPanning, canvasPointerRef, isDrawingMode,
          isEraserMode, activeShapeTool, selectedIdsRef, hiddenCardIdsRef, selectFrame, setFrameMenu,
          screenToCanvasPoint, setIsAdding, cameraX, cameraY, canvasScaleMV, emptyCanvas, isBoxSelecting,
          placement, isTodoMatrixOpen, cameraXRef, cameraYRef, spaceHeldRef,
          onCommitStamp: handleStampCommit, onCaptionWidthDragChange: handleCaptionWidthDragChange,
          activeToolbarColor, activeToolbarSize, drawingStrokes, setDrawingStrokes, eraserSize,
          eraserMode, drawingShapes, setDrawingShapes, setDrawingData, activeStrokeTool, screenAdaptiveBrush,
          shapeFilled, drawingLayer, selectedShapeIds, selectedStrokeIds, selectionBounds, fitItems,
          setCameraTransform, showMinimap, selectionToolbarElRef, selectionCount, selectedCards,
          selectedDrawingCount, showBrushSettings,
          onToggleBrushSettings: () => setShowBrushSettings(prev => !prev),
          createCanvasFrame, handleAlignLeft, handleAlignRight, handleAlignTop, handleAlignBottom,
          handleArrangeHorizontal, handleArrangeVertical, handleArrangeGridSelected, handleDeleteSelection,
          isCanvasTransforming, canvasBgElRef, isCardOverview, canvasRasterKey, cardVisualGap,
          cardFrameInset, canvasItems, frameRects, frameRectsRef, selectedFrameIds, selectedFrameIdsRef,
          setSelectedFrameIds, renamingFrameId, snapMode,
          canvasScaleRef, updateFrame, setRenamingFrameId, onMoveCanvasFrame, handleMoveSelection, group,
          snapGuideLineRefs, selectionBoxElRef, selectionOverlayElRef, guideVElRef, guideHElRef,
          visibleItems, selectedIds, isSimplifiedLod, setSelectedIds, selectedShapeIdsRef,
          setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds, setShowBrushSettings,
          handleUpdateCard, onUpdateItemSilent, onUpdateItem, handleDuplicateCards, handleAddChildForCard,
          handleAddSiblingForCard, handleRelayoutMindmap, handleDropMindmapNode, handleExportMindmapMarkdown,
          handleConvertCardToMindmap, mindmapVisualMetaMap, draggedOriginsRef, handleCopy,
          handleDeleteSingleCard, handleUpdateMultipleItems, handleMoveCardsFromCanvas, handleEdgeAutoPan,
          allItemsRef, setGuidesManually, noOverlap, autoLayout, textEditRequest, onSetActiveGroup,
          linkedGroupSummaryMap, sidebarTasks, onUpdateGroupProps, isAdding, confirmFolderDelete,
          onDeleteItem,
        })}
      </div>

      <FolderDeleteDialog
        request={pendingDelete}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          pendingDelete?.confirm();
          setPendingDelete(null);
        }}
      />

      {frameMenu && (
        renderFrameMenu({
          frameMenu, group, setFrameMenu, handleArrangeGridForIds, setRenamingFrameId, updateFrame,
          selectFrame, createCanvasFrame, canvasItems, handleRelayoutMindmap, actionContext,
        })
      )}

      {/* Milanote 空间文件夹归档成功提示条 */}
      {folderMoveToast && (
        renderFolderMoveToast({ folderMoveToast, onSetActiveGroup, setFolderMoveToast })
      )}
    </div>
  );
};
