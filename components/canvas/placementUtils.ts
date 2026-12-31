import {
  CANVAS_SIZE,
  getCenteredCardPosition,
  getDefaultCardSize,
  snapToGrid,
} from '../../boardLayout.ts';
import type { ItemType } from '../../types.ts';

export const DRAG_THRESHOLD_PX = 6;
export const TEXT_WIDTH_DRAG_THRESHOLD_PX = 5;
export const MIN_CAPTION_WIDTH = 64;

export type PlacementPhase = 'pending' | 'dragging' | 'stamp';

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface ViewportRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PlacementState {
  type: ItemType;
  phase: PlacementPhase;
  origin: ScreenPoint | null;
  pointer: ScreenPoint | null;
  inCanvas: boolean;
  wasSameStamp?: boolean;
}

export interface CreationToolMeta {
  type: ItemType;
  name: string;
  label: string;
  shortcut?: string;
}

export const CREATION_TOOLS: CreationToolMeta[] = [
  { type: 'caption',  name: '文字',   label: '文字 (T) · 点击放置 / 拖出', shortcut: 'T' },
  { type: 'text',     name: '笔记',   label: '笔记 · 点击放置 / 拖出' },
  { type: 'todo',     name: '清单',   label: '待办清单 · 点击放置 / 拖出' },
  { type: 'board',    name: '文件夹', label: '子文件夹 · 点击放置 / 拖出' },
  { type: 'image',    name: '图片',   label: '图片 · 点击放置 / 拖出' },
  { type: 'link',     name: '链接',   label: '链接书签 · 点击放置 / 拖出' },
  { type: 'mindmap',  name: '导图',   label: '思维导图 · 点击放置 / 拖出' },
  { type: 'password', name: '账号',   label: '密钥卡片 · 点击放置 / 拖出' },
];

export function getCreationToolName(type: ItemType): string {
  return CREATION_TOOLS.find(tool => tool.type === type)?.name ?? '卡片';
}

export function beginButtonPress(
  current: PlacementState | null,
  type: ItemType,
  origin: ScreenPoint
): PlacementState {
  return {
    type,
    phase: 'pending',
    origin,
    pointer: origin,
    inCanvas: false,
    wasSameStamp: current?.phase === 'stamp' && current.type === type,
  };
}

export function advancePlacementMove(
  state: PlacementState | null,
  pointer: ScreenPoint,
  inCanvas: boolean
): PlacementState | null {
  if (!state) return null;

  if (state.phase === 'pending') {
    const origin = state.origin ?? pointer;
    const dist = Math.hypot(pointer.x - origin.x, pointer.y - origin.y);
    if (dist > DRAG_THRESHOLD_PX) {
      return {
        type: state.type,
        phase: 'dragging',
        origin,
        pointer,
        inCanvas,
      };
    }
    return {
      ...state,
      pointer,
      inCanvas,
    };
  }

  return {
    ...state,
    pointer,
    inCanvas,
  };
}

export type ButtonReleaseAction = 'none' | 'enter-stamp' | 'toggle-off' | 'drop' | 'cancel-drag';

export function resolveButtonRelease(
  state: PlacementState | null,
  pointer: ScreenPoint,
  isValidCanvasDrop: boolean
): { nextState: PlacementState | null; action: ButtonReleaseAction } {
  if (!state) return { nextState: null, action: 'none' };

  if (state.phase === 'pending') {
    const origin = state.origin ?? pointer;
    const dist = Math.hypot(pointer.x - origin.x, pointer.y - origin.y);
    if (dist > DRAG_THRESHOLD_PX) {
      return {
        nextState: null,
        action: isValidCanvasDrop ? 'drop' : 'cancel-drag',
      };
    }
    if (state.wasSameStamp) {
      return { nextState: null, action: 'toggle-off' };
    }
    return {
      nextState: {
        type: state.type,
        phase: 'stamp',
        origin: null,
        pointer,
        inCanvas: false,
      },
      action: 'enter-stamp',
    };
  }

  if (state.phase === 'dragging') {
    return {
      nextState: null,
      action: isValidCanvasDrop ? 'drop' : 'cancel-drag',
    };
  }

  return { nextState: state, action: 'none' };
}

export function toggleStampPlacement(
  current: PlacementState | null,
  type: ItemType,
  pointer: ScreenPoint | null,
  inCanvas: boolean
): PlacementState | null {
  if (current?.phase === 'stamp' && current.type === type) {
    return null;
  }
  return {
    type,
    phase: 'stamp',
    origin: null,
    pointer,
    inCanvas,
  };
}

export function shouldShowGhostArrow(state: PlacementState | null): boolean {
  return Boolean(state && state.phase === 'dragging' && state.origin !== null);
}

