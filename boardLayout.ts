import type { ItemType } from './types';

export const CANVAS_SIZE = 15000;
export const CANVAS_CENTER = CANVAS_SIZE / 2;
export const GRID_STEP = 20;
export const CANVAS_EDGE_PADDING = 200;
export const DEFAULT_CARD_VISUAL_GAP = 3;
export const CARD_FRAME_MARGIN_TOTAL = DEFAULT_CARD_VISUAL_GAP;
export const CARD_FRAME_MARGIN = CARD_FRAME_MARGIN_TOTAL / 2;
export const FOLDER_ICON_SIZE = { w: 104, h: 96 };
export const FOLDER_GRID_GAP_X = 20;
export const FOLDER_GRID_GAP_Y = 20;
export const FOLDER_GRID_STEP_X = FOLDER_ICON_SIZE.w + FOLDER_GRID_GAP_X;
export const FOLDER_GRID_STEP_Y = FOLDER_ICON_SIZE.h + FOLDER_GRID_GAP_Y;
export const FOLDER_GRID_COLUMNS = 6;
const ALIGNMENT_SEARCH_RANGE = 2400;

const DEFAULT_CARD_SIZES: Record<ItemType, { w: number; h: number }> = {
  caption: { w: 320, h: 52 },
  text: { w: 300, h: 180 },
  password: { w: 280, h: 140 },
  image: { w: 280, h: 200 },
  todo: { w: 260, h: 160 },
  mindmap: { w: 160, h: 60 },
  link: { w: 280, h: 180 },
  board: FOLDER_ICON_SIZE,
};

export const MINDMAP_NODE_SIZE = DEFAULT_CARD_SIZES.mindmap;
export const MINDMAP_MIN_WIDTH = 140;
export const MINDMAP_ROOT_MIN_WIDTH = 160;
export const MINDMAP_MAX_AUTO_WIDTH = 320;
export const MINDMAP_MAX_MANUAL_WIDTH = 560;
export const MINDMAP_MIN_HEIGHT = 52;
export const MINDMAP_ROOT_MIN_HEIGHT = 60;
export const MINDMAP_GAP_X = 64;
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

export function getCenteredCardPosition(type: string, center: { x: number; y: number }): { x: number; y: number } {
  const size = getDefaultCardSize(type);
  return {
    x: center.x - size.w / 2,
    y: center.y - size.h / 2,
  };
}

function measureMindmapLinePx(line: string, fontScale = 1): number {
  let px = 0;
  for (let i = 0; i < line.length; i++) {
    const code = line.charCodeAt(i);
    // CJK / 全角标点 / Emoji 代理对估算为宽字符，ASCII 为窄字符
    const isWide =
      code > 0x2e7f ||
      (code >= 0x1100 && code <= 0x11ff) ||
      (code >= 0xd800 && code <= 0xdfff);
    px += (isWide ? 14.5 : 8.2) * fontScale;
  }
  return px;
}

export function getMindmapNodeSize(item?: {
  value?: string;
  label?: string;
  width?: number;
  height?: number;
  parentId?: string;
  mindmapManualWidth?: boolean;
}): { w: number; h: number } {
  const isRoot = !item?.parentId;
  const minW = isRoot ? MINDMAP_ROOT_MIN_WIDTH : MINDMAP_MIN_WIDTH;
  const minH = isRoot ? MINDMAP_ROOT_MIN_HEIGHT : MINDMAP_MIN_HEIGHT;
  const fontScale = isRoot ? 1.08 : 1;
  const lineHeight = isRoot ? 25 : 23;
  const verticalPad = isRoot ? 32 : 28;
  // 中心主题左侧有图标，多留 28 像素
  const horizontalPad = isRoot ? 60 : 36;

  const rawText = (item?.value || item?.label || (isRoot ? '中心主题' : '新节点')).replace(/\r\n/g, '\n');
  const lines = rawText.split('\n');
  const maxLinePx = lines.reduce((acc, line) => Math.max(acc, measureMindmapLinePx(line, fontScale)), 0);

  let w: number;
  if (item?.mindmapManualWidth && typeof item.width === 'number' && Number.isFinite(item.width) && item.width > 0) {
    w = Math.round(Math.max(120, Math.min(MINDMAP_MAX_MANUAL_WIDTH, item.width)));
  } else if (
    !item?.value &&
    !item?.label &&
    typeof item?.width === 'number' &&
    item.width > 0 &&
    item.width !== MINDMAP_NODE_SIZE.w
  ) {
    w = Math.round(Math.max(minW, Math.min(MINDMAP_MAX_MANUAL_WIDTH, item.width)));
  } else {
    w = Math.round(Math.max(minW, Math.min(MINDMAP_MAX_AUTO_WIDTH, Math.ceil(maxLinePx + horizontalPad))));
  }

  const innerW = Math.max(80, w - (isRoot ? 54 : 28));
  let wrappedLines = 0;
  for (const line of lines) {
    const linePx = measureMindmapLinePx(line, fontScale);
    wrappedLines += Math.max(1, Math.ceil(linePx / innerW));
  }
  const h = Math.round(Math.max(minH, wrappedLines * lineHeight + verticalPad));

  return { w, h };
}

