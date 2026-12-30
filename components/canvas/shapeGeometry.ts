/**
 * shapeGeometry.ts
 * 画布形状几何与碰撞检测纯函数（无 React 依赖，供指针事件、绘制层与单元测试复用）
 */
import type { DrawingShape, DrawingStroke, SecretItem as Card } from '../../types.ts';

export interface BoxBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ShapeAnchor {
  type: string;
  x: number;
  y: number;
}

/** 点到线段的最短距离 */
export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/** 线段与轴对齐矩形相交检测（Liang-Barsky 裁剪算法） */
export function segmentIntersectsBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  box: BoxBounds
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  return (
    clip(-dx, x1 - box.minX) &&
    clip(dx, box.maxX - x1) &&
    clip(-dy, y1 - box.minY) &&
    clip(dy, box.maxY - y1)
  );
}

/** 获取单个形状的外接矩形（包含线宽半边距） */
export function getShapeBounds(shape: DrawingShape, includeStroke = true): BoxBounds {
  const pad = includeStroke ? (shape.strokeWidth || 0) / 2 : 0;
  return {
    minX: Math.min(shape.startX, shape.endX) - pad,
    minY: Math.min(shape.startY, shape.endY) - pad,
    maxX: Math.max(shape.startX, shape.endX) + pad,
    maxY: Math.max(shape.startY, shape.endY) + pad,
  };
}

/** 获取单个选中形状的缩放控制锚点 */
export function getShapeAnchors(shape: DrawingShape): ShapeAnchor[] {
  if (shape.type === 'line' || shape.type === 'dashed-line' || shape.type === 'arrow') {
    return [
      { type: 'start', x: shape.startX, y: shape.startY },
      { type: 'end', x: shape.endX, y: shape.endY },
    ];
  }

  const x1 = Math.min(shape.startX, shape.endX);
  const y1 = Math.min(shape.startY, shape.endY);
  const x2 = Math.max(shape.startX, shape.endX);
  const y2 = Math.max(shape.startY, shape.endY);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  return [
    { type: 'tl', x: x1, y: y1 },
    { type: 'tc', x: mx, y: y1 },
    { type: 'tr', x: x2, y: y1 },
    { type: 'cl', x: x1, y: my },
    { type: 'cr', x: x2, y: my },
    { type: 'bl', x: x1, y: y2 },
    { type: 'bc', x: mx, y: y2 },
    { type: 'br', x: x2, y: y2 },
  ];
}

/** 点选/橡皮擦命中检测：支持描边命中及半透明填充形状的内部点击命中 */
export function isPointNearShape(
  px: number,
  py: number,
  shape: DrawingShape,
  threshold: number,
  options?: { allowFilledInterior?: boolean }
): boolean {
  const allowInterior = options?.allowFilledInterior ?? true;
  const tol = threshold + (shape.strokeWidth || 0) / 2;
  const { type, startX, startY, endX, endY, filled } = shape;

  switch (type) {
    case 'rectangle': {
      const x = Math.min(startX, endX);
      const y = Math.min(startY, endY);
      const w = Math.abs(endX - startX);
      const h = Math.abs(endY - startY);
      if (allowInterior && filled && px >= x - tol && px <= x + w + tol && py >= y - tol && py <= y + h + tol) {
        return true;
      }
      const nearTop = py >= y - tol && py <= y + tol && px >= x - tol && px <= x + w + tol;
      const nearBottom = py >= y + h - tol && py <= y + h + tol && px >= x - tol && px <= x + w + tol;
      const nearLeft = px >= x - tol && px <= x + tol && py >= y - tol && py <= y + h + tol;
      const nearRight = px >= x + w - tol && px <= x + w + tol && py >= y - tol && py <= y + h + tol;
      return nearTop || nearBottom || nearLeft || nearRight;
    }
    case 'circle': {
      const cx = (startX + endX) / 2;
      const cy = (startY + endY) / 2;
      const rx = Math.abs(endX - startX) / 2;
      const ry = Math.abs(endY - startY) / 2;
      if (rx < 1 || ry < 1) {
        return distanceToSegment(px, py, startX, startY, endX, endY) <= tol;
      }
      const normalizedDist = Math.pow((px - cx) / rx, 2) + Math.pow((py - cy) / ry, 2);
      const minRadius = Math.min(rx, ry);
      const outerR = 1 + tol / minRadius;
      if (allowInterior && filled) {
        return normalizedDist <= outerR * outerR;
      }
      const innerR = Math.max(0, 1 - tol / minRadius);
      return normalizedDist >= innerR * innerR && normalizedDist <= outerR * outerR;
    }
    case 'line':
    case 'dashed-line':
    case 'arrow': {
      return distanceToSegment(px, py, startX, startY, endX, endY) <= tol;
    }
    default:
      return false;
  }
}

