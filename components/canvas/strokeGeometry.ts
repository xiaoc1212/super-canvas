/**
 * strokeGeometry.ts
 * 手写笔迹几何、碰撞检测、橡皮擦分段拆分、抽稀与框选平移纯函数（无 React 依赖）
 */
import type { DrawingLayer, DrawingPoint, DrawingShape, DrawingStroke } from '../../types.ts';
import {
  distanceToSegment,
  getShapeBounds,
  isPointNearShape,
  segmentIntersectsBox,
  type BoxBounds,
} from './shapeGeometry.ts';

export type EraserMode = 'stroke' | 'partial';

export function partitionByDrawingLayer<T extends { layer?: DrawingLayer }>(
  items: readonly T[]
): { back: T[]; front: T[] } {
  const back: T[] = [];
  const front: T[] = [];
  for (const item of items) {
    if (item.layer === 'back') {
      back.push(item);
    } else {
      front.push(item);
    }
  }
  return { back, front };
}

export function boxesIntersect(a: BoxBounds, b: BoxBounds): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

export function getStrokeBounds(stroke: DrawingStroke, includeSize = true): BoxBounds | null {
  if (!stroke.points || stroke.points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  if (!Number.isFinite(minX)) return null;
  const pad = includeSize ? (stroke.size || 0) / 2 : 0;
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function orientation(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return (
    px >= Math.min(ax, bx) - 1e-9 &&
    px <= Math.max(ax, bx) + 1e-9 &&
    py >= Math.min(ay, by) - 1e-9 &&
    py <= Math.max(ay, by) + 1e-9
  );
}

export function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const o1 = orientation(ax, ay, bx, by, cx, cy);
  const o2 = orientation(ax, ay, bx, by, dx, dy);
  const o3 = orientation(cx, cy, dx, dy, ax, ay);
  const o4 = orientation(cx, cy, dx, dy, bx, by);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (Math.abs(o1) <= 1e-9 && onSegment(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(o2) <= 1e-9 && onSegment(ax, ay, bx, by, dx, dy)) return true;
  if (Math.abs(o3) <= 1e-9 && onSegment(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(o4) <= 1e-9 && onSegment(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

export function distanceBetweenSegments(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    distanceToSegment(ax, ay, cx, cy, dx, dy),
    distanceToSegment(bx, by, cx, cy, dx, dy),
    distanceToSegment(cx, cy, ax, ay, bx, by),
    distanceToSegment(dx, dy, ax, ay, bx, by)
  );
}

export function isPointNearStroke(
  px: number,
  py: number,
  stroke: DrawingStroke,
  threshold: number,
  cachedBounds?: BoxBounds | null
): boolean {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return false;
  const bounds = cachedBounds ?? getStrokeBounds(stroke, true);
  if (!bounds) return false;
  if (
    px < bounds.minX - threshold ||
    px > bounds.maxX + threshold ||
    py < bounds.minY - threshold ||
    py > bounds.maxY + threshold
  ) {
    return false;
  }

  const tol = threshold + (stroke.size || 0) / 2;
  if (pts.length === 1) {
    return Math.hypot(px - pts[0].x, py - pts[0].y) <= tol;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (distanceToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tol) {
      return true;
    }
  }
  return false;
}

export function isSegmentNearStroke(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: DrawingStroke,
  threshold: number,
  cachedBounds?: BoxBounds | null
): boolean {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return false;
  const bounds = cachedBounds ?? getStrokeBounds(stroke, true);
  if (!bounds) return false;

  const segBox: BoxBounds = {
    minX: Math.min(x1, x2) - threshold,
    minY: Math.min(y1, y2) - threshold,
    maxX: Math.max(x1, x2) + threshold,
    maxY: Math.max(y1, y2) + threshold,
  };
  if (!boxesIntersect(bounds, segBox)) return false;

  const tol = threshold + (stroke.size || 0) / 2;
  if (pts.length === 1) {
    return distanceToSegment(pts[0].x, pts[0].y, x1, y1, x2, y2) <= tol;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (
      distanceBetweenSegments(
        x1,
        y1,
        x2,
        y2,
        pts[i].x,
        pts[i].y,
        pts[i + 1].x,
        pts[i + 1].y
      ) <= tol
    ) {
      return true;
    }
  }
  return false;
}

export function isSegmentNearShape(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  shape: DrawingShape,
  threshold: number
): boolean {
  const shapeBox = getShapeBounds(shape, true);
  const segBox: BoxBounds = {
    minX: Math.min(x1, x2) - threshold,
    minY: Math.min(y1, y2) - threshold,
    maxX: Math.max(x1, x2) + threshold,
    maxY: Math.max(y1, y2) + threshold,
  };
  if (!boxesIntersect(shapeBox, segBox)) return false;

  if (isPointNearShape(x1, y1, shape, threshold)) return true;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist === 0) return false;
  if (isPointNearShape(x2, y2, shape, threshold)) return true;

  const step = Math.max(4, threshold * 0.5);
  const steps = Math.ceil(dist / step);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isPointNearShape(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, shape, threshold)) {
      return true;
    }
  }
  return false;
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

export function eraseStrokeBySegment(
  stroke: DrawingStroke,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  eraserRadius: number,
  idFactory: () => string
): DrawingStroke[] {
  if (!isSegmentNearStroke(x1, y1, x2, y2, stroke, eraserRadius)) {
    return [stroke];
  }

  const pts = stroke.points;
  if (pts.length <= 1) return [];

  const cutRadius = eraserRadius + (stroke.size || 0) * 0.25;
  const maxStep = Math.max(3, Math.min(eraserRadius * 0.35, 8));
  const refined: DrawingPoint[] = [pts[0]];

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const nearEraser =
      segLen > maxStep &&
      distanceBetweenSegments(x1, y1, x2, y2, a.x, a.y, b.x, b.y) <= cutRadius + maxStep;
    if (nearEraser) {
      const steps = Math.ceil(segLen / maxStep);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        refined.push({
          x: roundCoord(a.x + (b.x - a.x) * t),
          y: roundCoord(a.y + (b.y - a.y) * t),
          pressure: Math.round((a.pressure + (b.pressure - a.pressure) * t) * 1000) / 1000,
        });
      }
    }
    refined.push(b);
  }

  const pieces: DrawingPoint[][] = [];
  let current: DrawingPoint[] = [];

  for (const pt of refined) {
    const insideEraser = distanceToSegment(pt.x, pt.y, x1, y1, x2, y2) <= cutRadius;
    if (insideEraser) {
      if (current.length >= 2) {
        pieces.push(current);
      }
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    pieces.push(current);
  }

  return pieces.map(points => ({
    ...stroke,
    id: idFactory(),
    points,
  }));
}

export function applyEraserStep(
  strokes: DrawingStroke[],
  shapes: DrawingShape[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  eraserRadius: number,
  mode: EraserMode,
  idFactory: () => string
): { strokes: DrawingStroke[]; shapes: DrawingShape[]; changed: boolean } {
  let strokesChanged = false;
  const nextStrokes: DrawingStroke[] = [];

  for (const stroke of strokes) {
    if (mode === 'partial') {
      const result = eraseStrokeBySegment(stroke, x1, y1, x2, y2, eraserRadius, idFactory);
      if (result.length !== 1 || result[0] !== stroke) {
        strokesChanged = true;
      }
      for (const piece of result) {
        nextStrokes.push(piece);
      }
    } else {
      if (isSegmentNearStroke(x1, y1, x2, y2, stroke, eraserRadius)) {
        strokesChanged = true;
      } else {
        nextStrokes.push(stroke);
      }
    }
  }

  let shapesChanged = false;
  const nextShapes: DrawingShape[] = [];
  for (const shape of shapes) {
    if (isSegmentNearShape(x1, y1, x2, y2, shape, eraserRadius)) {
      shapesChanged = true;
    } else {
      nextShapes.push(shape);
    }
  }

  if (!strokesChanged && !shapesChanged) {
    return { strokes, shapes, changed: false };
  }

  return {
    strokes: strokesChanged ? nextStrokes : strokes,
    shapes: shapesChanged ? nextShapes : shapes,
    changed: true,
  };
}

export function shouldAcceptSamplePoint(
  lastPoint: DrawingPoint,
  x: number,
  y: number,
  minDistance: number
): boolean {
  const dx = x - lastPoint.x;
  const dy = y - lastPoint.y;
  return dx * dx + dy * dy >= minDistance * minDistance;
}

function roundPoint(pt: DrawingPoint): DrawingPoint {
  return {
    x: roundCoord(pt.x),
    y: roundCoord(pt.y),
    pressure: Math.round(pt.pressure * 1000) / 1000,
  };
}

/**
 * 迭代版 Ramer-Douglas-Peucker（RDP）抽稀：
 * 同时兼顾空间偏离距离与压感变化幅度，避免极长笔画溢出调用栈并大幅压缩 JSON 存储体积。
 */
export function simplifyStrokePoints(
  points: readonly DrawingPoint[],
  epsilon: number
): DrawingPoint[] {
  const n = points.length;
  if (n === 0) return [];
  if (n <= 2 || epsilon <= 0) {
    return points.map(roundPoint);
  }

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    const a = points[start];
    const b = points[end];
    const segDx = b.x - a.x;
    const segDy = b.y - a.y;
    const segLenSq = segDx * segDx + segDy * segDy;

    let maxError = -1;
    let maxIdx = -1;

    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const spatialDist = distanceToSegment(p.x, p.y, a.x, a.y, b.x, b.y);
      let t = (i - start) / (end - start);
      if (segLenSq > 1e-6) {
        t = Math.max(0, Math.min(1, ((p.x - a.x) * segDx + (p.y - a.y) * segDy) / segLenSq));
      }
      const interpPressure = a.pressure + (b.pressure - a.pressure) * t;
      const pressureError = Math.abs(p.pressure - interpPressure) * 8;
      const err = Math.max(spatialDist, pressureError);
      if (err > maxError) {
        maxError = err;
        maxIdx = i;
      }
    }

    if (maxError > epsilon && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const result: DrawingPoint[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) result.push(roundPoint(points[i]));
  }
  return result;
}

export function resolveEffectiveBrushSize(
  brushSize: number,
  scale: number,
  screenAdaptive: boolean
): number {
  if (!screenAdaptive) return brushSize;
  const safeScale = Math.max(0.1, scale);
  return Math.max(0.5, Math.round((brushSize / safeScale) * 10) / 10);
}

export function getViewportWorldBounds(
  tx: number,
  ty: number,
  scale: number,
  cssW: number,
  cssH: number,
  marginPx = 48
): BoxBounds {
  const safeScale = Math.max(0.05, scale);
  const worldMargin = marginPx / safeScale;
  return {
    minX: -tx / safeScale - worldMargin,
    minY: -ty / safeScale - worldMargin,
    maxX: (cssW - tx) / safeScale + worldMargin,
    maxY: (cssH - ty) / safeScale + worldMargin,
  };
}

export function doesStrokeIntersectBox(stroke: DrawingStroke, box: BoxBounds): boolean {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return false;
  const bounds = getStrokeBounds(stroke, true);
  if (!bounds || !boxesIntersect(bounds, box)) return false;

  const halfSize = (stroke.size || 0) / 2;
  const expandedBox: BoxBounds = {
    minX: box.minX - halfSize,
    minY: box.minY - halfSize,
    maxX: box.maxX + halfSize,
    maxY: box.maxY + halfSize,
  };

  if (pts.length === 1) {
    return (
      pts[0].x >= expandedBox.minX &&
      pts[0].x <= expandedBox.maxX &&
      pts[0].y >= expandedBox.minY &&
      pts[0].y <= expandedBox.maxY
    );
  }

  for (let i = 0; i < pts.length - 1; i++) {
    if (segmentIntersectsBox(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, expandedBox)) {
      return true;
    }
  }
  return false;
}

export function getBoxSelectedStrokeIds(
  strokes: readonly DrawingStroke[],
  box: BoxBounds
): Set<string> {
  const selected = new Set<string>();
  for (const stroke of strokes) {
    if (doesStrokeIntersectBox(stroke, box)) {
      selected.add(stroke.id);
    }
  }
  return selected;
}

export function translateStrokes(
  strokes: readonly DrawingStroke[],
  selectedIds: ReadonlySet<string>,
  dx: number,
  dy: number
): DrawingStroke[] {
  if (selectedIds.size === 0 || (dx === 0 && dy === 0)) return strokes as DrawingStroke[];
  return strokes.map(stroke => {
    if (!selectedIds.has(stroke.id)) return stroke;
    return {
      ...stroke,
      points: stroke.points.map(pt => ({
        x: roundCoord(pt.x + dx),
        y: roundCoord(pt.y + dy),
        pressure: pt.pressure,
      })),
    };
  });
}

export function duplicateDrawingElements(
  shapes: readonly DrawingShape[],
  strokes: readonly DrawingStroke[],
  selectedShapeIds: ReadonlySet<string>,
  selectedStrokeIds: ReadonlySet<string>,
  dx: number,
  dy: number,
  idFactory: () => string
): { newShapes: DrawingShape[]; newStrokes: DrawingStroke[] } {
  const now = Date.now();
  const newShapes: DrawingShape[] = [];
  for (const shape of shapes) {
    if (!selectedShapeIds.has(shape.id)) continue;
    newShapes.push({
      ...shape,
      id: idFactory(),
      startX: roundCoord(shape.startX + dx),
      startY: roundCoord(shape.startY + dy),
      endX: roundCoord(shape.endX + dx),
      endY: roundCoord(shape.endY + dy),
      createdAt: now,
    });
  }

  const newStrokes: DrawingStroke[] = [];
  for (const stroke of strokes) {
    if (!selectedStrokeIds.has(stroke.id)) continue;
    newStrokes.push({
      ...stroke,
      id: idFactory(),
      points: stroke.points.map(pt => ({
        x: roundCoord(pt.x + dx),
        y: roundCoord(pt.y + dy),
        pressure: pt.pressure,
      })),
      createdAt: now,
    });
  }

  return { newShapes, newStrokes };
}

export function positionPastedDrawingElements(
  shapes: readonly DrawingShape[],
  strokes: readonly DrawingStroke[],
  anchor: { x: number; y: number },
  idFactory: () => string,
  cards: readonly { x?: number; y?: number }[] = []
): { newShapes: DrawingShape[]; newStrokes: DrawingStroke[] } {
  let minX = Infinity;
  let minY = Infinity;

  for (const card of cards) {
    if (typeof card.x === 'number' && Number.isFinite(card.x)) minX = Math.min(minX, card.x);
    if (typeof card.y === 'number' && Number.isFinite(card.y)) minY = Math.min(minY, card.y);
  }
  for (const shape of shapes) {
    minX = Math.min(minX, shape.startX, shape.endX);
    minY = Math.min(minY, shape.startY, shape.endY);
  }
  for (const stroke of strokes) {
    for (const pt of stroke.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
    }
  }

  const dx = Number.isFinite(minX) ? Math.round(anchor.x - minX) : 0;
  const dy = Number.isFinite(minY) ? Math.round(anchor.y - minY) : 0;

  return duplicateDrawingElements(
    shapes,
    strokes,
    new Set(shapes.map(s => s.id)),
    new Set(strokes.map(s => s.id)),
    dx,
    dy,
    idFactory
  );
}

export function getStrokeMinimapFingerprint(strokes: readonly DrawingStroke[]): string {
  return strokes
    .map(st => {
      const len = st.points.length;
      if (len === 0) return `${st.id}:0`;
      const first = st.points[0];
      const last = st.points[len - 1];
      return `${st.id}:${len}:${Math.round(first.x)},${Math.round(first.y)}:${Math.round(last.x)},${Math.round(last.y)}`;
    })
    .join('|');
}