export function getCanvasCardShellSize(
  size: { w: number; h: number },
  visualGap: number = CARD_FRAME_MARGIN_TOTAL
): { w: number; h: number } {
  const gap = Math.max(0, visualGap);
  return {
    w: Math.max(0, size.w - gap),
    h: Math.max(0, size.h - gap),
  };
}

// ===== 近距离磁吸对齐系统 =====
// 核心设计思想：
//   拖拽过程中检查被拖拽卡片的 4 条边与所有其他卡片的 4 条边，
//   如果任何一对边之间的距离小于阈值（SNAP_SCREEN_PX / canvasScale），则吸附过去。
//   X/Y 轴独立计算，可以同时对齐两条边（比如顶部+左侧 → 角对齐）。
//
// 支持两类吸附：
//   1. 边对齐（Edge Alignment）：我的左边 = 你的左边，我的顶 = 你的顶 …
//   2. 贴靠（Adjacency）：我的右边 = 你的左边（卡片紧密贴合）

/** 吸附引力场半径（屏幕像素）
 *  实际世界坐标阈值 = SNAP_SCREEN_PX / canvasScale
 *  → 缩放无关的一致手感（Figma/tldraw 做法） */
export const SNAP_SCREEN_PX = 10;
// Placement uses the full grid footprint. The visible gap comes from each card
// surface being inset inside that footprint, not from adding extra layout space.
export const CARD_COLLISION_GAP = 0;

