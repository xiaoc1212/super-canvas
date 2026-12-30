/**
 * DrawingCanvas — 类 Lorien 的无限画布画笔 + 形状绘制组件
 *
 * 核心技术：
 * - perfect-freehand：处理压感和笔触平滑算法
 * - getCoalescedEvents：获取高频采样点，追平原生应用跟手度
 * - 视口级 Canvas 2D + ctx.setTransform 矩阵映射（避免 15000×15000 巨幅显存占用）
 * - Path2D 缓存：已完成笔画不重复计算轮廓与 Path2D
 * - 基础形状绘制（矩形、圆形、直线、虚线、箭头）及选中编辑/删除
 */
import React, { useRef, useEffect, useCallback, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import type { DrawingLayer, DrawingPoint, DrawingStroke, ShapeType, DrawingShape, StrokeTool } from '../types';
import { getShapeAnchors, getShapeBounds, type BoxBounds } from './canvas/shapeGeometry';
import {
  applyEraserStep,
  boxesIntersect,
  getStrokeBounds,
  getViewportWorldBounds,
  partitionByDrawingLayer,
  resolveEffectiveBrushSize,
  shouldAcceptSamplePoint,
  simplifyStrokePoints,
  type EraserMode,
} from './canvas/strokeGeometry';
import {
  isSpacePanningActive,
  subscribeSelectionToolbarDrag,
  subscribeShapeInteractionPreview,
  subscribeSpacePanning,
  type ShapeInteractionPreview,
} from './canvas/canvasPerfStore';

export type { DrawingLayer, DrawingPoint, DrawingStroke, ShapeType, DrawingShape, StrokeTool };

/** 当前活跃的工具类型 */
export type ActiveTool = 'pen' | 'eraser' | ShapeType | null;

interface DrawingCanvasProps {
  /** 画布总尺寸（兼容旧参数，视口级渲染不再直接作为位图宽高） */
  canvasSize?: number;
  /** 画布相机 X 平移 MotionValue */
  cameraX?: any;
  /** 画布相机 Y 平移 MotionValue */
  cameraY?: any;
  /** 画布缩放 MotionValue */
  canvasScaleMV?: any;
  /** 视口容器引用 */
  containerRef?: React.RefObject<HTMLDivElement | null>;
  /** 是否启用绘制模式（画笔或形状） */
  isDrawing: boolean;
  /** 笔刷颜色 */
  brushColor: string;
  /** 笔刷大小 */
  brushSize: number;
  /** 当前所有笔画 */
  strokes: DrawingStroke[];
  /** 笔画变更回调 */
  onStrokesChange: (strokes: DrawingStroke[]) => void;
  /** 橡皮擦模式 */
  isErasing?: boolean;
  /** 橡皮擦视觉半径（屏幕像素） */
  eraserSize?: number;
  /** 橡皮擦模式：整笔擦 / 分段擦 */
  eraserMode?: EraserMode;
  /** 当前所有形状 */
  shapes?: DrawingShape[];
  /** 形状变更回调 */
  onShapesChange?: (shapes: DrawingShape[]) => void;
  /** 原子更新笔画与形状（单步撤销） */
  onDrawingDataChange?: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[] }) => void;
  /** 当前活跃的形状工具（null 表示画笔/荧光笔模式） */
  activeShapeTool?: ShapeType | null;
  /** 当前画笔子工具：pen(普通画笔) | highlighter(半透明荧光笔) */
  activeStrokeTool?: StrokeTool;
  /** 是否启用固定屏幕视觉粗细（随画布缩放反比例调整世界线宽） */
  screenAdaptiveBrush?: boolean;
  /** 矩形/圆形是否启用半透明填充 */
  shapeFilled?: boolean;
  /** 新建笔画/形状默认图层：front(置顶卡片之上) | back(置底卡片之下) */
  drawingLayer?: DrawingLayer;
  /** 当前选中的形状 ID 集合（支持框选/Shift 多选） */
  selectedShapeIds?: Set<string>;
  /** 当前选中的笔迹 ID 集合（支持点击/框选多选） */
  selectedStrokeIds?: Set<string>;
  showSelectionHighlight?: boolean;
}

// ── perfect-freehand 的配置（区分普通压感笔 / 荧光笔 / 数位板真实压感） ──
function getStrokeOptions(
  size: number,
  tool: StrokeTool = 'pen',
  simulatePressure: boolean = true
) {
  if (tool === 'highlighter') {
    return {
      size,
      thinning: 0,
      smoothing: 0.6,
      streamline: 0.6,
      simulatePressure: false,
      easing: (t: number) => t,
      start: { taper: 0, easing: (t: number) => t, cap: true },
      end: { taper: 0, easing: (t: number) => t, cap: true },
    };
  }
  return {
    size,
    thinning: 0.5,
    smoothing: 0.5,
    streamline: 0.5,
    simulatePressure,
    easing: (t: number) => t,
    start: {
      taper: 0,
      easing: (t: number) => t,
      cap: true,
    },
    end: {
      taper: 0,
      easing: (t: number) => t,
      cap: true,
    },
  };
}

