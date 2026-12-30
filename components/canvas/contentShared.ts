import { CARD_FRAME_MARGIN_TOTAL, getDefaultCardSize, getMindmapNodeSize } from '../../boardLayout';
import { SecretItem as Card } from '../../types';
import { type DrawingShape, type DrawingStroke } from '../DrawingCanvas';

// ChatDock 类型已迁移至 canvas/AIChatPanel.tsx

/** 获取卡片在画布上的实际占用尺寸（考虑 mindmap 节点特殊尺寸） */
export function getCanvasFootprint(item: Card): { w: number; h: number } {
  if (item.type === 'mindmap') return getMindmapNodeSize(item);
  const dim = getDefaultCardSize(item.type);
  return { w: item.width || dim.w, h: item.height || dim.h };

}

export const EMPTY_STROKES: DrawingStroke[] = [];

export const EMPTY_SHAPES: DrawingShape[] = [];

export const VIEWPORT_INSET = { top: 24, bottom: 84, side: 24 };

export function safeSetLocalStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`[Storage] localStorage 写入失败 (${key}):`, err);
  }
}

export const CARD_GAP_STORAGE_KEY = 'supercanvas-card-visual-gap';

export const CARD_VISUAL_GAP_MIN = 0;

export const CARD_VISUAL_GAP_MAX = 20;

export const CARD_VISUAL_GAP_STEP = 0.5;

export function clampCardVisualGap(value: number): number {
  if (!Number.isFinite(value)) return CARD_FRAME_MARGIN_TOTAL;
  return Math.min(CARD_VISUAL_GAP_MAX, Math.max(CARD_VISUAL_GAP_MIN, value));
}

export function formatCardVisualGap(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