export interface Rect {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

type CanvasItem = { type: ItemType; x?: number; y?: number; width?: number; height?: number; sidebarTodoList?: boolean };

export function getCanvasItemRect(item: CanvasItem): Rect {
  const size = getDefaultCardSize(item.type);
  return { x: item.x ?? 7280, y: item.y ?? 7300, w: item.width ?? size.w, h: item.height ?? size.h };
}

export function getCanvasInsertionAnchor(items: CanvasItem[]): { x: number; y: number } {
  const anchor = items.find(item => item.sidebarTodoList) ?? items.find(item => item.x !== undefined && item.y !== undefined);
  if (!anchor) return { x: 7280, y: 7300 };
  const bounds = getCanvasItemRect(anchor);
  return {
    x: Math.ceil((bounds.x + bounds.w + GRID_STEP) / GRID_STEP) * GRID_STEP,
    y: snapToGrid(bounds.y),
  };
}

export function findOpenCanvasPosition(rect: Rect, occupied: Rect[]): { x: number; y: number } {
  const clearance = GRID_STEP;
  const fits = (x: number, y: number) => (
    x >= 0 && y >= 0 && x + rect.w <= CANVAS_SIZE && y + rect.h <= CANVAS_SIZE &&
    !occupied.some(other => (
      x < other.x + other.w + clearance && x + rect.w + clearance > other.x &&
      y < other.y + other.h + clearance && y + rect.h + clearance > other.y
    ))
  );
  if (fits(rect.x, rect.y)) return { x: rect.x, y: rect.y };

  const startX = Math.max(0, Math.min(snapToGrid(rect.x), CANVAS_SIZE - rect.w));
  const startY = Math.max(0, Math.min(snapToGrid(rect.y), CANVAS_SIZE - rect.h));
  const columnStep = Math.ceil((rect.w + clearance) / GRID_STEP) * GRID_STEP;
  const rowStep = Math.ceil((rect.h + clearance) / GRID_STEP) * GRID_STEP;
  const columns = Math.max(1, Math.floor(960 / columnStep));
  for (let rowOffset = 0; rowOffset < CANVAS_SIZE; rowOffset += rowStep) {
    const rows = rowOffset ? [startY + rowOffset, startY - rowOffset] : [startY];
    for (const y of rows) {
      for (let column = 0; column < columns; column++) {
        const x = startX + column * columnStep;
        if (fits(x, y)) return { x, y };
        if (column && x + rect.w > CANVAS_SIZE && fits(startX - column * columnStep, y)) {
          return { x: startX - column * columnStep, y };
        }
      }
    }
  }
  const right = occupied.reduce((edge, other) => Math.max(edge, other.x + other.w + clearance), 0);
  const openX = Math.ceil(right / GRID_STEP) * GRID_STEP;
  return fits(openX, startY) ? { x: openX, y: startY } : { x: startX, y: startY };
}

/** 在可见区域内找离中心最近的空位；放不下时返回 null */
export function findVisibleCanvasPosition(
  size: { w: number; h: number },
  occupied: Rect[],
  visible: Rect
): { x: number; y: number } | null {
  const clearance = GRID_STEP;
  const minX = Math.ceil(Math.max(0, visible.x) / GRID_STEP) * GRID_STEP;
  const minY = Math.ceil(Math.max(0, visible.y) / GRID_STEP) * GRID_STEP;
  const maxX = Math.min(CANVAS_SIZE, visible.x + visible.w) - size.w;
  const maxY = Math.min(CANVAS_SIZE, visible.y + visible.h) - size.h;
  const centerX = visible.x + (visible.w - size.w) / 2;
  const centerY = visible.y + (visible.h - size.h) / 2;
  let best: { x: number; y: number; distance: number } | null = null;
  for (let y = minY; y <= maxY; y += GRID_STEP) {
    for (let x = minX; x <= maxX; x += GRID_STEP) {
      const distance = Math.hypot(x - centerX, y - centerY);
      if (best && distance >= best.distance) continue;
      const blocked = occupied.some(other => (
        x < other.x + other.w + clearance && x + size.w + clearance > other.x &&
        y < other.y + other.h + clearance && y + size.h + clearance > other.y
      ));
      if (!blocked) best = { x, y, distance };
    }
  }
  return best && { x: best.x, y: best.y };
}

function findOpenFolderSlot(rect: Rect, occupied: Rect[], origin: { x: number; y: number }): { x: number; y: number } {
  const clearance = Math.min(12, Math.floor(Math.min(FOLDER_GRID_GAP_X, FOLDER_GRID_GAP_Y) / 2));
  const fits = (x: number, y: number) => (
    x >= 0 && y >= 0 && x + rect.w <= CANVAS_SIZE && y + rect.h <= CANVAS_SIZE &&
    !occupied.some(other => (
      x < other.x + other.w + clearance && x + rect.w + clearance > other.x &&
      y < other.y + other.h + clearance && y + rect.h + clearance > other.y
    ))
  );

  const originX = Math.max(0, Math.min(Math.round(origin.x), CANVAS_SIZE - rect.w));
  const originY = Math.max(0, Math.min(Math.round(origin.y), CANVAS_SIZE - rect.h));

  for (let row = 0; row < 80; row++) {
    const y = originY + row * FOLDER_GRID_STEP_Y;
    if (y + rect.h > CANVAS_SIZE) break;
    for (let col = 0; col < FOLDER_GRID_COLUMNS; col++) {
      const x = originX + col * FOLDER_GRID_STEP_X;
      if (fits(x, y)) return { x, y };
    }
  }
  return findOpenCanvasPosition({ ...rect, x: originX, y: originY }, occupied);
}

export interface CanvasPlacementOptions {
  preservePosition?: boolean;
}

export function placeNewCanvasItems<T extends CanvasItem>(
  items: T[],
  existing: CanvasItem[],
  options?: CanvasPlacementOptions
): T[] {
  const occupied = existing.map(getCanvasItemRect);
  const anchor = getCanvasInsertionAnchor(existing);
  const existingFolders = existing.filter(item => item.type === 'board' && item.x !== undefined && item.y !== undefined);
  let folderOrigin: { x: number; y: number } | null = existingFolders.length > 0
    ? {
        x: Math.round(Math.min(...existingFolders.map(item => item.x!))),
        y: Math.round(Math.min(...existingFolders.map(item => item.y!))),
      }
    : null;

  return items.map(item => {
    const rect = getCanvasItemRect({ ...item, x: item.x ?? anchor.x, y: item.y ?? anchor.y });
    if (options?.preservePosition && item.x !== undefined && item.y !== undefined) {
      occupied.push(rect);
      if (item.type === 'board' && !folderOrigin) {
        folderOrigin = { x: Math.round(item.x), y: Math.round(item.y) };
      }
      return item;
    }
    if (item.type === 'board') {
      const origin = folderOrigin ?? { x: item.x ?? anchor.x, y: item.y ?? anchor.y };
      const position = findOpenFolderSlot(rect, occupied, origin);
      if (!folderOrigin) folderOrigin = position;
      occupied.push({ ...rect, ...position });
      return { ...item, ...position };
    }
    const position = findOpenCanvasPosition(rect, occupied);
    occupied.push({ ...rect, ...position });
    return { ...item, ...position };
  });
}

export type GridSortMode = 'position' | 'name' | 'count';

export interface GridArrangeItem {
  id: string;
  type: ItemType;
  label?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface ArrangeGridOptions {
  sortBy?: GridSortMode;
  countsById?: Map<string, number> | Record<string, number>;
  columns?: number;
  gapX?: number;
  gapY?: number;
  origin?: { x: number; y: number };
  getSize?: (item: GridArrangeItem) => { w: number; h: number };
}

function readItemCount(counts: ArrangeGridOptions['countsById'], id: string): number {
  if (!counts) return 0;
  return counts instanceof Map ? (counts.get(id) ?? 0) : (counts[id] ?? 0);
}

function sortByVisualReadingOrder(items: Array<{ item: GridArrangeItem; x: number; y: number; w: number; h: number }>) {
  if (items.length <= 1) return items;
  const minH = Math.min(...items.map(entry => entry.h));
  const rowTolerance = Math.max(48, minH * 0.65);
  const byY = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Array<{ anchorY: number; entries: typeof byY }> = [];

  for (const entry of byY) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(entry.y - lastRow.anchorY) <= rowTolerance) {
      lastRow.entries.push(entry);
    } else {
      rows.push({ anchorY: entry.y, entries: [entry] });
    }
  }

