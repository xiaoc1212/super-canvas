import type { ItemType } from './types';

export const GRID_STEP = 20;
export const CARD_FRAME_MARGIN = 3;
export const CARD_FRAME_MARGIN_TOTAL = CARD_FRAME_MARGIN * 2;

const DEFAULT_CARD_SIZES: Record<ItemType, { w: number; h: number }> = {
  text: { w: 400, h: 400 },
  password: { w: 280, h: 140 },
  image: { w: 280, h: 200 },
  todo: { w: 260, h: 160 },
  mindmap: { w: 160, h: 60 },
  link: { w: 280, h: 180 },
};

export const MINDMAP_NODE_SIZE = DEFAULT_CARD_SIZES.mindmap;
export const MINDMAP_NODE_SPACING_X = 220;
export const MINDMAP_NODE_GAP_Y = GRID_STEP;
export const MINDMAP_NODE_COLLISION_X = MINDMAP_NODE_SIZE.w + GRID_STEP;

export function snapToGrid(value: number, step: number = GRID_STEP): number {
  return Math.round(value / step) * step;
}

export function getDefaultCardSize(type: string): { w: number; h: number } {
  const key = Object.prototype.hasOwnProperty.call(DEFAULT_CARD_SIZES, type) ? (type as ItemType) : 'text';
  const size = DEFAULT_CARD_SIZES[key];
  return { w: size.w, h: size.h };
}

export function getMindmapNodeSize(item?: { width?: number; height?: number }): { w: number; h: number } {
  return {
    w: Math.max(MINDMAP_NODE_SIZE.w, snapToGrid(item?.width ?? MINDMAP_NODE_SIZE.w)),
    h: Math.max(MINDMAP_NODE_SIZE.h, snapToGrid(item?.height ?? MINDMAP_NODE_SIZE.h)),
  };
}

export function getCanvasCardShellSize(size: { w: number; h: number }): { w: number; h: number } {
  return {
    w: Math.max(0, size.w - CARD_FRAME_MARGIN_TOTAL),
    h: Math.max(0, size.h - CARD_FRAME_MARGIN_TOTAL),
  };
}

// ===== 近距离磁吸对齐系统 =====
// 核心设计思想：
//   拖拽过程中检查被拖拽卡片的 4 条边与所有其他卡片的 4 条边，
//   如果任何一对边之间的距离小于阈值（SNAP_THRESHOLD），则吸附过去。
//   X/Y 轴独立计算，可以同时对齐两条边（比如顶部+左侧 → 角对齐）。
//
// 支持两类吸附：
//   1. 边对齐（Edge Alignment）：我的左边 = 你的左边，我的顶 = 你的顶 …
//   2. 贴靠（Adjacency）：我的右边 = 你的左边（卡片紧密贴合）

export const SNAP_THRESHOLD = 30; // 吸附引力场半径（px）
export const CARD_COLLISION_GAP = CARD_FRAME_MARGIN; // 保持当前默认卡片外框间距

export interface Rect {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SnapGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface SnapCandidate {
  delta: number;      // 需要移动的距离（带符号）
  absDelta: number;   // 绝对值
  guide: SnapGuide;
}

interface ResolveMoveOptions {
  threshold?: number;
  gap?: number;
  previous?: Rect;
}

interface CollisionResolution {
  rect: Rect;
  guides: SnapGuide[];
  blocked: boolean;
}

function rectRight(rect: Rect): number {
  return rect.x + rect.w;
}

function rectBottom(rect: Rect): number {
  return rect.y + rect.h;
}

function hasNearRangeOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number, threshold: number): boolean {
  return aEnd >= bStart - threshold && aStart <= bEnd + threshold;
}

function guideV(x: number, a: Rect, b: Rect): SnapGuide {
  return {
    x1: x,
    y1: Math.min(a.y, b.y),
    x2: x,
    y2: Math.max(rectBottom(a), rectBottom(b)),
  };
}

function guideH(y: number, a: Rect, b: Rect): SnapGuide {
  return {
    x1: Math.min(a.x, b.x),
    y1: y,
    x2: Math.max(rectRight(a), rectRight(b)),
    y2: y,
  };
}

export function rectsOverlapWithGap(a: Rect, b: Rect, gap: number = CARD_COLLISION_GAP): boolean {
  return (
    a.x < rectRight(b) + gap &&
    rectRight(a) + gap > b.x &&
    a.y < rectBottom(b) + gap &&
    rectBottom(a) + gap > b.y
  );
}

function wouldCollide(rect: Rect, others: Rect[], gap: number): boolean {
  return others.some(other => rectsOverlapWithGap(rect, other, gap));
}

