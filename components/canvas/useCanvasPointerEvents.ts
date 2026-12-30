/**
 * useCanvasPointerEvents.ts
 * 画布核心交互事件处理（平移、框选、滚轮缩放、拖拽创建等）
 */
import { useEffect } from 'react';
import { CanvasFrame, DrawingShape, DrawingStroke, SecretItem as Card, ItemType, type StrokeTool } from '../../types';
import { type ShapeType } from '../DrawingCanvas';
import { executeAction, BoardActionContext } from '../../store/boardActions';
import { CARD_FRAME_MARGIN_TOTAL, getCenteredCardPosition, snapToGrid, getDefaultCardSize } from '../../boardLayout';
import { playThock } from '../../utils/audio';
import {
  type FrameRectEntry,
  collectFullyMovedFrameIds,
  collectMovedCardIds,
  getBoxSelectedFramesAndCards,
} from '../../utils/canvasFrames';
import { isCanvasCovered } from '../../utils/canvasShortcuts';
import { WHEEL_DELTA_LIMIT, WHEEL_ZOOM_BASE, shouldAutoOpenBrushSettings, shouldLetWheelScrollContent } from './canvasUtils';
import {
  clearBoxSelectedCardIds, clearBoxSelectedFrameIds, getCachedCardSize, publishGroupDragDelta,
  publishShapeInteractionPreview, setBoxSelectedCardIds, setBoxSelectedFrameIds, setSpacePanningActive,
} from './canvasPerfStore';
import {
  applyShapeResize,
  getBoxSelectedShapeIds,
  getShapeAnchors,
  isPointNearShape,
  translateShapes,
} from './shapeGeometry';
import {
  getBoxSelectedStrokeIds,
  isPointNearStroke,
  translateStrokes,
} from './strokeGeometry';

function getCanvasFootprint(item: Card) {
  const dim = getDefaultCardSize(item.type);
  return { w: item.width || dim.w, h: item.height || dim.h };
}

interface UseCanvasPointerEventsProps {
  placingText: boolean;
  setPlacingText: (v: boolean) => void;
  viewMode: 'list' | 'grid' | 'canvas';
  snapMode: boolean;
  containerRef: React.RefObject<HTMLDivElement>;
  groupRef: React.MutableRefObject<{ items: Card[]; shapes?: DrawingShape[]; strokes?: DrawingStroke[]; canvasFrames?: CanvasFrame[] } | null>;
  hiddenCardIdsRef?: React.MutableRefObject<Set<string>>;
  frameRectsRef?: React.MutableRefObject<FrameRectEntry[]>;
  cameraXRef: React.MutableRefObject<number>;
  cameraYRef: React.MutableRefObject<number>;
  canvasScaleRef: React.MutableRefObject<number>;

  spaceHeldRef: React.MutableRefObject<boolean>;
  selectionBoxRef: React.MutableRefObject<{ startX: number, startY: number, endX: number, endY: number } | null>;
  isBoxSelectingRef: React.MutableRefObject<boolean>;
  setIsBoxSelecting: (active: boolean) => void;
  pointerDownOnCanvasRef: React.MutableRefObject<boolean>;
  pointerDownPosRef: React.MutableRefObject<{ x: number; y: number } | null>;
  boxSelectFrameRef: React.MutableRefObject<number | null>;

  ghostDragTypeRef: React.MutableRefObject<ItemType | null>;
  ghostDragStartRef: React.MutableRefObject<{ x: number; y: number } | null>;
  setGhostDrag: React.Dispatch<React.SetStateAction<{ type: ItemType; x: number; y: number; startX: number; startY: number } | null>>;
  updateGhostDragDOM?: (cx: number, cy: number) => void;

  isPanningRef: React.MutableRefObject<boolean>;
  panStartRef: React.MutableRefObject<{ mx: number; my: number; px: number; py: number } | null>;
  setViewportPanningActive: (active: boolean) => void;
  applyPanDeltaSync: (dx: number, dy: number) => void;
  screenToCanvasPoint: (cx: number, cy: number) => { x: number; y: number };
  zoomAtClientPoint: (cx: number, cy: number, scale: number) => void;

  wheelFrameRef: React.MutableRefObject<number | null>;
  pendingWheelRef: React.MutableRefObject<{ deltaY: number; clientX: number; clientY: number } | null>;

  isDrawingMode: boolean;
  setIsDrawingMode: React.Dispatch<React.SetStateAction<boolean>>;
  isEraserMode: boolean;
  setIsEraserMode: React.Dispatch<React.SetStateAction<boolean>>;
  setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
  activeShapeTool: ShapeType | null;
  setActiveShapeTool: React.Dispatch<React.SetStateAction<ShapeType | null>>;
  activeStrokeTool?: StrokeTool;
  setActiveStrokeTool?: React.Dispatch<React.SetStateAction<StrokeTool>>;

  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  selectedIdsRef: React.MutableRefObject<Set<string>>;
  setSelectedFrameIds?: React.Dispatch<React.SetStateAction<Set<string>>>;
  selectedFrameIdsRef?: React.MutableRefObject<Set<string>>;
  setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
  setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
  onShapesChange: (nextOrUpdater: DrawingShape[] | ((prev: DrawingShape[]) => DrawingShape[])) => void;
  onDrawingDataChange: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[] }) => void;
  onSyncBrushFromShape?: (shape: DrawingShape) => void;
  onSyncBrushFromStroke?: (stroke: DrawingStroke) => void;
  onCommitMovedCards?: (dx: number, dy: number, cardIds: string[]) => void;
  setIsAdding: React.Dispatch<React.SetStateAction<boolean>>;
  layoutCacheRef: React.MutableRefObject<Record<string, { w: number, h: number }>>;
  updateSelectionBoxStyle: (box: { startX: number, startY: number, endX: number, endY: number } | null) => void;
  actionContext: BoardActionContext;
  cardVisualGap?: number;
  cardVisualGapRef?: React.MutableRefObject<number>;
}