  return rows.flatMap(row => row.entries.sort((a, b) => a.x - b.x));
}

/**
 * Fences 风格一键网格整理与排序：
 * - 纯文件夹图标集：使用统一紧凑槽位步长（124×116），呈现整齐桌面阵列
 * - 混合卡片集：按行高与列宽自动对齐排布，零重叠
 */
export function arrangeItemsAsGrid(
  items: GridArrangeItem[],
  options: ArrangeGridOptions = {}
): Array<{ id: string; x: number; y: number }> {
  if (items.length === 0) return [];

  const measured = items.map(item => {
    const size = options.getSize
      ? options.getSize(item)
      : {
          w: item.width || getDefaultCardSize(item.type).w,
          h: item.height || getDefaultCardSize(item.type).h,
        };
    return {
      item,
      x: item.x ?? CANVAS_CENTER,
      y: item.y ?? CANVAS_CENTER,
      w: size.w,
      h: size.h,
    };
  });

  const sortBy = options.sortBy ?? 'position';
  const compareName = (a: GridArrangeItem, b: GridArrangeItem) =>
    (a.label || '').localeCompare(b.label || '', 'zh-CN', { numeric: true, sensitivity: 'base' });

  const ordered = sortBy === 'name'
    ? [...measured].sort((a, b) => compareName(a.item, b.item))
    : sortBy === 'count'
      ? [...measured].sort((a, b) => {
          const diff = readItemCount(options.countsById, b.item.id) - readItemCount(options.countsById, a.item.id);
          return diff !== 0 ? diff : compareName(a.item, b.item);
        })
      : sortByVisualReadingOrder(measured);

  const originX = Math.max(
    0,
    Math.round(options.origin?.x ?? Math.min(...measured.map(entry => entry.x)))
  );
  const originY = Math.max(
    0,
    Math.round(options.origin?.y ?? Math.min(...measured.map(entry => entry.y)))
  );

  const allFolders = ordered.every(entry => entry.item.type === 'board');
  const gapX = options.gapX ?? FOLDER_GRID_GAP_X;
  const gapY = options.gapY ?? FOLDER_GRID_GAP_Y;

  if (allFolders) {
    const cols = Math.max(1, options.columns ?? Math.min(FOLDER_GRID_COLUMNS, ordered.length));
    const stepX = FOLDER_ICON_SIZE.w + gapX;
    const stepY = FOLDER_ICON_SIZE.h + gapY;
    return ordered.map((entry, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return {
        id: entry.item.id,
        x: Math.min(CANVAS_SIZE - entry.w, originX + col * stepX),
        y: Math.min(CANVAS_SIZE - entry.h, originY + row * stepY),
      };
    });
  }

  const cols = Math.max(1, options.columns ?? Math.min(4, Math.max(2, Math.ceil(Math.sqrt(ordered.length)))));
  const colWidths = new Array<number>(cols).fill(0);
  ordered.forEach((entry, idx) => {
    const col = idx % cols;
    colWidths[col] = Math.max(colWidths[col], entry.w);
  });

  const colOffsets = new Array<number>(cols).fill(originX);
  for (let col = 1; col < cols; col++) {
    colOffsets[col] = colOffsets[col - 1] + colWidths[col - 1] + gapX;
  }

  const results: Array<{ id: string; x: number; y: number }> = [];
  let cursorY = originY;
  for (let rowStart = 0; rowStart < ordered.length; rowStart += cols) {
    const rowSlice = ordered.slice(rowStart, rowStart + cols);
    let rowMaxH = 0;
    rowSlice.forEach((entry, col) => {
      results.push({
        id: entry.item.id,
        x: Math.min(CANVAS_SIZE - entry.w, Math.round(colOffsets[col])),
        y: Math.min(CANVAS_SIZE - entry.h, Math.round(cursorY)),
      });
      rowMaxH = Math.max(rowMaxH, entry.h);
    });
    cursorY += rowMaxH + gapY;
  }

  return results;
}