export function getRectsBounds(rects: Rect[]): Rect {
  if (rects.length === 0) return { x: 0, y: 0, w: 0, h: 0 };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  rects.forEach(rect => {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rectRight(rect));
    maxY = Math.max(maxY, rectBottom(rect));
  });

  return {
    x: minX,
    y: minY,
    w: maxX - minX,
    h: maxY - minY,
  };
}

function addCandidate(candidates: SnapCandidate[], delta: number, guide: SnapGuide, threshold: number) {
  if (Math.abs(delta) > threshold) return;
  candidates.push({ delta, absDelta: Math.abs(delta), guide });
}

function getSnapCandidates(dragged: Rect, others: Rect[], threshold: number, gap: number) {
  const dLeft = dragged.x;
  const dRight = rectRight(dragged);
  const dTop = dragged.y;
  const dBottom = rectBottom(dragged);

  const xCandidates: SnapCandidate[] = [];
  const yCandidates: SnapCandidate[] = [];

  for (const other of others) {
    const oLeft = other.x;
    const oRight = rectRight(other);
    const oTop = other.y;
    const oBottom = rectBottom(other);

    const yNear = hasNearRangeOverlap(dTop, dBottom, oTop, oBottom, threshold * 3);
    const xNear = hasNearRangeOverlap(dLeft, dRight, oLeft, oRight, threshold * 3);

    if (yNear) {
      const llDelta = oLeft - dLeft;
      addCandidate(xCandidates, llDelta, guideV(oLeft, dragged, other), threshold);

      const rrDelta = oRight - dRight;
      addCandidate(xCandidates, rrDelta, guideV(oRight, dragged, other), threshold);

      const leftToRightDelta = oRight + gap - dLeft;
      addCandidate(
        xCandidates,
        leftToRightDelta,
        guideV(oRight + gap, { ...dragged, x: dragged.x + leftToRightDelta }, other),
        threshold
      );

      const rightToLeftDelta = oLeft - gap - dRight;
      addCandidate(
        xCandidates,
        rightToLeftDelta,
        guideV(oLeft - gap, { ...dragged, x: dragged.x + rightToLeftDelta }, other),
        threshold
      );
    }

    if (xNear) {
      const ttDelta = oTop - dTop;
      addCandidate(yCandidates, ttDelta, guideH(oTop, dragged, other), threshold);

      const bbDelta = oBottom - dBottom;
      addCandidate(yCandidates, bbDelta, guideH(oBottom, dragged, other), threshold);

      const topToBottomDelta = oBottom + gap - dTop;
      addCandidate(
        yCandidates,
        topToBottomDelta,
        guideH(oBottom + gap, { ...dragged, y: dragged.y + topToBottomDelta }, other),
        threshold
      );

      const bottomToTopDelta = oTop - gap - dBottom;
      addCandidate(
        yCandidates,
        bottomToTopDelta,
        guideH(oTop - gap, { ...dragged, y: dragged.y + bottomToTopDelta }, other),
        threshold
      );
    }
  }

  xCandidates.sort((a, b) => a.absDelta - b.absDelta);
  yCandidates.sort((a, b) => a.absDelta - b.absDelta);

  return {
    x: xCandidates,
    y: yCandidates,
  };
}

type CollisionSide = 'left' | 'right' | 'top' | 'bottom';

function getCollisionSide(rect: Rect, other: Rect, gap: number, previous?: Rect): CollisionSide {
  const candidates: { side: CollisionSide; distance: number }[] = [];

  if (previous) {
    if (rectRight(previous) + gap <= other.x) {
      candidates.push({ side: 'left', distance: Math.abs((other.x - gap) - rectRight(rect)) });
    }
    if (previous.x >= rectRight(other) + gap) {
      candidates.push({ side: 'right', distance: Math.abs((rectRight(other) + gap) - rect.x) });
    }
    if (rectBottom(previous) + gap <= other.y) {
      candidates.push({ side: 'top', distance: Math.abs((other.y - gap) - rectBottom(rect)) });
    }
    if (previous.y >= rectBottom(other) + gap) {
      candidates.push({ side: 'bottom', distance: Math.abs((rectBottom(other) + gap) - rect.y) });
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => a.distance - b.distance);
      return candidates[0].side;
    }
  }

  const fallback = [
    { side: 'left' as const, distance: Math.abs((other.x - gap) - rectRight(rect)) },
    { side: 'right' as const, distance: Math.abs((rectRight(other) + gap) - rect.x) },
    { side: 'top' as const, distance: Math.abs((other.y - gap) - rectBottom(rect)) },
    { side: 'bottom' as const, distance: Math.abs((rectBottom(other) + gap) - rect.y) },
  ];
  fallback.sort((a, b) => a.distance - b.distance);
  return fallback[0].side;
}