/** 零字符串分配构建平滑 Path2D（供已完成笔画缓存使用） */
function buildStrokePath2D(stroke: number[][]): Path2D | null {
  if (!stroke.length) return null;
  const path = new Path2D();
  const [first, ...rest] = stroke;
  path.moveTo(first[0], first[1]);
  if (rest.length === 0) {
    path.closePath();
    return path;
  }
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    const b = rest[i + 1];
    if (b) {
      path.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    } else {
      path.quadraticCurveTo(a[0], a[1], first[0], first[1]);
    }
  }
  path.closePath();
  return path;
}

/** 零对象分配直接填充正在绘制的笔画轮廓（避免长线每帧拼接大字符串与新建 Path2D） */
function fillStrokePolygon(ctx: CanvasRenderingContext2D, stroke: number[][]): void {
  if (!stroke.length) return;
  const [first, ...rest] = stroke;
  ctx.beginPath();
  ctx.moveTo(first[0], first[1]);
  if (rest.length > 0) {
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      const b = rest[i + 1];
      if (b) {
        ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      } else {
        ctx.quadraticCurveTo(a[0], a[1], first[0], first[1]);
      }
    }
  }
  ctx.closePath();
  ctx.fill();
}

interface StrokeCacheEntry {
  strokeRef: DrawingStroke;
  path: Path2D;
  bounds: BoxBounds;
}