export interface SnapGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DragDeltaBounds {
  minDx: number;
  maxDx: number;
  minDy: number;
  maxDy: number;
}

interface SnapCandidate {
  delta: number;      // 需要移动的距离（带符号）
  absDelta: number;   // 绝对值
  guide: SnapGuide;
}

interface ResolveMoveOptions {
  threshold?: number;
  gap?: number;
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

export function clientDeltaToCanvasDelta(delta: number, scale: number): number {
  return delta / (Number.isFinite(scale) && scale > 0 ? scale : 1);
}

export function getDragDeltaBounds(
  originBounds: Rect,
  canvasSize: number = CANVAS_SIZE,
  edgePadding: number = CANVAS_EDGE_PADDING
): DragDeltaBounds {
  return {
    minDx: -originBounds.x,
    maxDx: canvasSize - edgePadding - (originBounds.x + originBounds.w),
    minDy: -originBounds.y,
    maxDy: canvasSize - edgePadding - (originBounds.y + originBounds.h),
  };
}

function hasNearRangeOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number, threshold: number): boolean {
  return aEnd >= bStart - threshold && aStart <= bEnd + threshold;
}

/** 参考线向内收缩，不超出卡片圆角（--radius = 8px） */
const GUIDE_INSET = 8;

function guideV(x: number, a: Rect, b: Rect): SnapGuide | null {
  const overlapTop = Math.max(a.y, b.y);
  const overlapBottom = Math.min(rectBottom(a), rectBottom(b));
  if (overlapTop >= overlapBottom) return null; // 无重叠不显示
  return { x1: x, y1: overlapTop + GUIDE_INSET, x2: x, y2: overlapBottom - GUIDE_INSET };
}

