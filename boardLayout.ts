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