function resolveCollisions(dragged: Rect, others: Rect[], gap: number, previous?: Rect): CollisionResolution {
  let rect = { ...dragged };
  const guides: SnapGuide[] = [];
  let blocked = false;

  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false;

    for (const other of others) {
      if (!rectsOverlapWithGap(rect, other, gap)) continue;

      blocked = true;
      changed = true;
      const side = getCollisionSide(rect, other, gap, previous);

      if (side === 'left') {
        rect = { ...rect, x: other.x - rect.w - gap };
        guides.push(guideV(rectRight(rect), rect, other));
      } else if (side === 'right') {
        rect = { ...rect, x: rectRight(other) + gap };
        guides.push(guideV(rect.x, rect, other));
      } else if (side === 'top') {
        rect = { ...rect, y: other.y - rect.h - gap };
        guides.push(guideH(rectBottom(rect), rect, other));
      } else {
        rect = { ...rect, y: rectBottom(other) + gap };
        guides.push(guideH(rect.y, rect, other));
      }
    }

    if (!changed) break;
  }

  return { rect, guides, blocked };
}

function uniqueGuides(guides: SnapGuide[]): SnapGuide[] {
  const seen = new Set<string>();
  const result: SnapGuide[] = [];

  for (const guide of guides) {
    const key = `${Math.round(guide.x1)}:${Math.round(guide.y1)}:${Math.round(guide.x2)}:${Math.round(guide.y2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(guide);
  }

  return result.slice(0, 4);
}

function getBestSnapCombination(
  dragged: Rect,
  others: Rect[],
  xCandidates: SnapCandidate[],
  yCandidates: SnapCandidate[],
  gap: number
): { rect: Rect; guides: SnapGuide[] } {
  const xOptions = [undefined, ...xCandidates.slice(0, 8)] as Array<SnapCandidate | undefined>;
  const yOptions = [undefined, ...yCandidates.slice(0, 8)] as Array<SnapCandidate | undefined>;
  let best = {
    rect: { ...dragged },
    guides: [] as SnapGuide[],
    snapCount: 0,
    distance: Number.POSITIVE_INFINITY,
  };

  for (const xCandidate of xOptions) {
    for (const yCandidate of yOptions) {
      const rect = {
        ...dragged,
        x: dragged.x + (xCandidate?.delta ?? 0),
        y: dragged.y + (yCandidate?.delta ?? 0),
      };
      if (wouldCollide(rect, others, gap)) continue;

      const guides = [xCandidate?.guide, yCandidate?.guide].filter((guide): guide is SnapGuide => !!guide);
      const snapCount = guides.length;
      const distance = (xCandidate?.absDelta ?? 0) + (yCandidate?.absDelta ?? 0);

      if (
        snapCount > best.snapCount ||
        (snapCount === best.snapCount && distance < best.distance)
      ) {
        best = { rect, guides, snapCount, distance };
      }
    }
  }

  if (best.distance === Number.POSITIVE_INFINITY) {
    return { rect: { ...dragged }, guides: [] };
  }

  return {
    rect: best.rect,
    guides: uniqueGuides(best.guides),
  };
}

export function resolveCardMovement(
  dragged: Rect,
  others: Rect[],
  options: ResolveMoveOptions = {}
): { x: number; y: number; guides: SnapGuide[]; blocked: boolean } {
  const threshold = options.threshold ?? SNAP_THRESHOLD;
  const gap = options.gap ?? CARD_COLLISION_GAP;
  const snap = getSnapCandidates(dragged, others, threshold, gap);
  const snapped = getBestSnapCombination(dragged, others, snap.x, snap.y, gap);

  const resolved = resolveCollisions(snapped.rect, others, gap, options.previous);
  const safeRect = wouldCollide(resolved.rect, others, gap) && options.previous
    ? options.previous
    : resolved.rect;

  return {
    x: safeRect.x,
    y: safeRect.y,
    guides: safeRect === options.previous ? [] : uniqueGuides([...snapped.guides, ...resolved.guides]),
    blocked: resolved.blocked,
  };
}

/**
 * 近距离吸附 + 防重叠约束
 * @param dragged  被拖拽卡片的矩形 { x, y, w, h }
 * @param others   场上所有其他卡片的矩形列表
 * @param threshold 吸附阈值（默认 SNAP_THRESHOLD）
 * @returns  修正后的 { x, y }
 */
export function proximitySnap(
  dragged: Rect,
  others: Rect[],
  threshold: number = SNAP_THRESHOLD
): { x: number; y: number } {
  const resolved = resolveCardMovement(dragged, others, { threshold });
  return { x: resolved.x, y: resolved.y };
}