function guideH(y: number, a: Rect, b: Rect): SnapGuide | null {
  const overlapLeft = Math.max(a.x, b.x);
  const overlapRight = Math.min(rectRight(a), rectRight(b));
  if (overlapLeft >= overlapRight) return null; // 无重叠不显示
  return { x1: overlapLeft + GUIDE_INSET, y1: y, x2: overlapRight - GUIDE_INSET, y2: y };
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

function guideSpanV(x: number, a: Rect, b: Rect): SnapGuide {
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(rectBottom(a), rectBottom(b));
  return { x1: x, y1: top, x2: x, y2: bottom };
}

function guideSpanH(y: number, a: Rect, b: Rect): SnapGuide {
  const left = Math.min(a.x, b.x);
  const right = Math.max(rectRight(a), rectRight(b));
  return { x1: left, y1: y, x2: right, y2: y };
}

function isFolderRect(rect: Rect): boolean {
  return Math.abs(rect.w - FOLDER_ICON_SIZE.w) <= 2 && Math.abs(rect.h - FOLDER_ICON_SIZE.h) <= 2;
}

function addCandidate(candidates: SnapCandidate[], delta: number, guide: SnapGuide | null, threshold: number) {
  if (!guide || Math.abs(delta) > threshold) return;
  candidates.push({ delta, absDelta: Math.abs(delta), guide });
}

function getSnapCandidates(dragged: Rect, others: Rect[], threshold: number, gap: number) {
  const dLeft = dragged.x;
  const dRight = rectRight(dragged);
  const dCenterX = dLeft + dragged.w / 2;
  const dTop = dragged.y;
  const dBottom = rectBottom(dragged);
  const dCenterY = dTop + dragged.h / 2;
  const draggedIsFolder = isFolderRect(dragged);

  const xCandidates: SnapCandidate[] = [];
  const yCandidates: SnapCandidate[] = [];

  for (const other of others) {
    const oLeft = other.x;
    const oRight = rectRight(other);
    const oCenterX = oLeft + other.w / 2;
    const oTop = other.y;
    const oBottom = rectBottom(other);
    const oCenterY = oTop + other.h / 2;
    const bothFolders = draggedIsFolder && isFolderRect(other);

    const yWithinAlignRange = hasNearRangeOverlap(dTop, dBottom, oTop, oBottom, ALIGNMENT_SEARCH_RANGE);
    const xWithinAlignRange = hasNearRangeOverlap(dLeft, dRight, oLeft, oRight, ALIGNMENT_SEARCH_RANGE);
    const yAdjacent = hasNearRangeOverlap(dTop, dBottom, oTop, oBottom, threshold * 3);
    const xAdjacent = hasNearRangeOverlap(dLeft, dRight, oLeft, oRight, threshold * 3);

    if (yWithinAlignRange) {
      // 边缘与中心线对齐（跨距离磁吸，类似 Figma / Fences）
      const llDelta = oLeft - dLeft;
      addCandidate(xCandidates, llDelta, guideSpanV(oLeft, { ...dragged, x: dLeft + llDelta }, other), threshold);

      const rrDelta = oRight - dRight;
      addCandidate(xCandidates, rrDelta, guideSpanV(oRight, { ...dragged, x: dLeft + rrDelta }, other), threshold);

      const ccDelta = oCenterX - dCenterX;
      addCandidate(xCandidates, ccDelta, guideSpanV(oCenterX, { ...dragged, x: dLeft + ccDelta }, other), threshold);
    }

    if (yAdjacent) {
      // 紧邻贴靠对齐
      const leftToRightDelta = oRight + gap - dLeft;
      addCandidate(
        xCandidates,
        leftToRightDelta,
        guideV(oRight + gap, { ...dragged, x: dLeft + leftToRightDelta }, other),
        threshold
      );

      const rightToLeftDelta = oLeft - gap - dRight;
      addCandidate(
        xCandidates,
        rightToLeftDelta,
        guideV(oLeft - gap, { ...dragged, x: dLeft + rightToLeftDelta }, other),
        threshold
      );

      // Fences 风格文件夹标准槽位间距磁吸
      if (bothFolders && FOLDER_GRID_GAP_X > gap) {
        const folderRightDelta = oRight + FOLDER_GRID_GAP_X - dLeft;
        addCandidate(
          xCandidates,
          folderRightDelta,
          guideSpanV(oRight + FOLDER_GRID_GAP_X, { ...dragged, x: dLeft + folderRightDelta }, other),
          threshold
        );
        const folderLeftDelta = oLeft - FOLDER_GRID_GAP_X - dRight;
        addCandidate(
          xCandidates,
          folderLeftDelta,
          guideSpanV(oLeft - FOLDER_GRID_GAP_X, { ...dragged, x: dLeft + folderLeftDelta }, other),
          threshold
        );
      }
    }

    if (xWithinAlignRange) {
      const ttDelta = oTop - dTop;
      addCandidate(yCandidates, ttDelta, guideSpanH(oTop, { ...dragged, y: dTop + ttDelta }, other), threshold);

      const bbDelta = oBottom - dBottom;
      addCandidate(yCandidates, bbDelta, guideSpanH(oBottom, { ...dragged, y: dTop + bbDelta }, other), threshold);

      const ccDelta = oCenterY - dCenterY;
      addCandidate(yCandidates, ccDelta, guideSpanH(oCenterY, { ...dragged, y: dTop + ccDelta }, other), threshold);
    }

    if (xAdjacent) {
      const topToBottomDelta = oBottom + gap - dTop;
      addCandidate(
        yCandidates,
        topToBottomDelta,
        guideH(oBottom + gap, { ...dragged, y: dTop + topToBottomDelta }, other),
        threshold
      );

      const bottomToTopDelta = oTop - gap - dBottom;
      addCandidate(
        yCandidates,
        bottomToTopDelta,
        guideH(oTop - gap, { ...dragged, y: dTop + bottomToTopDelta }, other),
        threshold
      );

      if (bothFolders && FOLDER_GRID_GAP_Y > gap) {
        const folderBottomDelta = oBottom + FOLDER_GRID_GAP_Y - dTop;
        addCandidate(
          yCandidates,
          folderBottomDelta,
          guideSpanH(oBottom + FOLDER_GRID_GAP_Y, { ...dragged, y: dTop + folderBottomDelta }, other),
          threshold
        );
        const folderTopDelta = oTop - FOLDER_GRID_GAP_Y - dBottom;
        addCandidate(
          yCandidates,
          folderTopDelta,
          guideSpanH(oTop - FOLDER_GRID_GAP_Y, { ...dragged, y: dTop + folderTopDelta }, other),
          threshold
        );
      }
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

/**
 * 碰撞推挤方向判定：基于「鼠标意图」（dragged rect 中心 vs obstacle 中心）。
 * 使用最小穿透向量（MTV）选择推挤轴，让卡片能自然滑过障碍物。
 */
function getCollisionSide(rect: Rect, other: Rect, _gap: number): CollisionSide {
  // 拖拽矩形中心 vs 障碍物中心的偏移
  const dxCenter = (rect.x + rect.w / 2) - (other.x + other.w / 2);
  const dyCenter = (rect.y + rect.h / 2) - (other.y + other.h / 2);

  // 最小穿透深度（用于选择推挤轴）
  const overlapX = (rect.w + other.w) / 2 - Math.abs(dxCenter);
  const overlapY = (rect.h + other.h) / 2 - Math.abs(dyCenter);

  // 选穿透最浅的轴推挤（MTV - Minimum Translation Vector）
  if (overlapX < overlapY) {
    return dxCenter >= 0 ? 'right' : 'left';
  } else {
    return dyCenter >= 0 ? 'bottom' : 'top';
  }
}

function resolveCollisions(dragged: Rect, others: Rect[], gap: number): CollisionResolution {
  let rect = { ...dragged };
  const guides: SnapGuide[] = [];
  let blocked = false;

  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false;

    for (const other of others) {
      if (!rectsOverlapWithGap(rect, other, gap)) continue;

      blocked = true;
      changed = true;
      const side = getCollisionSide(rect, other, gap);

      let g: SnapGuide | null = null;
      if (side === 'left') {
        rect = { ...rect, x: other.x - rect.w - gap };
        g = guideV(rectRight(rect), rect, other);
      } else if (side === 'right') {
        rect = { ...rect, x: rectRight(other) + gap };
        g = guideV(rect.x, rect, other);
      } else if (side === 'top') {
        rect = { ...rect, y: other.y - rect.h - gap };
        g = guideH(rectBottom(rect), rect, other);
      } else {
        rect = { ...rect, y: rectBottom(other) + gap };
        g = guideH(rect.y, rect, other);
      }
      if (g) guides.push(g);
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

  return result.slice(0, 2);
}

function getBestSnapCombination(
  dragged: Rect,
  others: Rect[],
  xCandidates: SnapCandidate[],
  yCandidates: SnapCandidate[],
  gap: number
): { rect: Rect; guides: SnapGuide[] } {
  // 性能优化：只取最近的 3 个候选（已按距离排序），从 81*N 降到 16*N
  const xOptions = [undefined, ...xCandidates.slice(0, 3)] as Array<SnapCandidate | undefined>;
  const yOptions = [undefined, ...yCandidates.slice(0, 3)] as Array<SnapCandidate | undefined>;
  let best = {
    rect: { ...dragged },
    guides: [] as SnapGuide[],
    snapCount: 0,
    distance: Number.POSITIVE_INFINITY,
  };

  outer:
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
        // 提前退出：双轴对齐已是最优，无需继续搜索
        if (snapCount === 2) break outer;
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
  const threshold = options.threshold ?? SNAP_SCREEN_PX;
  const gap = options.gap ?? CARD_COLLISION_GAP;
  const snap = getSnapCandidates(dragged, others, threshold, gap);
  const snapped = getBestSnapCombination(dragged, others, snap.x, snap.y, gap);

  // 碰撞推挤不再使用 previous 回退锁定，方向由 dragged center vs obstacle center 决定
  const resolved = resolveCollisions(snapped.rect, others, gap);

  return {
    x: resolved.rect.x,
    y: resolved.rect.y,
    guides: uniqueGuides([...snapped.guides, ...resolved.guides]),
    blocked: resolved.blocked,
  };
}

/**
 * 多卡拖拽碰撞解析（俄罗斯方块式）：
 * 对每张被拖拽的卡片独立做碰撞检测，取最严格的位移约束。
 * 这样组内的空隙可以"嵌入"到障碍物之间。
 *
 * @param trackedRects  所有被拖拽的卡片的原始矩形
 * @param dx            期望水平位移
 * @param dy            期望垂直位移
 * @param others        场上所有非选中卡片的矩形
 * @param options       吸附/碰撞选项
 */
export function resolveGroupMovement(
  trackedRects: Rect[],
  dx: number,
  dy: number,
  others: Rect[],
  options: ResolveMoveOptions = {}
): { dx: number; dy: number; guides: SnapGuide[]; blocked: boolean } {
  const gap = options.gap ?? CARD_COLLISION_GAP;

  // 对每张卡片独立解析碰撞，收集各自需要的位移修正
  let bestDx = dx;
  let bestDy = dy;
  let anyBlocked = false;
  const allGuides: SnapGuide[] = [];

  for (const rect of trackedRects) {
    const desired: Rect = { ...rect, x: rect.x + dx, y: rect.y + dy };
    const resolved = resolveCollisions(desired, others, gap);

    // 该卡片实际能移动的 delta
    const cardDx = resolved.rect.x - rect.x;
    const cardDy = resolved.rect.y - rect.y;

    // 取最保守的位移（距离原始期望最近但不重叠的位移）
    if (Math.abs(cardDx) < Math.abs(bestDx)) bestDx = cardDx;
    if (Math.abs(cardDy) < Math.abs(bestDy)) bestDy = cardDy;

    if (resolved.blocked) anyBlocked = true;
    allGuides.push(...resolved.guides);
  }

  return {
    dx: bestDx,
    dy: bestDy,
    guides: uniqueGuides(allGuides),
    blocked: anyBlocked,
  };
}


export function resolveCardSnap(
  dragged: Rect,
  others: Rect[],
  options: ResolveMoveOptions = {}
): { x: number; y: number; guides: SnapGuide[] } {
  const threshold = options.threshold ?? SNAP_SCREEN_PX;
  const gap = options.gap ?? CARD_COLLISION_GAP;
  const snap = getSnapCandidates(dragged, others, threshold, gap);
  const snapped = getBestSnapCombination(dragged, others, snap.x, snap.y, gap);

  return {
    x: snapped.rect.x,
    y: snapped.rect.y,
    guides: snapped.guides,
  };
}

/**
 * 近距离吸附 + 防重叠约束
 * @param dragged  被拖拽卡片的矩形 { x, y, w, h }
 * @param others   场上所有其他卡片的矩形列表
 * @param threshold 吸附阈值（默认 SNAP_SCREEN_PX）
 * @returns  修正后的 { x, y }
 */
export function proximitySnap(
  dragged: Rect,
  others: Rect[],
  threshold: number = SNAP_SCREEN_PX
): { x: number; y: number } {
  const resolved = resolveCardMovement(dragged, others, { threshold });
  return { x: resolved.x, y: resolved.y };
}