/** 框选矩形与形状的碰撞检测 */
export function doesShapeIntersectBox(shape: DrawingShape, box: BoxBounds): boolean {
  const halfStroke = (shape.strokeWidth || 0) / 2;
  const expandedBox: BoxBounds = {
    minX: box.minX - halfStroke,
    minY: box.minY - halfStroke,
    maxX: box.maxX + halfStroke,
    maxY: box.maxY + halfStroke,
  };

  const rawMinX = Math.min(shape.startX, shape.endX);
  const rawMinY = Math.min(shape.startY, shape.endY);
  const rawMaxX = Math.max(shape.startX, shape.endX);
  const rawMaxY = Math.max(shape.startY, shape.endY);

  // 快速 AABB 排除
  if (
    rawMaxX < expandedBox.minX ||
    rawMinX > expandedBox.maxX ||
    rawMaxY < expandedBox.minY ||
    rawMinY > expandedBox.maxY
  ) {
    return false;
  }

  if (shape.type === 'line' || shape.type === 'dashed-line' || shape.type === 'arrow') {
    return segmentIntersectsBox(shape.startX, shape.startY, shape.endX, shape.endY, expandedBox);
  }

  if (shape.type === 'rectangle') {
    // 若矩形未开启填充，且框选框完全落在大矩形空白内部（未触碰任何一条边），不误选外框（方便在分区框内部框选卡片）
    if (
      !shape.filled &&
      box.minX > rawMinX + halfStroke &&
      box.maxX < rawMaxX - halfStroke &&
      box.minY > rawMinY + halfStroke &&
      box.maxY < rawMaxY - halfStroke
    ) {
      return false;
    }
    return true;
  }

  if (shape.type === 'circle') {
    if (!shape.filled) {
      const cx = (rawMinX + rawMaxX) / 2;
      const cy = (rawMinY + rawMaxY) / 2;
      const rx = Math.max(1, (rawMaxX - rawMinX) / 2 - halfStroke);
      const ry = Math.max(1, (rawMaxY - rawMinY) / 2 - halfStroke);
      const corners = [
        [box.minX, box.minY],
        [box.maxX, box.minY],
        [box.minX, box.maxY],
        [box.maxX, box.maxY],
      ];
      const allInsideHollow = corners.every(
        ([x, y]) => Math.pow((x - cx) / rx, 2) + Math.pow((y - cy) / ry, 2) < 1
      );
      if (allInsideHollow) return false;
    }
    return true;
  }

  return true;
}

/** 计算框选命中的形状 ID 集合 */
export function getBoxSelectedShapeIds(shapes: DrawingShape[], box: BoxBounds): Set<string> {
  const selected = new Set<string>();
  for (const shape of shapes) {
    if (doesShapeIntersectBox(shape, box)) {
      selected.add(shape.id);
    }
  }
  return selected;
}

/** 批量平移选中的形状 */
export function translateShapes(
  shapes: DrawingShape[],
  selectedIds: ReadonlySet<string>,
  dx: number,
  dy: number
): DrawingShape[] {
  if (selectedIds.size === 0 || (dx === 0 && dy === 0)) return shapes;
  return shapes.map(shape => {
    if (!selectedIds.has(shape.id)) return shape;
    return {
      ...shape,
      startX: shape.startX + dx,
      startY: shape.startY + dy,
      endX: shape.endX + dx,
      endY: shape.endY + dy,
    };
  });
}

/** 根据锚点偏移计算缩放后的形状（修正反向绘制时的锚点翻转问题） */
export function applyShapeResize(
  initialShape: DrawingShape,
  anchor: string,
  dx: number,
  dy: number
): DrawingShape {
  if (
    initialShape.type === 'line' ||
    initialShape.type === 'dashed-line' ||
    initialShape.type === 'arrow'
  ) {
    if (anchor === 'start') {
      return {
        ...initialShape,
        startX: initialShape.startX + dx,
        startY: initialShape.startY + dy,
      };
    }
    if (anchor === 'end') {
      return {
        ...initialShape,
        endX: initialShape.endX + dx,
        endY: initialShape.endY + dy,
      };
    }
    return initialShape;
  }

  let nx1 = Math.min(initialShape.startX, initialShape.endX);
  let ny1 = Math.min(initialShape.startY, initialShape.endY);
  let nx2 = Math.max(initialShape.startX, initialShape.endX);
  let ny2 = Math.max(initialShape.startY, initialShape.endY);

  if (anchor.includes('l')) nx1 += dx;
  if (anchor.includes('r')) nx2 += dx;
  if (anchor.includes('t')) ny1 += dy;
  if (anchor.includes('b')) ny2 += dy;

  return {
    ...initialShape,
    startX: nx1,
    startY: ny1,
    endX: nx2,
    endY: ny2,
  };
}

/** 汇总画布全部内容（卡片 + 形状 + 笔迹）的世界坐标外接矩形，用于 ZoomToFit */
export function getBoardContentBounds(
  items: Card[],
  shapes: DrawingShape[] = [],
  strokes: DrawingStroke[] = [],
  getCardFootprint: (item: Card) => { w: number; h: number }
): BoxBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const item of items) {
    const { w, h } = getCardFootprint(item);
    const x = item.x || 0;
    const y = item.y || 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  }

  for (const shape of shapes) {
    const b = getShapeBounds(shape, true);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;
    const r = (stroke.size || 0) / 2;
    for (const pt of stroke.points) {
      if (pt.x - r < minX) minX = pt.x - r;
      if (pt.y - r < minY) minY = pt.y - r;
      if (pt.x + r > maxX) maxX = pt.x + r;
      if (pt.y + r > maxY) maxY = pt.y + r;
    }
  }

  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}