/** 生成唯一 ID */
function uid(): string {
  return `draw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ── 虚线预设 ──
const DASH_PATTERN: Record<string, number[]> = {
  'dashed-line': [16, 10],
};

/** 绘制箭头头部 */
function drawArrowHead(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, headSize: number) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headSize * Math.cos(angle - Math.PI / 6),
    toY - headSize * Math.sin(angle - Math.PI / 6),
  );
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headSize * Math.cos(angle + Math.PI / 6),
    toY - headSize * Math.sin(angle + Math.PI / 6),
  );
  ctx.stroke();
}

/** 在 canvas 上渲染一个形状 */
function renderShape(ctx: CanvasRenderingContext2D, shape: DrawingShape) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const { type, startX, startY, endX, endY, filled } = shape;

  switch (type) {
    case 'rectangle': {
      const x = Math.min(startX, endX);
      const y = Math.min(startY, endY);
      const w = Math.abs(endX - startX);
      const h = Math.abs(endY - startY);
      ctx.setLineDash([]);
      if (filled) {
        ctx.globalAlpha = 0.15;
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
      }
      ctx.strokeRect(x, y, w, h);
      break;
    }
    case 'circle': {
      const cx = (startX + endX) / 2;
      const cy = (startY + endY) / 2;
      const rx = Math.abs(endX - startX) / 2;
      const ry = Math.abs(endY - startY) / 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (filled) {
        ctx.globalAlpha = 0.15;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.stroke();
      break;
    }
    case 'line': {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      break;
    }
    case 'dashed-line': {
      ctx.setLineDash(DASH_PATTERN['dashed-line']);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case 'arrow': {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      const headSize = Math.max(12, shape.strokeWidth * 4);
      drawArrowHead(ctx, startX, startY, endX, endY, headSize);
      break;
    }
  }

  ctx.restore();
}

/** 将屏幕坐标约束为特定比例/方向（Shift 键约束） */
function constrainShape(
  startX: number, startY: number, endX: number, endY: number, type: ShapeType,
): { endX: number; endY: number } {
  const dx = endX - startX;
  const dy = endY - startY;

  if (type === 'rectangle' || type === 'circle') {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      endX: startX + size * Math.sign(dx || 1),
      endY: startY + size * Math.sign(dy || 1),
    };
  }

  if (type === 'line' || type === 'dashed-line' || type === 'arrow') {
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const angle = Math.atan2(absDy, absDx);
    const dist = Math.hypot(dx, dy);

    if (angle < Math.PI / 8) {
      return { endX: startX + dist * Math.sign(dx || 1), endY: startY };
    } else if (angle > (3 * Math.PI) / 8) {
      return { endX: startX, endY: startY + dist * Math.sign(dy || 1) };
    } else {
      const d45 = dist / Math.SQRT2;
      return {
        endX: startX + d45 * Math.sign(dx || 1),
        endY: startY + d45 * Math.sign(dy || 1),
      };
    }
  }

  return { endX, endY };
}

const EMPTY_SELECTED_SHAPE_IDS = new Set<string>();
const EMPTY_SELECTED_STROKE_IDS = new Set<string>();

export const DrawingCanvas: React.FC<DrawingCanvasProps> = React.memo(({
  cameraX,
  cameraY,
  canvasScaleMV,
  containerRef,
  isDrawing,
  brushColor,
  brushSize,
  strokes,
  onStrokesChange,
  isErasing = false,
  eraserSize = 18,
  eraserMode = 'stroke',
  shapes = [],
  onShapesChange,
  onDrawingDataChange,
  activeShapeTool = null,
  activeStrokeTool = 'pen',
  screenAdaptiveBrush = false,
  shapeFilled = false,
  drawingLayer = 'front',
  selectedShapeIds = EMPTY_SELECTED_SHAPE_IDS,
  selectedStrokeIds = EMPTY_SELECTED_STROKE_IDS,
  showSelectionHighlight = true,
}) => {
  const backCanvasRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backCanvasHasContentRef = useRef(false);
  const currentPointsRef = useRef<DrawingPoint[]>([]);
  const currentSimulatePressureRef = useRef(true);
  const currentEffectiveSizeRef = useRef(brushSize);
  const isPointerDownRef = useRef(false);
  const strokesRef = useRef(strokes);
  const shapesRef = useRef(shapes);
  const rafRef = useRef<number | null>(null);
  const strokePathCacheRef = useRef<Map<string, StrokeCacheEntry>>(new Map());

  // 形状绘制临时状态
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const shapePreviewRef = useRef<DrawingShape | null>(null);
  const shiftHeldRef = useRef(false);
  const [isSpaceHeld, setIsSpaceHeld] = useState(() => isSpacePanningActive());

  const selectedShapeIdsRef = useRef<Set<string>>(selectedShapeIds);
  useEffect(() => {
    selectedShapeIdsRef.current = selectedShapeIds;
  }, [selectedShapeIds]);

  const selectedStrokeIdsRef = useRef<Set<string>>(selectedStrokeIds);
  useEffect(() => {
    selectedStrokeIdsRef.current = selectedStrokeIds;
  }, [selectedStrokeIds]);

  const livePreviewRef = useRef<ShapeInteractionPreview | null>(null);
  const cardGroupDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // 橡皮擦单次划擦缓冲（拖擦期间仅本地预览，松手一次性提交）
  const eraserSessionRef = useRef<{
    strokes: DrawingStroke[];
    shapes: DrawingShape[];
    lastX: number;
    lastY: number;
    dirty: boolean;
  } | null>(null);
  const eraserCursorRef = useRef<{ x: number; y: number } | null>(null);
  const stylusEraserActiveRef = useRef(false);

  // 同步 refs 并清理已移除笔画的 Path2D 缓存
  useEffect(() => {
    strokesRef.current = strokes;
    const validIds = new Set(strokes.map(s => s.id));
    strokePathCacheRef.current.forEach((_, key) => {
      if (!validIds.has(key)) {
        strokePathCacheRef.current.delete(key);
      }
    });
  }, [strokes]);

  useEffect(() => {
    shapesRef.current = shapes;
  }, [shapes]);

  // 订阅统一 Space 抓手状态 + 监听 Shift 键用于形状比例约束
  useEffect(() => {
    const unsubSpace = subscribeSpacePanning(setIsSpaceHeld);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = false;
    };
    const onBlur = () => {
      shiftHeldRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      unsubSpace();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // ── 双层渲染所有笔画 + 形状 + 当前正在绘制的笔画/形状 ──
  const renderAll = useCallback(() => {
    const frontCanvas = canvasRef.current;
    if (!frontCanvas) return;

    const container = containerRef?.current;
    const cssW = container ? container.clientWidth : frontCanvas.clientWidth || window.innerWidth;
    const cssH = container ? container.clientHeight : frontCanvas.clientHeight || window.innerHeight;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const pixelW = Math.max(1, Math.round(cssW * dpr));
    const pixelH = Math.max(1, Math.round(cssH * dpr));

    if (frontCanvas.width !== pixelW || frontCanvas.height !== pixelH) {
      frontCanvas.width = pixelW;
      frontCanvas.height = pixelH;
    }

    const frontCtx = frontCanvas.getContext('2d');
    if (!frontCtx) return;

    const scale = canvasScaleMV ? canvasScaleMV.get() : 1;
    const tx = cameraX ? cameraX.get() : 0;
    const ty = cameraY ? cameraY.get() : 0;
    const viewportBounds = getViewportWorldBounds(tx, ty, scale, cssW, cssH, 64);

    const activeStrokes = eraserSessionRef.current ? eraserSessionRef.current.strokes : strokesRef.current;
    const activeShapes = eraserSessionRef.current ? eraserSessionRef.current.shapes : shapesRef.current;
    const { back: backStrokes, front: frontStrokes } = partitionByDrawingLayer(activeStrokes);
    const { back: backShapes, front: frontShapes } = partitionByDrawingLayer(activeShapes);

    const activeSelectedIds = selectedShapeIdsRef.current;
    const activeSelectedStrokeIds = selectedStrokeIdsRef.current;
    const preview = livePreviewRef.current;
    const groupDx = preview ? preview.dx : cardGroupDeltaRef.current.dx;
    const groupDy = preview ? preview.dy : cardGroupDeltaRef.current.dy;

    const getDisplayedShape = (shape: DrawingShape): DrawingShape => {
      if (preview?.resizedShape && preview.resizedShape.id === shape.id) {
        return preview.resizedShape;
      }
      if (activeSelectedIds.has(shape.id) && (groupDx !== 0 || groupDy !== 0)) {
        return {
          ...shape,
          startX: shape.startX + groupDx,
          startY: shape.startY + groupDy,
          endX: shape.endX + groupDx,
          endY: shape.endY + groupDy,
        };
      }
      return shape;
    };

    const getOrBuildStrokeCache = (stroke: DrawingStroke): StrokeCacheEntry | null => {
      const existing = strokePathCacheRef.current.get(stroke.id);
      if (existing && existing.strokeRef === stroke) {
        return existing;
      }
      const bounds = getStrokeBounds(stroke, true);
      if (!bounds) return null;
      const tool: StrokeTool = stroke.tool ?? 'pen';
      const simulatePressure = stroke.simulatePressure ?? (tool !== 'highlighter');
      const outlinePoints = getStroke(
        stroke.points.map(p => [p.x, p.y, p.pressure]),
        getStrokeOptions(stroke.size, tool, simulatePressure)
      );
      const path = buildStrokePath2D(outlinePoints);
      if (!path) return null;
      const entry: StrokeCacheEntry = { strokeRef: stroke, path, bounds };
      strokePathCacheRef.current.set(stroke.id, entry);
      return entry;
    };

    const drawStrokeList = (ctx: CanvasRenderingContext2D, list: DrawingStroke[]) => {
      for (const stroke of list) {
        const entry = getOrBuildStrokeCache(stroke);
        if (!entry) continue;
        const isMoving = activeSelectedStrokeIds.has(stroke.id) && (groupDx !== 0 || groupDy !== 0);
        const testBounds = isMoving
          ? {
              minX: entry.bounds.minX + groupDx,
              minY: entry.bounds.minY + groupDy,
              maxX: entry.bounds.maxX + groupDx,
              maxY: entry.bounds.maxY + groupDy,
            }
          : entry.bounds;
        if (!boxesIntersect(testBounds, viewportBounds)) continue;
        const alpha = stroke.opacity ?? (stroke.tool === 'highlighter' ? 0.35 : 1);
        if (alpha < 1 || isMoving) {
          ctx.save();
          if (isMoving) ctx.translate(groupDx, groupDy);
          if (alpha < 1) ctx.globalAlpha = alpha;
          ctx.fillStyle = stroke.color;
          ctx.fill(entry.path);
          ctx.restore();
        } else {
          ctx.fillStyle = stroke.color;
          ctx.fill(entry.path);
        }
      }
    };

    const drawShapeList = (ctx: CanvasRenderingContext2D, list: DrawingShape[]) => {
      for (const shape of list) {
        const displayed = getDisplayedShape(shape);
        if (!boxesIntersect(getShapeBounds(displayed, true), viewportBounds)) continue;
        renderShape(ctx, displayed);
      }
    };

    const drawInProgress = (ctx: CanvasRenderingContext2D) => {
      const currentPoints = currentPointsRef.current;
      if (currentPoints.length > 0) {
        const outlinePoints = getStroke(
          currentPoints.map(p => [p.x, p.y, p.pressure]),
          getStrokeOptions(
            currentEffectiveSizeRef.current,
            activeStrokeTool,
            currentSimulatePressureRef.current
          )
        );
        if (outlinePoints.length > 0) {
          const alpha = activeStrokeTool === 'highlighter' ? 0.35 : 1;
          if (alpha < 1) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = brushColor;
            fillStrokePolygon(ctx, outlinePoints);
            ctx.restore();
          } else {
            ctx.fillStyle = brushColor;
            fillStrokePolygon(ctx, outlinePoints);
          }
        }
      }

      const drawingPreview = shapePreviewRef.current;
      if (drawingPreview) {
        renderShape(ctx, drawingPreview);
      }
    };

    const inProgressTargetsBack =
      drawingLayer === 'back' &&
      (currentPointsRef.current.length > 0 || shapePreviewRef.current !== null);
    const hasBackContent = backStrokes.length > 0 || backShapes.length > 0 || inProgressTargetsBack;

    // 1. 置底背景层（z-index: 1，位于卡片之下；无内容时跳过重绘）
    const backCanvas = backCanvasRef.current;
    if (backCanvas && (hasBackContent || backCanvasHasContentRef.current)) {
      if (backCanvas.width !== pixelW || backCanvas.height !== pixelH) {
        backCanvas.width = pixelW;
        backCanvas.height = pixelH;
      }
      const backCtx = backCanvas.getContext('2d');
      if (backCtx) {
        backCtx.setTransform(1, 0, 0, 1, 0, 0);
        backCtx.clearRect(0, 0, pixelW, pixelH);
        if (hasBackContent) {
          backCtx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty);
          drawStrokeList(backCtx, backStrokes);
          drawShapeList(backCtx, backShapes);
          if (inProgressTargetsBack) {
            drawInProgress(backCtx);
          }
        }
      }
      backCanvasHasContentRef.current = hasBackContent;
    }

    // 2. 置顶批注与交互层（z-index: 25/30，位于卡片之上，非绘制态 pointer-events: none 不挡卡片操作）
    frontCtx.setTransform(1, 0, 0, 1, 0, 0);
    frontCtx.clearRect(0, 0, pixelW, pixelH);
    frontCtx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty);

    drawStrokeList(frontCtx, frontStrokes);
    drawShapeList(frontCtx, frontShapes);
    if (!inProgressTargetsBack) {
      drawInProgress(frontCtx);
    }

    // 渲染橡皮擦实时圆形范围光标（始终在最顶层清晰可见）
    const showEraserRing = isDrawing && !isSpaceHeld && (isErasing || stylusEraserActiveRef.current);
    if (showEraserRing && eraserCursorRef.current) {
      const worldRadius = eraserSize / Math.max(0.1, scale);
      const { x: ex, y: ey } = eraserCursorRef.current;
      frontCtx.save();
      frontCtx.beginPath();
      frontCtx.arc(ex, ey, worldRadius, 0, Math.PI * 2);
      frontCtx.fillStyle = 'rgba(244, 63, 94, 0.08)';
      frontCtx.fill();
      frontCtx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
      frontCtx.lineWidth = 2 / Math.max(0.1, scale);
      frontCtx.stroke();
      frontCtx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      frontCtx.lineWidth = 1.1 / Math.max(0.1, scale);
      frontCtx.stroke();
      if (eraserMode === 'partial') {
        const cross = 3 / Math.max(0.1, scale);
        frontCtx.beginPath();
        frontCtx.moveTo(ex - cross, ey);
        frontCtx.lineTo(ex + cross, ey);
        frontCtx.moveTo(ex, ey - cross);
        frontCtx.lineTo(ex, ey + cross);
        frontCtx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
        frontCtx.lineWidth = 1.2 / Math.max(0.1, scale);
        frontCtx.stroke();
      }
      frontCtx.restore();
    }

    // 渲染选中笔迹的高亮虚线外框（始终在顶层绘制，避免被卡片遮挡）
    if (showSelectionHighlight && activeSelectedStrokeIds.size > 0) {
      for (const stroke of activeStrokes) {
        if (!activeSelectedStrokeIds.has(stroke.id)) continue;
        const entry = getOrBuildStrokeCache(stroke);
        if (!entry) continue;
        const dx = groupDx;
        const dy = groupDy;
        const pad = 4 / Math.max(0.25, scale);
        const x = entry.bounds.minX + dx - pad;
        const y = entry.bounds.minY + dy - pad;
        const w = entry.bounds.maxX - entry.bounds.minX + pad * 2;
        const h = entry.bounds.maxY - entry.bounds.minY + pad * 2;
        frontCtx.save();
        frontCtx.strokeStyle = '#3b82f6';
        frontCtx.lineWidth = 1.5 / Math.max(0.25, scale);
        frontCtx.setLineDash([5 / Math.max(0.25, scale), 4 / Math.max(0.25, scale)]);
        frontCtx.strokeRect(x, y, w, h);
        frontCtx.setLineDash([]);
        frontCtx.restore();
      }
    }

    // 渲染选中形状的高亮轮廓与缩放控制锚点（始终在顶层绘制，避免被卡片遮挡）
    if (showSelectionHighlight && activeSelectedIds.size > 0) {
      const showHandles = activeSelectedIds.size === 1;
      for (const rawShape of activeShapes) {
        if (!activeSelectedIds.has(rawShape.id)) continue;
        const shape = getDisplayedShape(rawShape);
        frontCtx.save();
        frontCtx.strokeStyle = '#3b82f6';
        frontCtx.fillStyle = '#ffffff';
        frontCtx.lineWidth = 1.5 / Math.max(0.25, scale);
        const x = Math.min(shape.startX, shape.endX);
        const y = Math.min(shape.startY, shape.endY);
        const w = Math.abs(shape.endX - shape.startX);
        const h = Math.abs(shape.endY - shape.startY);

        if (shape.type !== 'line' && shape.type !== 'dashed-line' && shape.type !== 'arrow') {
          frontCtx.setLineDash([5 / Math.max(0.25, scale), 4 / Math.max(0.25, scale)]);
          frontCtx.strokeRect(x - 4, y - 4, w + 8, h + 8);
          frontCtx.setLineDash([]);
        } else {
          frontCtx.save();
          frontCtx.strokeStyle = 'rgba(59, 130, 246, 0.45)';
          frontCtx.lineWidth = (shape.strokeWidth || 2) + 6 / Math.max(0.25, scale);
          frontCtx.lineCap = 'round';
          frontCtx.beginPath();
          frontCtx.moveTo(shape.startX, shape.startY);
          frontCtx.lineTo(shape.endX, shape.endY);
          frontCtx.stroke();
          frontCtx.restore();
        }

        if (showHandles) {
          const anchorHalf = 4.5 / Math.max(0.35, scale);
          const anchors = getShapeAnchors(shape);
          for (const anchor of anchors) {
            frontCtx.fillRect(anchor.x - anchorHalf, anchor.y - anchorHalf, anchorHalf * 2, anchorHalf * 2);
            frontCtx.strokeRect(anchor.x - anchorHalf, anchor.y - anchorHalf, anchorHalf * 2, anchorHalf * 2);
          }
        } else if (shape.type === 'line' || shape.type === 'dashed-line' || shape.type === 'arrow') {
          const r = 3.5 / Math.max(0.35, scale);
          for (const pt of [{ x: shape.startX, y: shape.startY }, { x: shape.endX, y: shape.endY }]) {
            frontCtx.beginPath();
            frontCtx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
            frontCtx.fill();
            frontCtx.stroke();
          }
        }
        frontCtx.restore();
      }
    }
  }, [brushColor, brushSize, activeStrokeTool, drawingLayer, isDrawing, isErasing, isSpaceHeld, eraserSize, eraserMode, selectedShapeIds, selectedStrokeIds, showSelectionHighlight, cameraX, cameraY, canvasScaleMV, containerRef]);

  const scheduleRender = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      renderAll();
    });
  }, [renderAll]);

  // 订阅实时形状拖拽/缩放预览及多选卡片联动偏移（60fps 零 React 重渲染）
  useEffect(() => {
    const unsubShapePreview = subscribeShapeInteractionPreview((preview) => {
      livePreviewRef.current = preview;
      scheduleRender();
    });
    const unsubCardDrag = subscribeSelectionToolbarDrag((dx, dy) => {
      cardGroupDeltaRef.current = { dx, dy };
      if (selectedShapeIdsRef.current.size > 0 || selectedStrokeIdsRef.current.size > 0) {
        scheduleRender();
      }
    });
    const resetCardDelta = () => {
      if (cardGroupDeltaRef.current.dx !== 0 || cardGroupDeltaRef.current.dy !== 0) {
        cardGroupDeltaRef.current = { dx: 0, dy: 0 };
        scheduleRender();
      }
    };
    window.addEventListener('pointerup', resetCardDelta);
    return () => {
      unsubShapePreview();
      unsubCardDrag();
      window.removeEventListener('pointerup', resetCardDelta);
    };
  }, [scheduleRender]);

  // 每当 strokes / shapes / selectedShapeIds / selectedStrokeIds 变化时重新渲染
  useEffect(() => {
    renderAll();
  }, [strokes, shapes, selectedShapeIds, selectedStrokeIds, renderAll]);

  // 订阅相机移动、缩放与容器尺寸变化
  useEffect(() => {
    const unsubX = cameraX?.on ? cameraX.on('change', scheduleRender) : undefined;
    const unsubY = cameraY?.on ? cameraY.on('change', scheduleRender) : undefined;
    const unsubScale = canvasScaleMV?.on ? canvasScaleMV.on('change', scheduleRender) : undefined;

    let resizeObserver: ResizeObserver | null = null;
    if (containerRef?.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleRender);
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      if (unsubX) unsubX();
      if (unsubY) unsubY();
      if (unsubScale) unsubScale();
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [cameraX, cameraY, canvasScaleMV, containerRef, scheduleRender]);

  // ── 计算当前缩放下的橡皮世界半径（与圆形预览光标 1:1 保持一致） ──
  const getWorldEraserRadius = useCallback(() => {
    const scale = canvasScaleMV ? canvasScaleMV.get() : 1;
    return eraserSize / Math.max(0.1, scale);
  }, [eraserSize, canvasScaleMV]);

  // ── 橡皮擦本地缓冲单步擦除（不直接提交状态，待松手一次性写入） ──
  const runEraserSegment = useCallback((x1: number, y1: number, x2: number, y2: number) => {
    const session = eraserSessionRef.current;
    if (!session) return;
    const radius = getWorldEraserRadius();
    const res = applyEraserStep(
      session.strokes,
      session.shapes,
      x1,
      y1,
      x2,
      y2,
      radius,
      eraserMode,
      uid
    );
    session.lastX = x2;
    session.lastY = y2;
    if (res.changed) {
      session.strokes = res.strokes;
      session.shapes = res.shapes;
      session.dirty = true;
    }
  }, [getWorldEraserRadius, eraserMode]);

  // ── 屏幕事件坐标转换到画布世界坐标 ──
  const getCanvasCoords = useCallback((e: React.PointerEvent | PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const scale = canvasScaleMV ? canvasScaleMV.get() : 1;
    const tx = cameraX ? cameraX.get() : 0;
    const ty = cameraY ? cameraY.get() : 0;
    return {
      x: (screenX - tx) / scale,
      y: (screenY - ty) / scale,
    };
  }, [cameraX, cameraY, canvasScaleMV]);

  // ── Pointer 事件处理 ──
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (!isDrawing) return;
    const isStylusEraser = e.pointerType === 'pen' && ((e.buttons & 32) !== 0 || e.button === 5);
    if (e.button !== 0 && !isStylusEraser) return;
    if (document.body.dataset.spacePanning === 'true') return;
    e.preventDefault();
    e.stopPropagation();

    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.setPointerCapture(e.pointerId);
    isPointerDownRef.current = true;

    const { x, y } = getCanvasCoords(e);
    const scale = canvasScaleMV ? canvasScaleMV.get() : 1;

    if (isErasing || isStylusEraser) {
      stylusEraserActiveRef.current = isStylusEraser;
      eraserCursorRef.current = { x, y };
      eraserSessionRef.current = {
        strokes: strokesRef.current,
        shapes: shapesRef.current,
        lastX: x,
        lastY: y,
        dirty: false,
      };
      runEraserSegment(x, y, x, y);
      scheduleRender();
    } else if (activeShapeTool) {
      currentEffectiveSizeRef.current = resolveEffectiveBrushSize(brushSize, scale, screenAdaptiveBrush);
      shapeStartRef.current = { x, y };
      shapePreviewRef.current = null;
    } else {
      const isRealPen = e.pointerType === 'pen';
      currentSimulatePressureRef.current = activeStrokeTool === 'highlighter' ? false : !isRealPen;
      currentEffectiveSizeRef.current = resolveEffectiveBrushSize(brushSize, scale, screenAdaptiveBrush);
      const pressure = isRealPen && e.pressure > 0 ? Math.max(0.05, Math.min(1, e.pressure)) : 0.5;
      currentPointsRef.current = [{ x, y, pressure }];
      renderAll();
    }
  }, [isDrawing, isErasing, activeShapeTool, activeStrokeTool, brushSize, screenAdaptiveBrush, canvasScaleMV, runEraserSegment, renderAll, scheduleRender, getCanvasCoords]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDrawing) return;

    const isStylusEraserHover = e.pointerType === 'pen' && (e.buttons & 32) !== 0;
    if (!isPointerDownRef.current) {
      if (isErasing || isStylusEraserHover) {
        stylusEraserActiveRef.current = isStylusEraserHover;
        eraserCursorRef.current = getCanvasCoords(e);
        scheduleRender();
      } else if (eraserCursorRef.current) {
        eraserCursorRef.current = null;
        stylusEraserActiveRef.current = false;
        scheduleRender();
      }
      return;
    }

    if (!(e.buttons & 1) && !(e.buttons & 32)) return;
    e.preventDefault();
    e.stopPropagation();

    const canvas = canvasRef.current;
    if (!canvas) return;

    const { x, y } = getCanvasCoords(e);

    if (eraserSessionRef.current) {
      const coalescedEvents = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
      for (const ce of coalescedEvents) {
        const coords = getCanvasCoords(ce as unknown as React.PointerEvent);
        runEraserSegment(eraserSessionRef.current.lastX, eraserSessionRef.current.lastY, coords.x, coords.y);
      }
      eraserCursorRef.current = { x, y };
      scheduleRender();
      return;
    }

    if (activeShapeTool && shapeStartRef.current) {
      let endX = x;
      let endY = y;

      if (shiftHeldRef.current) {
        const constrained = constrainShape(
          shapeStartRef.current.x, shapeStartRef.current.y,
          x, y, activeShapeTool,
        );
        endX = constrained.endX;
        endY = constrained.endY;
      }

      shapePreviewRef.current = {
        id: 'preview',
        type: activeShapeTool,
        startX: shapeStartRef.current.x,
        startY: shapeStartRef.current.y,
        endX,
        endY,
        color: brushColor,
        strokeWidth: currentEffectiveSizeRef.current,
        filled: shapeFilled,
        ...(drawingLayer === 'back' ? { layer: 'back' as const } : {}),
      };

      scheduleRender();
      return;
    }

    const scale = canvasScaleMV ? canvasScaleMV.get() : 1;
    const minSampleDist = 1.5 / Math.max(0.25, scale);
    const isRealPen = e.pointerType === 'pen';
    const coalescedEvents = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];

    let appended = false;
    for (const ce of coalescedEvents) {
      const coords = getCanvasCoords(ce as unknown as React.PointerEvent);
      const pts = currentPointsRef.current;
      if (pts.length > 0 && !shouldAcceptSamplePoint(pts[pts.length - 1], coords.x, coords.y, minSampleDist)) {
        continue;
      }
      const rawPressure = (ce as PointerEvent).pressure;
      const pressure = isRealPen && rawPressure > 0 ? Math.max(0.05, Math.min(1, rawPressure)) : 0.5;
      pts.push({ x: coords.x, y: coords.y, pressure });
      appended = true;
    }

    if (appended) {
      scheduleRender();
    }
  }, [isDrawing, isErasing, activeShapeTool, shapeFilled, drawingLayer, runEraserSegment, scheduleRender, brushColor, canvasScaleMV, getCanvasCoords]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!isPointerDownRef.current) return;
    if (e.button !== 0 && e.button !== 5 && !stylusEraserActiveRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    isPointerDownRef.current = false;

    const canvas = canvasRef.current;
    if (canvas && canvas.hasPointerCapture?.(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }

    if (eraserSessionRef.current) {
      const session = eraserSessionRef.current;
      eraserSessionRef.current = null;
      stylusEraserActiveRef.current = false;
      if (session.dirty) {
        const updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[] } = {};
        if (session.strokes !== strokesRef.current) updates.strokes = session.strokes;
        if (session.shapes !== shapesRef.current) updates.shapes = session.shapes;
        if (onDrawingDataChange && (updates.strokes !== undefined || updates.shapes !== undefined)) {
          onDrawingDataChange(updates);
        } else {
          if (updates.strokes !== undefined) onStrokesChange(updates.strokes);
          if (updates.shapes !== undefined && onShapesChange) onShapesChange(updates.shapes);
        }
      }
      scheduleRender();
      currentPointsRef.current = [];
      return;
    }

    if (activeShapeTool && shapeStartRef.current && onShapesChange) {
      const { x, y } = getCanvasCoords(e);
      let endX = x;
      let endY = y;

      if (shiftHeldRef.current) {
        const constrained = constrainShape(
          shapeStartRef.current.x, shapeStartRef.current.y,
          x, y, activeShapeTool,
        );
        endX = constrained.endX;
        endY = constrained.endY;
      }

      const dist = Math.hypot(endX - shapeStartRef.current.x, endY - shapeStartRef.current.y);
      if (dist > 3) {
        const newShape: DrawingShape = {
          id: uid(),
          type: activeShapeTool,
          startX: shapeStartRef.current.x,
          startY: shapeStartRef.current.y,
          endX,
          endY,
          color: brushColor,
          strokeWidth: currentEffectiveSizeRef.current,
          filled: shapeFilled,
          ...(drawingLayer === 'back' ? { layer: 'back' as const } : {}),
          createdAt: Date.now(),
        };
        onShapesChange([...shapesRef.current, newShape]);
      }

      shapeStartRef.current = null;
      shapePreviewRef.current = null;
      renderAll();
    } else if (!isErasing && currentPointsRef.current.length > 0) {
      const scale = canvasScaleMV ? canvasScaleMV.get() : 1;
      const epsilon = Math.max(0.35, 0.7 / Math.max(0.25, scale));
      const simplifiedPoints = simplifyStrokePoints(currentPointsRef.current, epsilon);
      if (simplifiedPoints.length > 0) {
        const newStroke: DrawingStroke = {
          id: uid(),
          points: simplifiedPoints,
          color: brushColor,
          size: currentEffectiveSizeRef.current,
          ...(activeStrokeTool === 'highlighter' ? { tool: 'highlighter' as const, opacity: 0.35 } : {}),
          ...(activeStrokeTool !== 'highlighter' && currentSimulatePressureRef.current === false
            ? { simulatePressure: false }
            : {}),
          ...(drawingLayer === 'back' ? { layer: 'back' as const } : {}),
          createdAt: Date.now(),
        };
        onStrokesChange([...strokesRef.current, newStroke]);
      }
    }

    currentPointsRef.current = [];
  }, [isErasing, activeShapeTool, activeStrokeTool, shapeFilled, drawingLayer, brushColor, canvasScaleMV, onStrokesChange, onShapesChange, onDrawingDataChange, renderAll, scheduleRender, getCanvasCoords]);

  const handlePointerLeave = useCallback(() => {
    if (eraserCursorRef.current) {
      eraserCursorRef.current = null;
      if (!isPointerDownRef.current) {
        stylusEraserActiveRef.current = false;
      }
      scheduleRender();
    }
  }, [scheduleRender]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const isInteractiveOverlay = isDrawing && !isSpaceHeld;

  const getCursor = () => {
    if (!isInteractiveOverlay) return 'default';
    if (isErasing) return 'none';
    if (activeShapeTool) return 'crosshair';
    return 'crosshair';
  };

  return (
    <>
      {/* 置底背景涂鸦层：位于卡片(z-index: 2)之下 */}
      <canvas
        ref={backCanvasRef}
        className="absolute left-0 top-0 w-full h-full pointer-events-none"
        style={{ zIndex: 1 }}
      />
      {/* 置顶批注与绘制交互层：始终位于卡片之上，非绘制态 pointer-events: none 不干扰卡片点击 */}
      <canvas
        ref={canvasRef}
        className="absolute left-0 top-0 w-full h-full"
        style={{
          zIndex: isInteractiveOverlay ? 30 : 25,
          pointerEvents: isInteractiveOverlay ? 'auto' : 'none',
          cursor: getCursor(),
          touchAction: 'none',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />
    </>
  );
});

export default DrawingCanvas;