export function useCanvasPointerEvents({
  placingText,
  setPlacingText,
  viewMode,
  snapMode,
  containerRef,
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
  ghostDragTypeRef,
  ghostDragStartRef,
  setGhostDrag,
  updateGhostDragDOM,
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
  activeStrokeTool = 'pen',
  setActiveStrokeTool,
  setSelectedIds,
  selectedIdsRef,
  setSelectedFrameIds,
  selectedFrameIdsRef,
  setSelectedShapeIds,
  selectedShapeIdsRef,
  setSelectedStrokeIds,
  selectedStrokeIdsRef,
  onShapesChange,
  onDrawingDataChange,
  onSyncBrushFromShape,
  onSyncBrushFromStroke,
  onCommitMovedCards,
  setIsAdding,
  layoutCacheRef,
  updateSelectionBoxStyle,
  actionContext,
  cardVisualGap = CARD_FRAME_MARGIN_TOTAL,
  cardVisualGapRef,
}: UseCanvasPointerEventsProps) {
  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const container = containerRef.current;
    if (!container) return;

    let pendingCardRightPan = false;
    let didRightClickPan = false;
    let boxInitialCardIds = new Set<string>();
    let boxInitialFrameIds = new Set<string>();
    let boxInitialShapeIds = new Set<string>();
    let boxInitialStrokeIds = new Set<string>();
    let boxViewportRect: DOMRect | null = null;
    let latestBoxPointer: { clientX: number; clientY: number } | null = null;
    let hoverFrame: number | null = null;
    let shapeHoverPoint: { clientX: number; clientY: number } | null = null;

    let activeShapeDrag:
      | {
          mode: 'resize';
          anchor: string;
          initialShape: DrawingShape;
          startX: number;
          startY: number;
        }
      | {
          mode: 'move';
          shapeIds: Set<string>;
          strokeIds: Set<string>;
          trackedCardIds: Set<string>;
          trackedFrameIds: Set<string>;
          startX: number;
          startY: number;
          startClientX: number;
          startClientY: number;
          hasMoved: boolean;
        }
      | null = null;

    const isOnCard = (target: EventTarget | null) => {
      return target instanceof Element && !!target.closest('.nodrag, [data-canvas-frame-handle]');
    };

    const replaceSelectedIds = (ids: Set<string>) => {
      selectedIdsRef.current = ids;
      setSelectedIds(ids);
    };

    const replaceSelectedFrameIds = (ids: Set<string>) => {
      if (!selectedFrameIdsRef || !setSelectedFrameIds) return;
      selectedFrameIdsRef.current = ids;
      setSelectedFrameIds(ids);
    };

    const replaceSelectedShapeIds = (ids: Set<string>) => {
      selectedShapeIdsRef.current = ids;
      setSelectedShapeIds(ids);
    };

    const replaceSelectedStrokeIds = (ids: Set<string>) => {
      selectedStrokeIdsRef.current = ids;
      setSelectedStrokeIds(ids);
    };

    const collectTrackedCardTreeIds = (seedIds: Iterable<string>): Set<string> => {
      return collectMovedCardIds(
        groupRef.current?.items || [],
        seedIds,
        groupRef.current?.canvasFrames || [],
        selectedFrameIdsRef?.current
      );
    };

    const getAnchorResizeCursor = (anchor: string): string => {
      if (anchor === 'tl' || anchor === 'br') return 'nwse-resize';
      if (anchor === 'tr' || anchor === 'bl') return 'nesw-resize';
      if (anchor === 'tc' || anchor === 'bc') return 'ns-resize';
      if (anchor === 'cl' || anchor === 'cr') return 'ew-resize';
      return 'crosshair';
    };

    const getDrawingTarget = (clientX: number, clientY: number, allowResize: boolean) => {
      const { x, y } = screenToCanvasPoint(clientX, clientY);
      const hitTolerance = Math.max(8, 10 / Math.max(0.25, canvasScaleRef.current));
      const shapes = groupRef.current?.shapes ?? [];
      const strokes = groupRef.current?.strokes ?? [];
      if (
        allowResize &&
        selectedShapeIdsRef.current.size === 1 &&
        selectedIdsRef.current.size === 0 &&
        selectedStrokeIdsRef.current.size === 0
      ) {
        const selected = shapes.find(shape => selectedShapeIdsRef.current.has(shape.id));
        const anchor = selected && getShapeAnchors(selected).find(point => Math.hypot(point.x - x, point.y - y) <= hitTolerance);
        if (selected && anchor) return { x, y, shape: selected, stroke: null as DrawingStroke | null, anchor: anchor.type };
      }

      // 优先命中前景层（front），再命中背景层（back），保持与视觉遮挡一致
      const hitLayer = (wantBack: boolean) => {
        for (let index = shapes.length - 1; index >= 0; index--) {
          const shape = shapes[index];
          if ((shape.layer === 'back') !== wantBack) continue;
          if (isPointNearShape(x, y, shape, hitTolerance)) {
            return { x, y, shape, stroke: null as DrawingStroke | null, anchor: null };
          }
        }
        for (let index = strokes.length - 1; index >= 0; index--) {
          const stroke = strokes[index];
          if ((stroke.layer === 'back') !== wantBack) continue;
          if (isPointNearStroke(x, y, stroke, hitTolerance)) {
            return { x, y, shape: null as DrawingShape | null, stroke, anchor: null };
          }
        }
        return null;
      };

      return hitLayer(false) ?? hitLayer(true) ?? { x, y, shape: null, stroke: null, anchor: null };
    };

    const clearShapeHover = () => {
      shapeHoverPoint = null;
      if (hoverFrame !== null) {
        cancelAnimationFrame(hoverFrame);
        hoverFrame = null;
      }
      container.style.removeProperty('--canvas-idle-cursor');
    };

    const updateShapeHover = (event: MouseEvent) => {
      if (isDrawingMode || event.buttons || spaceHeldRef.current || !(event.target instanceof Element) ||
        !container.contains(event.target) || isOnCard(event.target) || event.target.closest('.toolbar-container')) {
        clearShapeHover();
        return;
      }
      if (!groupRef.current?.shapes?.length && !groupRef.current?.strokes?.length) return;
      shapeHoverPoint = event;
      if (hoverFrame !== null) return;
      const allowResize = !(event.shiftKey || event.ctrlKey || event.metaKey);
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = null;
        if (!shapeHoverPoint) return;
        const target = getDrawingTarget(shapeHoverPoint.clientX, shapeHoverPoint.clientY, allowResize);
        const cursor = target.anchor
          ? getAnchorResizeCursor(target.anchor)
          : target.shape || target.stroke
            ? 'grab'
            : '';
        if (container.style.getPropertyValue('--canvas-idle-cursor') !== cursor) {
          container.style.setProperty('--canvas-idle-cursor', cursor);
        }
      });
    };

    const computeBoxHitTest = (sx: number, sy: number, ex: number, ey: number) => {
      const minX = Math.min(sx, ex);
      const maxX = Math.max(sx, ex);
      const minY = Math.min(sy, ey);
      const maxY = Math.max(sy, ey);
      const box = { minX, minY, maxX, maxY };

      const hiddenIds = hiddenCardIdsRef?.current;
      const rawCardIds = new Set([...boxInitialCardIds].filter(id => !hiddenIds?.has(id)));
      groupRef.current?.items.forEach(item => {
        if (hiddenIds?.has(item.id)) return;
        const elX = item.x || 0;
        const elY = item.y || 0;
        const size = layoutCacheRef.current[item.id];
        if (size) {
          if (elX < maxX && elX + size.w > minX && elY < maxY && elY + size.h > minY) {
            rawCardIds.add(item.id);
          }
        }
      });

      const currentFrameRects = frameRectsRef?.current ?? [];
      const { frameIds: hitFrameIds, cardIds: nextCardIds } = getBoxSelectedFramesAndCards(
        currentFrameRects,
        box,
        rawCardIds,
        hiddenIds
      );
      const nextFrameIds = new Set<string>(boxInitialFrameIds);
      hitFrameIds.forEach(id => nextFrameIds.add(id));
      if (boxInitialFrameIds.size > 0) {
        for (const { frame } of currentFrameRects) {
          if (!boxInitialFrameIds.has(frame.id) || frame.collapsed) continue;
          frame.cardIds.forEach(id => {
            if (!hiddenIds?.has(id)) nextCardIds.add(id);
          });
        }
      }

      const shapes = groupRef.current?.shapes;
      const nextShapeIds = new Set<string>(boxInitialShapeIds);
      if (shapes && shapes.length > 0) {
        const hitShapeIds = getBoxSelectedShapeIds(shapes, box);
        hitShapeIds.forEach(id => nextShapeIds.add(id));
      }

      const strokes = groupRef.current?.strokes;
      const nextStrokeIds = new Set<string>(boxInitialStrokeIds);
      if (strokes && strokes.length > 0) {
        const hitStrokeIds = getBoxSelectedStrokeIds(strokes, box);
        hitStrokeIds.forEach(id => nextStrokeIds.add(id));
      }

      return { nextCardIds, nextFrameIds, nextShapeIds, nextStrokeIds };
    };

    const runBoxSelectPreview = (sx: number, sy: number, ex: number, ey: number) => {
      const { nextCardIds, nextFrameIds, nextShapeIds, nextStrokeIds } = computeBoxHitTest(sx, sy, ex, ey);
      // 拖动框选期间仅更新 DOM 属性高亮卡片和分组面板，避免每次扫过对象都触发 ContentArea 全树重渲染
      setBoxSelectedCardIds(nextCardIds);
      setBoxSelectedFrameIds(nextFrameIds);

      const prevShapes = selectedShapeIdsRef.current;
      if (nextShapeIds.size !== prevShapes.size || [...nextShapeIds].some(id => !prevShapes.has(id))) {
        replaceSelectedShapeIds(nextShapeIds);
      }

      const prevStrokes = selectedStrokeIdsRef.current;
      if (nextStrokeIds.size !== prevStrokes.size || [...nextStrokeIds].some(id => !prevStrokes.has(id))) {
        replaceSelectedStrokeIds(nextStrokeIds);
      }
    };

    const commitBoxSelectHitTest = (sx: number, sy: number, ex: number, ey: number) => {
      const { nextCardIds, nextFrameIds, nextShapeIds, nextStrokeIds } = computeBoxHitTest(sx, sy, ex, ey);
      clearBoxSelectedCardIds();
      clearBoxSelectedFrameIds();

      const prevCards = selectedIdsRef.current;
      if (nextCardIds.size !== prevCards.size || [...nextCardIds].some(id => !prevCards.has(id))) {
        replaceSelectedIds(nextCardIds);
      }

      if (selectedFrameIdsRef) {
        const prevFrames = selectedFrameIdsRef.current;
        if (nextFrameIds.size !== prevFrames.size || [...nextFrameIds].some(id => !prevFrames.has(id))) {
          replaceSelectedFrameIds(nextFrameIds);
        }
      }

      const prevShapes = selectedShapeIdsRef.current;
      if (nextShapeIds.size !== prevShapes.size || [...nextShapeIds].some(id => !prevShapes.has(id))) {
        replaceSelectedShapeIds(nextShapeIds);
      }

      const prevStrokes = selectedStrokeIdsRef.current;
      if (nextStrokeIds.size !== prevStrokes.size || [...nextStrokeIds].some(id => !prevStrokes.has(id))) {
        replaceSelectedStrokeIds(nextStrokeIds);
      }
    };

    const finishBoxSelection = () => {
      pointerDownOnCanvasRef.current = false;
      pointerDownPosRef.current = null;
      boxViewportRect = null;
      latestBoxPointer = null;
      clearBoxSelectedCardIds();
      clearBoxSelectedFrameIds();
      if (!isBoxSelectingRef.current) return;
      isBoxSelectingRef.current = false;
      setIsBoxSelecting(false);
      selectionBoxRef.current = null;
      updateSelectionBoxStyle(null);
      document.body.style.userSelect = '';
      if (boxSelectFrameRef.current !== null) {
        cancelAnimationFrame(boxSelectFrameRef.current);
        boxSelectFrameRef.current = null;
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as Element).closest('.toolbar-container')) return;
      if (ghostDragTypeRef.current) return;
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;

      clearShapeHover();

      const startedOnCard = isOnCard(e.target);

      // Middle Click OR Space + Left Click = Immediate Pan anywhere (even over cards)
      if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
        e.preventDefault();
        isPanningRef.current = true;
        setViewportPanningActive(true);
        panStartRef.current = { mx: e.clientX, my: e.clientY, px: cameraXRef.current, py: cameraYRef.current };
        container.style.cursor = 'grabbing';
        return;
      }

      // Right Click: on empty canvas pan immediately; on card wait for >4px drag so stationary right-click opens card menu
      if (e.button === 2) {
        didRightClickPan = false;
        panStartRef.current = { mx: e.clientX, my: e.clientY, px: cameraXRef.current, py: cameraYRef.current };
        if (startedOnCard) {
          pendingCardRightPan = true;
        } else {
          e.preventDefault();
          isPanningRef.current = true;
          setViewportPanningActive(true);
          container.style.cursor = 'grabbing';
        }
        return;
      }

      if (e.button === 0 && startedOnCard) return;

      // Default Left Click on canvas (when not in active pen/eraser/shape-draw overlay)
      if (e.button === 0 && !isDrawingMode) {
        const isMultiModifier = e.shiftKey || e.ctrlKey || e.metaKey;
        const { x, y, shape: hitShape, stroke: hitStroke, anchor } = getDrawingTarget(e.clientX, e.clientY, !isMultiModifier);

        // 1. 单选形状时优先检测缩放控制锚点
        if (hitShape && anchor) {
          e.preventDefault();
          activeShapeDrag = {
            mode: 'resize',
            anchor,
            initialShape: { ...hitShape },
            startX: x,
            startY: y,
          };
          container.style.cursor = getAnchorResizeCursor(anchor);
          window.getSelection()?.removeAllRanges();
          document.body.style.userSelect = 'none';
          return;
        }

        // 2. 选择鼠标命中的形状或手写笔迹
        if (hitShape || hitStroke) {
          e.preventDefault();
          if (hitShape) {
            if (isMultiModifier) {
              const nextShapes = new Set(selectedShapeIdsRef.current);
              if (nextShapes.has(hitShape.id)) {
                nextShapes.delete(hitShape.id);
                replaceSelectedShapeIds(nextShapes);
                if (nextShapes.size === 0 && selectedStrokeIdsRef.current.size === 0) {
                  setShowBrushSettings(false);
                }
                return;
              }
              nextShapes.add(hitShape.id);
              replaceSelectedShapeIds(nextShapes);
            } else if (!selectedShapeIdsRef.current.has(hitShape.id)) {
              if (selectedIdsRef.current.size > 0) replaceSelectedIds(new Set());
              if (selectedFrameIdsRef?.current.size) replaceSelectedFrameIds(new Set());
              if (selectedStrokeIdsRef.current.size > 0) replaceSelectedStrokeIds(new Set());
              replaceSelectedShapeIds(new Set([hitShape.id]));
            }
            onSyncBrushFromShape?.(hitShape);
          } else if (hitStroke) {
            if (isMultiModifier) {
              const nextStrokes = new Set(selectedStrokeIdsRef.current);
              if (nextStrokes.has(hitStroke.id)) {
                nextStrokes.delete(hitStroke.id);
                replaceSelectedStrokeIds(nextStrokes);
                if (nextStrokes.size === 0 && selectedShapeIdsRef.current.size === 0) {
                  setShowBrushSettings(false);
                }
                return;
              }
              nextStrokes.add(hitStroke.id);
              replaceSelectedStrokeIds(nextStrokes);
            } else if (!selectedStrokeIdsRef.current.has(hitStroke.id)) {
              if (selectedIdsRef.current.size > 0) replaceSelectedIds(new Set());
              if (selectedFrameIdsRef?.current.size) replaceSelectedFrameIds(new Set());
              if (selectedShapeIdsRef.current.size > 0) replaceSelectedShapeIds(new Set());
              replaceSelectedStrokeIds(new Set([hitStroke.id]));
            }
            onSyncBrushFromStroke?.(hitStroke);
          }

          if (shouldAutoOpenBrushSettings('click-drawing', {
            cardCount: selectedIdsRef.current.size,
            frameCount: selectedFrameIdsRef?.current.size ?? 0,
            drawingCount: selectedShapeIdsRef.current.size + selectedStrokeIdsRef.current.size,
          })) {
            setShowBrushSettings(true);
          }

          const trackedCardIds = collectTrackedCardTreeIds(selectedIdsRef.current);
          const trackedFrameIds = collectFullyMovedFrameIds(
            groupRef.current?.canvasFrames || [],
            trackedCardIds,
            selectedFrameIdsRef?.current,
            hiddenCardIdsRef?.current
          );
          activeShapeDrag = {
            mode: 'move',
            shapeIds: new Set(selectedShapeIdsRef.current),
            strokeIds: new Set(selectedStrokeIdsRef.current),
            trackedCardIds,
            trackedFrameIds,
            startX: x,
            startY: y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            hasMoved: false,
          };
          window.getSelection()?.removeAllRanges();
          document.body.style.userSelect = 'none';
          return;
        }

        // 3. 点击空白画布 → 清空旧选中（未按 Shift/Ctrl 时）并准备拖拽框选（卡片 + 分组面板 + 形状 + 笔迹）
        if (!isMultiModifier) {
          if (selectedIdsRef.current.size > 0) replaceSelectedIds(new Set());
          if (selectedFrameIdsRef?.current.size) replaceSelectedFrameIds(new Set());
          if (selectedShapeIdsRef.current.size > 0 || selectedStrokeIdsRef.current.size > 0) {
            if (selectedShapeIdsRef.current.size > 0) replaceSelectedShapeIds(new Set());
            if (selectedStrokeIdsRef.current.size > 0) replaceSelectedStrokeIds(new Set());
            setShowBrushSettings(false);
          }
          boxInitialCardIds = new Set();
          boxInitialFrameIds = new Set();
          boxInitialShapeIds = new Set();
          boxInitialStrokeIds = new Set();
        } else {
          boxInitialCardIds = new Set(selectedIdsRef.current);
          boxInitialFrameIds = new Set(selectedFrameIdsRef?.current ?? []);
          boxInitialShapeIds = new Set(selectedShapeIdsRef.current);
          boxInitialStrokeIds = new Set(selectedStrokeIdsRef.current);
        }

        setIsAdding(false);
        boxViewportRect = container.getBoundingClientRect();
        pointerDownPosRef.current = { x, y };
        pointerDownOnCanvasRef.current = true;

        window.getSelection()?.removeAllRanges();
        document.body.style.userSelect = 'none';
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (ghostDragTypeRef.current) {
        if (updateGhostDragDOM) {
          updateGhostDragDOM(e.clientX, e.clientY);
        } else {
          setGhostDrag((prev: any) => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
        }
      }

      if (pendingCardRightPan && panStartRef.current) {
        if ((e.buttons & 2) === 0) {
          pendingCardRightPan = false;
          panStartRef.current = null;
        } else if (Math.hypot(e.clientX - panStartRef.current.mx, e.clientY - panStartRef.current.my) > 4) {
          pendingCardRightPan = false;
          isPanningRef.current = true;
          didRightClickPan = true;
          setViewportPanningActive(true);
          container.style.cursor = 'grabbing';
        }
      }

      // Camera panning via soft elastic transform (rubber-band at edges)
      if (isPanningRef.current && panStartRef.current) {
        const dx = e.clientX - panStartRef.current.mx;
        const dy = e.clientY - panStartRef.current.my;
        if ((e.buttons & 2) && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
          didRightClickPan = true;
        }
        panStartRef.current.mx = e.clientX;
        panStartRef.current.my = e.clientY;

        applyPanDeltaSync(dx, dy);
        return;
      }

      // 形状拖拽移动 / 锚点缩放实时预览（60fps）
      if (activeShapeDrag) {
        if ((e.buttons & 1) === 0) return;
        const { x, y } = screenToCanvasPoint(e.clientX, e.clientY);
        if (activeShapeDrag.mode === 'resize') {
          const dx = x - activeShapeDrag.startX;
          const dy = y - activeShapeDrag.startY;
          const resized = applyShapeResize(activeShapeDrag.initialShape, activeShapeDrag.anchor, dx, dy);
          publishShapeInteractionPreview({ dx: 0, dy: 0, resizedShape: resized });
          return;
        }

        if (!activeShapeDrag.hasMoved) {
          if (Math.hypot(e.clientX - activeShapeDrag.startClientX, e.clientY - activeShapeDrag.startClientY) <= 3) {
            return;
          }
          activeShapeDrag.hasMoved = true;
          container.style.cursor = 'grabbing';
        }

        const dx = x - activeShapeDrag.startX;
        const dy = y - activeShapeDrag.startY;
        publishShapeInteractionPreview({ dx, dy, resizedShape: null });
        publishGroupDragDelta('__shape__', activeShapeDrag.trackedCardIds, dx, dy, activeShapeDrag.trackedFrameIds);
        return;
      }

      // Box select（同时命中卡片与形状：缓存视口 rect + rAF 合并更新，彻底避免高频 mousemove 强制同步回流）
      if (pointerDownOnCanvasRef.current && pointerDownPosRef.current) {
        const rect = boxViewportRect ?? (boxViewportRect = container.getBoundingClientRect());
        const scale = canvasScaleRef.current || 1;
        const x = (e.clientX - rect.left - cameraXRef.current) / scale;
        const y = (e.clientY - rect.top - cameraYRef.current) / scale;
        const { x: sx, y: sy } = pointerDownPosRef.current;
        if (!isBoxSelectingRef.current) {
          if (Math.hypot(x - sx, y - sy) * scale > 4) {
            isBoxSelectingRef.current = true;
            setIsBoxSelecting(true);
            selectionBoxRef.current = { startX: sx, startY: sy, endX: x, endY: y };
            updateSelectionBoxStyle(selectionBoxRef.current);
            document.body.style.userSelect = 'none';

            // Cache dimensions once at the start of selection (zero DOM reflow via ResizeObserver cache)
            const gap = cardVisualGapRef ? cardVisualGapRef.current : cardVisualGap;
            const lc: Record<string, { w: number, h: number }> = {};
            groupRef.current?.items.forEach(item => {
              if (hiddenCardIdsRef?.current.has(item.id)) return;
              let w = item.width, h = item.height;
              if (!w || !h) {
                const cached = getCachedCardSize(item.id);
                if (cached) {
                  w = w || cached.w + gap;
                  h = h || cached.h + gap;
                }
              }
              if (!w || !h) {
                const fp = getCanvasFootprint(item);
                if (!w) w = fp.w;
                if (!h) h = fp.h;
              }
              lc[item.id] = { w, h };
            });
            layoutCacheRef.current = lc;
            runBoxSelectPreview(sx, sy, x, y);
          }
        } else {
          latestBoxPointer = { clientX: e.clientX, clientY: e.clientY };
          if (boxSelectFrameRef.current === null) {
            boxSelectFrameRef.current = requestAnimationFrame(() => {
              boxSelectFrameRef.current = null;
              const box = selectionBoxRef.current;
              const pt = latestBoxPointer;
              const vpRect = boxViewportRect;
              if (box && pt && vpRect) {
                const s = canvasScaleRef.current || 1;
                box.endX = (pt.clientX - vpRect.left - cameraXRef.current) / s;
                box.endY = (pt.clientY - vpRect.top - cameraYRef.current) / s;
                updateSelectionBoxStyle(box);
                runBoxSelectPreview(box.startX, box.startY, box.endX, box.endY);
              }
            });
          }
        }
        return;
      }

      updateShapeHover(e);
    };

    const onMouseUp = (e: MouseEvent) => {
      pendingCardRightPan = false;

      if (ghostDragTypeRef.current) {
        const rect = container.getBoundingClientRect();
        const startPos = ghostDragStartRef.current;
        const dist = startPos ? Math.hypot(e.clientX - startPos.x, e.clientY - startPos.y) : 100;
        const type = ghostDragTypeRef.current!;

        if (dist <= 12) {
          // 直接点击工具栏卡片按钮：在视口中心创建卡片
          const res = executeAction({
            type: 'create_card',
            cardType: type,
          }, actionContext);
          if (res.createdIds && res.createdIds.length > 0) {
            replaceSelectedIds(new Set(res.createdIds));
            replaceSelectedFrameIds(new Set());
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
          }
          playThock('up');
        } else if (dist > 24 && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
          // 拖拽到画布范围内释放：在释放位置创建卡片
          const center = screenToCanvasPoint(e.clientX, e.clientY);
          let { x: targetX, y: targetY } = getCenteredCardPosition(type, center);

          if (snapMode) {
            targetX = snapToGrid(targetX);
            targetY = snapToGrid(targetY);
          } else {
            targetX = Math.round(targetX);
            targetY = Math.round(targetY);
          }

          const res = executeAction({
            type: 'create_card',
            cardType: type,
            position: { x: targetX, y: targetY },
          }, actionContext);
          if (res.createdIds && res.createdIds.length > 0) {
            replaceSelectedIds(new Set(res.createdIds));
            replaceSelectedFrameIds(new Set());
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
          }

          playThock('up');
        }
        ghostDragTypeRef.current = null;
        ghostDragStartRef.current = null;
        setGhostDrag(null);
      }

      if (isPanningRef.current) {
        isPanningRef.current = false;
        setViewportPanningActive(false);
        panStartRef.current = null;
        container.style.cursor = spaceHeldRef.current ? 'grab' : '';
        if (didRightClickPan) {
          didRightClickPan = false;
          const suppressContextMenu = (ev: MouseEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            window.removeEventListener('contextmenu', suppressContextMenu, true);
          };
          window.addEventListener('contextmenu', suppressContextMenu, true);
          setTimeout(() => window.removeEventListener('contextmenu', suppressContextMenu, true), 80);
        }
      }

      if (activeShapeDrag) {
        const { x, y } = screenToCanvasPoint(e.clientX, e.clientY);
        const dragSnapshot = activeShapeDrag;
        activeShapeDrag = null;
        publishShapeInteractionPreview(null);
        container.style.cursor = spaceHeldRef.current ? 'grab' : '';
        document.body.style.userSelect = '';

        if (dragSnapshot.mode === 'resize') {
          const dx = x - dragSnapshot.startX;
          const dy = y - dragSnapshot.startY;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            const resized = applyShapeResize(dragSnapshot.initialShape, dragSnapshot.anchor, dx, dy);
            onShapesChange(prev => prev.map(s => (s.id === resized.id ? resized : s)));
          }
        } else if (dragSnapshot.mode === 'move') {
          publishGroupDragDelta('__shape__', dragSnapshot.trackedCardIds, 0, 0, dragSnapshot.trackedFrameIds);
          if (dragSnapshot.hasMoved) {
            const dx = Math.round(x - dragSnapshot.startX);
            const dy = Math.round(y - dragSnapshot.startY);
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
              const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
              if (dragSnapshot.shapeIds.size > 0) {
                updates.shapes = translateShapes(groupRef.current?.shapes || [], dragSnapshot.shapeIds, dx, dy);
              }
              if (dragSnapshot.strokeIds.size > 0) {
                updates.strokes = translateStrokes(groupRef.current?.strokes || [], dragSnapshot.strokeIds, dx, dy);
              }
              if (updates.shapes !== undefined || updates.strokes !== undefined) {
                onDrawingDataChange(updates);
              }
              if ((dragSnapshot.trackedCardIds.size > 0 || dragSnapshot.trackedFrameIds.size > 0) && onCommitMovedCards) {
                onCommitMovedCards(dx, dy, Array.from(dragSnapshot.trackedCardIds));
              }
            }
          } else if (
            !(e.shiftKey || e.ctrlKey || e.metaKey) &&
            dragSnapshot.shapeIds.size + dragSnapshot.strokeIds.size + selectedIdsRef.current.size + (selectedFrameIdsRef?.current.size ?? 0) > 1
          ) {
            // 多选涂鸦时未拖动而直接单击其中一个对象 → 收敛为仅选中被点中的对象
            const hit = getDrawingTarget(e.clientX, e.clientY, false);
            if (hit.shape) {
              replaceSelectedShapeIds(new Set([hit.shape.id]));
              if (selectedStrokeIdsRef.current.size > 0) replaceSelectedStrokeIds(new Set());
              if (selectedIdsRef.current.size > 0) replaceSelectedIds(new Set());
              if (selectedFrameIdsRef?.current.size) replaceSelectedFrameIds(new Set());
              onSyncBrushFromShape?.(hit.shape);
              setShowBrushSettings(true);
            } else if (hit.stroke) {
              replaceSelectedStrokeIds(new Set([hit.stroke.id]));
              if (selectedShapeIdsRef.current.size > 0) replaceSelectedShapeIds(new Set());
              if (selectedIdsRef.current.size > 0) replaceSelectedIds(new Set());
              if (selectedFrameIdsRef?.current.size) replaceSelectedFrameIds(new Set());
              onSyncBrushFromStroke?.(hit.stroke);
              setShowBrushSettings(true);
            }
          }
        }
      }

      if (pointerDownOnCanvasRef.current) {
        if (isBoxSelectingRef.current && selectionBoxRef.current) {
          const rect = boxViewportRect ?? container.getBoundingClientRect();
          const s = canvasScaleRef.current || 1;
          const endX = (e.clientX - rect.left - cameraXRef.current) / s;
          const endY = (e.clientY - rect.top - cameraYRef.current) / s;
          commitBoxSelectHitTest(selectionBoxRef.current.startX, selectionBoxRef.current.startY, endX, endY);
          if (selectedShapeIdsRef.current.size > 0) {
            const firstShapeId = Array.from(selectedShapeIdsRef.current)[0];
            const firstShape = (groupRef.current?.shapes || []).find(sh => sh.id === firstShapeId);
            if (firstShape) onSyncBrushFromShape?.(firstShape);
          } else if (selectedStrokeIdsRef.current.size > 0) {
            const firstStrokeId = Array.from(selectedStrokeIdsRef.current)[0];
            const firstStroke = (groupRef.current?.strokes || []).find(st => st.id === firstStrokeId);
            if (firstStroke) onSyncBrushFromStroke?.(firstStroke);
          }
          setShowBrushSettings(shouldAutoOpenBrushSettings('box-select', {
            cardCount: selectedIdsRef.current.size,
            frameCount: selectedFrameIdsRef?.current.size ?? 0,
            drawingCount: selectedShapeIdsRef.current.size + selectedStrokeIdsRef.current.size,
          }));
        } else if (!isBoxSelectingRef.current && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          replaceSelectedIds(new Set());
          replaceSelectedFrameIds(new Set());
          replaceSelectedShapeIds(new Set());
          replaceSelectedStrokeIds(new Set());
          setShowBrushSettings(false);
        }
        finishBoxSelection();
      }
    };

    const onDblClick = (e: MouseEvent) => {
      if (isDrawingMode) return;
      if ((e.target as Element).closest('.toolbar-container')) return;
      if (isOnCard(e.target)) return;
      const center = screenToCanvasPoint(e.clientX, e.clientY);
      let { x: targetX, y: targetY } = getCenteredCardPosition('text', center);
      if (snapMode) {
        targetX = snapToGrid(targetX);
        targetY = snapToGrid(targetY);
      } else {
        targetX = Math.round(targetX);
        targetY = Math.round(targetY);
      }
      const res = executeAction({
        type: 'create_card',
        cardType: 'text',
        position: { x: targetX, y: targetY },
      }, actionContext);
      if (res.createdIds && res.createdIds.length > 0) {
        replaceSelectedIds(new Set(res.createdIds));
        replaceSelectedFrameIds(new Set());
      }
      playThock('up');
    };

    const cancelPan = () => {
      pendingCardRightPan = false;
      didRightClickPan = false;
      spaceHeldRef.current = false;
      setSpacePanningActive(false);
      clearShapeHover();
      container.style.cursor = '';
      finishBoxSelection();
      if (activeShapeDrag) {
        if (activeShapeDrag.mode === 'move') {
          publishGroupDragDelta('__shape__', activeShapeDrag.trackedCardIds, 0, 0, activeShapeDrag.trackedFrameIds);
        }
        activeShapeDrag = null;
        publishShapeInteractionPreview(null);
        document.body.style.userSelect = '';
      }
      if (!isPanningRef.current) return;
      isPanningRef.current = false;
      setViewportPanningActive(false);
      panStartRef.current = null;
    };

    const onWheel = (e: WheelEvent) => {
      // 可滚动卡片内容（长笔记/待办）、编辑态卡片及下拉菜单内部：滚轮控制内部滚动，不缩放画板
      const rawTarget = e.target;
      const target = rawTarget instanceof Element ? rawTarget : rawTarget instanceof Node ? rawTarget.parentElement : null;
      if (shouldLetWheelScrollContent(target, container, e)) {
        return; // 不 preventDefault，让浏览器处理内部滚动
      }

      e.preventDefault();

      // Normalize deltaY across different deltaMode (pixel / line / page)
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 33;   // lines → px
      else if (e.deltaMode === 2) dy *= 400; // pages → px

      // Accumulate delta; keep the FIRST focal point in this batch
      // so the zoom target stays consistent within a single frame.
      if (!pendingWheelRef.current) {
        pendingWheelRef.current = { deltaY: dy, clientX: e.clientX, clientY: e.clientY };
      } else {
        pendingWheelRef.current.deltaY += dy;
      }

      if (wheelFrameRef.current !== null) return; // already scheduled

      wheelFrameRef.current = requestAnimationFrame(() => {
        wheelFrameRef.current = null;
        const pending = pendingWheelRef.current;
        if (!pending) return;
        pendingWheelRef.current = null;

        const clampedDelta = Math.max(-WHEEL_DELTA_LIMIT, Math.min(WHEEL_DELTA_LIMIT, pending.deltaY));
        const factor = Math.pow(WHEEL_ZOOM_BASE, clampedDelta);
        zoomAtClientPoint(pending.clientX, pending.clientY, canvasScaleRef.current * factor);
      });
    };

    container.addEventListener('mousedown', onMouseDown);
    container.addEventListener('dblclick', onDblClick);
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    container.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', cancelPan);
    container.addEventListener('wheel', onWheel, { passive: false });

    const onKeyDown = (e: KeyboardEvent) => {
      if (isCanvasCovered()) return;
      const t = e.target as HTMLElement;
      const isInput = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable;

      if (e.code === 'Space') {
        if (isInput) return;
        e.preventDefault();
        if (!spaceHeldRef.current) {
          clearShapeHover();
          spaceHeldRef.current = true;
          setSpacePanningActive(true);
          if (!isPanningRef.current) container.style.cursor = 'grab';
        }
      }

      // 画笔/形状单键快捷键（仅在未按 Ctrl/Cmd/Alt 时触发，避免拦截 Ctrl+C / Ctrl+A）
      if (!isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const shapeKeyMap: Record<string, ShapeType> = {
          'KeyR': 'rectangle',
          'KeyC': 'circle',
          'KeyL': 'line',
          'KeyD': 'dashed-line',
          'KeyA': 'arrow',
        };

        if (e.code === 'KeyT' && !e.isComposing && !e.repeat) {
          e.preventDefault();
          setActiveShapeTool(null);
          setIsDrawingMode(false);
          setIsEraserMode(false);
          setShowBrushSettings(false);
          setPlacingText(!placingText);
          return;
        }
        if (placingText && ['Escape', 'KeyV', 'KeyB', 'KeyE', 'KeyH', ...Object.keys(shapeKeyMap)].includes(e.code)) {
          setPlacingText(false);
        }

        if (e.code === 'KeyV') {
          setActiveShapeTool(null);
          setIsEraserMode(false);
          setIsDrawingMode(false);
          if (selectedShapeIdsRef.current.size === 0 && selectedStrokeIdsRef.current.size === 0) {
            setShowBrushSettings(false);
          }
        } else if (e.code === 'KeyB') {
          if (isDrawingMode && !isEraserMode && !activeShapeTool && activeStrokeTool === 'pen') {
            setIsDrawingMode(false);
            setShowBrushSettings(false);
          } else {
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
            setActiveShapeTool(null);
            setActiveStrokeTool?.('pen');
            setIsEraserMode(false);
            setIsDrawingMode(true);
            setShowBrushSettings(true);
          }
        } else if (e.code === 'KeyH') {
          if (isDrawingMode && !isEraserMode && !activeShapeTool && activeStrokeTool === 'highlighter') {
            setIsDrawingMode(false);
            setShowBrushSettings(false);
          } else {
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
            setActiveShapeTool(null);
            setActiveStrokeTool?.('highlighter');
            setIsEraserMode(false);
            setIsDrawingMode(true);
            setShowBrushSettings(true);
          }
        } else if (e.code === 'KeyE') {
          if (isDrawingMode && isEraserMode) {
            setIsDrawingMode(false);
            setIsEraserMode(false);
            setShowBrushSettings(false);
          } else {
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
            setActiveShapeTool(null);
            setIsEraserMode(true);
            setIsDrawingMode(true);
            setShowBrushSettings(true);
          }
        } else if (shapeKeyMap[e.code]) {
          const shapeTool = shapeKeyMap[e.code];
          if (activeShapeTool === shapeTool) {
            setActiveShapeTool(null);
            setIsDrawingMode(false);
            setShowBrushSettings(false);
          } else {
            replaceSelectedShapeIds(new Set());
            replaceSelectedStrokeIds(new Set());
            setActiveShapeTool(shapeTool);
            setIsDrawingMode(true);
            setIsEraserMode(false);
            setShowBrushSettings(true);
          }
        } else if (e.code === 'Escape' && isDrawingMode) {
          setIsDrawingMode(false);
          setIsEraserMode(false);
          setShowBrushSettings(false);
          setActiveShapeTool(null);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        setSpacePanningActive(false);
        if (!isPanningRef.current) container.style.cursor = '';
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      container.removeEventListener('mousedown', onMouseDown);
      container.removeEventListener('dblclick', onDblClick);
      container.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', cancelPan);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      finishBoxSelection();
      clearShapeHover();
      container.style.cursor = '';
      spaceHeldRef.current = false;
      setSpacePanningActive(false);
      publishShapeInteractionPreview(null);
      if (wheelFrameRef.current !== null) {
        cancelAnimationFrame(wheelFrameRef.current);
        wheelFrameRef.current = null;
      }
    };
  }, [
    viewMode, snapMode, actionContext, cardVisualGapRef, placingText, setPlacingText,
    containerRef, groupRef, hiddenCardIdsRef, frameRectsRef, cameraXRef, cameraYRef, canvasScaleRef,
    spaceHeldRef, selectionBoxRef, isBoxSelectingRef, setIsBoxSelecting, pointerDownOnCanvasRef, pointerDownPosRef,
    boxSelectFrameRef, ghostDragTypeRef, ghostDragStartRef, setGhostDrag, updateGhostDragDOM,
    isPanningRef, panStartRef, setViewportPanningActive,
    applyPanDeltaSync,
    screenToCanvasPoint,
    zoomAtClientPoint, wheelFrameRef, pendingWheelRef, isDrawingMode, setIsDrawingMode,
    isEraserMode, setIsEraserMode,
    setShowBrushSettings,
    activeShapeTool, setActiveShapeTool,
    activeStrokeTool, setActiveStrokeTool,
    setSelectedIds, selectedIdsRef,
    setSelectedFrameIds, selectedFrameIdsRef,
    setSelectedShapeIds, selectedShapeIdsRef,
    setSelectedStrokeIds, selectedStrokeIdsRef,
    onShapesChange, onDrawingDataChange, onSyncBrushFromShape, onSyncBrushFromStroke, onCommitMovedCards,
    setIsAdding, layoutCacheRef, updateSelectionBoxStyle
  ]);
}