export function shouldShowGhostPreview(state: PlacementState | null, isPanning: boolean): boolean {
  if (!state || isPanning) return false;
  if (state.phase === 'pending') return false;
  if (state.phase === 'dragging') return state.pointer !== null;
  return state.pointer !== null && state.inCanvas;
}

export function shouldKeepStampAfterCommit(type: ItemType, shiftKey: boolean): boolean {
  if (type === 'caption') return false;
  return Boolean(shiftKey);
}

export function isPointInCanvasDropArea(
  pointer: ScreenPoint,
  containerRect: ViewportRect,
  isOverChrome: boolean
): boolean {
  if (isOverChrome) return false;
  return (
    pointer.x >= containerRect.left &&
    pointer.x <= containerRect.right &&
    pointer.y >= containerRect.top &&
    pointer.y <= containerRect.bottom
  );
}

export function computePlacementGeometry(params: {
  type: ItemType;
  canvasPoint: CanvasPoint;
  snapMode: boolean;
  captionDragStartCanvas?: CanvasPoint | null;
  scale?: number;
}): { x: number; y: number; width: number; height: number } {
  const { type, canvasPoint, snapMode, captionDragStartCanvas, scale = 1 } = params;
  const round = snapMode ? snapToGrid : Math.round;

  if (type === 'caption') {
    const size = getDefaultCardSize('caption');
    const isWidthDrag = Boolean(
      captionDragStartCanvas &&
      Math.abs(canvasPoint.x - captionDragStartCanvas.x) * scale > TEXT_WIDTH_DRAG_THRESHOLD_PX
    );
    const rawX = isWidthDrag
      ? Math.min(captionDragStartCanvas!.x, canvasPoint.x)
      : canvasPoint.x;
    const rawY = (isWidthDrag ? captionDragStartCanvas!.y : canvasPoint.y) - size.h / 2;
    const width = isWidthDrag
      ? Math.min(CANVAS_SIZE, Math.max(MIN_CAPTION_WIDTH, Math.round(Math.abs(canvasPoint.x - captionDragStartCanvas!.x))))
      : size.w;
    const x = Math.max(0, Math.min(CANVAS_SIZE - width, round(rawX)));
    const y = Math.max(0, Math.min(CANVAS_SIZE - size.h, round(rawY)));
    return { x, y, width, height: size.h };
  }

  const size = getDefaultCardSize(type);
  const centered = getCenteredCardPosition(type, canvasPoint);
  const x = Math.max(0, Math.min(CANVAS_SIZE - size.w, round(centered.x)));
  const y = Math.max(0, Math.min(CANVAS_SIZE - size.h, round(centered.y)));
  return { x, y, width: size.w, height: size.h };
}

export function computeGhostScreenBox(params: {
  type: ItemType;
  pointer: ScreenPoint;
  inCanvas: boolean;
  containerRect: ViewportRect;
  cameraX: number;
  cameraY: number;
  scale: number;
  snapMode: boolean;
}): {
  left: number;
  top: number;
  width: number;
  height: number;
  arrowTargetX: number;
  arrowTargetY: number;
} {
  const { type, pointer, inCanvas, containerRect, cameraX, cameraY, scale, snapMode } = params;

  if (inCanvas) {
    const safeScale = scale || 1;
    const canvasPoint = {
      x: (pointer.x - containerRect.left - cameraX) / safeScale,
      y: (pointer.y - containerRect.top - cameraY) / safeScale,
    };
    const geo = computePlacementGeometry({ type, canvasPoint, snapMode, scale: safeScale });
    const left = containerRect.left + cameraX + geo.x * safeScale;
    const top = containerRect.top + cameraY + geo.y * safeScale;
    return {
      left,
      top,
      width: geo.width,
      height: geo.height,
      arrowTargetX: left + (geo.width * safeScale) / 2,
      arrowTargetY: top + (geo.height * safeScale) / 2,
    };
  }

  const size = getDefaultCardSize(type);
  const scaledW = size.w * scale;
  const scaledH = size.h * scale;
  if (type === 'caption') {
    const left = pointer.x;
    const top = pointer.y - scaledH / 2;
    return {
      left,
      top,
      width: size.w,
      height: size.h,
      arrowTargetX: left + scaledW / 2,
      arrowTargetY: pointer.y,
    };
  }

  return {
    left: pointer.x - scaledW / 2,
    top: pointer.y - scaledH / 2,
    width: size.w,
    height: size.h,
    arrowTargetX: pointer.x,
    arrowTargetY: pointer.y,
  };
}

export function buildGhostArrowPath(from: ScreenPoint, to: ScreenPoint): string {
  const offset = Math.max(Math.abs(to.x - from.x) * 0.5, 50);
  return `M ${from.x} ${from.y} C ${from.x + offset} ${from.y}, ${to.x - offset} ${to.y}, ${to.x} ${to.y}`;
}
