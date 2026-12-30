/**
 * canvasUtils.ts
 * 画布数学工具 — 纯函数，无 React 依赖
 * 提取自 ContentArea.tsx，统一维护以避免重复定义。
 */
import { CANVAS_SIZE } from '../../boardLayout.ts';

// ---- 相机配置：缩放、平移、适应屏幕都从这里取值，避免多套规则互相打架 ----
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4.0;
export const FIT_MIN_SCALE = 0.05;
/** 软限制（用户感知），实际 clamp 由 MIN/MAX_SCALE 决定 */
export const SOFT_MIN_SCALE = 0.08;
export const SOFT_MAX_SCALE = 3.0;
export const ZOOM_TO_FIT_PADDING = 128;
export const PAN_VISIBLE_EDGE = 240;
/** 缩放停下多久后才更新 React 状态；画面和百分比由 MotionValue 实时驱动 */
export const ZOOM_STATE_SYNC_DELAY_MS = 160;
/** deltaY clamp — 行业标准做法（tldraw/Figma 风格）
 *  鼠标滚轮 1 tick ≈ deltaY 100~150 → clamp 到 10
 *  触控板 1 帧 ≈ deltaY 1~5 → 不受影响
 *  → 两种设备体感一致 */
export const WHEEL_DELTA_LIMIT = 10;
/** 缩放系数基数：factor = WHEEL_ZOOM_BASE ^ clampedDelta
 *  0.99^10 ≈ 0.904 → 每个鼠标 tick 缩放约 10% */
export const WHEEL_ZOOM_BASE = 0.99;
export const OVERVIEW_CARD_SCALE = 0.18;

/** tldraw 风格的离散缩放步阶（用于按钮控制） */
export const ZOOM_STEPS = [0.05, 0.08, 0.1, 0.15, 0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];

/** Leave screen space for the tool dock and zoom controls, even at low zoom. */
export function getOpeningScale(width: number, height: number, contentW: number, contentH: number) {
  const w = Math.max(width - 56, width * 0.8);
  const h = Math.max(height - 156, height * 0.55);
  return clampZoomForFit(Math.min(1, w / Math.max(1, contentW), h / Math.max(1, contentH)));
}

export function getNextZoomStep(current: number): number {
  for (const step of ZOOM_STEPS) {
    if (step > current + 0.005) return step;
  }
  return ZOOM_STEPS[ZOOM_STEPS.length - 1];
}

export function getPrevZoomStep(current: number): number {
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (ZOOM_STEPS[i] < current - 0.005) return ZOOM_STEPS[i];
  }
  return ZOOM_STEPS[0];
}

/**
 * Soft-clamp with exponential damping (inspired by tldraw / Figma).
 * Between SOFT and HARD limits the zoom decelerates exponentially,
 * giving a "rubber-band" feel instead of a hard stop.
 */
export function dampedZoom(rawScale: number): number {
  if (rawScale >= SOFT_MIN_SCALE && rawScale <= SOFT_MAX_SCALE) return rawScale;

  if (rawScale < SOFT_MIN_SCALE) {
    const overshoot = (SOFT_MIN_SCALE - rawScale) / (SOFT_MIN_SCALE - MIN_SCALE);
    const damped = SOFT_MIN_SCALE - (SOFT_MIN_SCALE - MIN_SCALE) * (1 - Math.exp(-2 * Math.max(0, overshoot)));
    return Math.max(MIN_SCALE, damped);
  }

  const overshoot = (rawScale - SOFT_MAX_SCALE) / (MAX_SCALE - SOFT_MAX_SCALE);
  const damped = SOFT_MAX_SCALE + (MAX_SCALE - SOFT_MAX_SCALE) * (1 - Math.exp(-2 * Math.max(0, overshoot)));
  return Math.min(MAX_SCALE, damped);
}

export function clampZoomForFit(rawScale: number): number {
  return Math.max(FIT_MIN_SCALE, Math.min(SOFT_MAX_SCALE, rawScale));
}

/**
 * Pan clamping — "visible margin" approach (Figma / tldraw style).
 *
 * Instead of strict containment, we only require that at least
 * MIN_VISIBLE_EDGE pixels of the canvas remain visible in the viewport
 * on each axis. Gives the user full freedom to pan without the "stuck"
 * feeling that strict containment causes at low zoom levels.
 */
export function getPanBounds(scale: number, vw: number, vh: number) {
  const cw = CANVAS_SIZE * scale;
  const ch = CANVAS_SIZE * scale;
  const visibleEdge = Math.min(PAN_VISIBLE_EDGE, Math.max(80, Math.min(vw, vh) * 0.35));

  return {
    xMin: visibleEdge - cw,
    xMax: vw - visibleEdge,
    yMin: visibleEdge - ch,
    yMax: vh - visibleEdge,
  };
}

export function clampPan(px: number, py: number, scale: number, vw: number, vh: number) {
  const { xMin, xMax, yMin, yMax } = getPanBounds(scale, vw, vh);

  const x = Math.max(xMin, Math.min(xMax, px));
  const y = Math.max(yMin, Math.min(yMax, py));

  return { x, y };
}

/** 将画布居中于视口中心 */
export function getCenteredPan(scale: number, vw: number, vh: number) {
  return {
    x: vw / 2 - (CANVAS_SIZE * scale) / 2,
    y: vh / 2 - (CANVAS_SIZE * scale) / 2,
  };
}

export interface WheelScrollTargetLike {
  scrollHeight: number;
  clientHeight: number;
  scrollWidth: number;
  clientWidth: number;
  parentElement: WheelScrollTargetLike | null;
  matches?: (selector: string) => boolean;
  closest?: (selector: string) => unknown;
}

export interface WheelEventLike {
  deltaX: number;
  deltaY: number;
  ctrlKey: boolean;
  metaKey: boolean;
}

const SCROLLABLE_OVERFLOW = new Set(['auto', 'scroll', 'overlay']);
const WHEEL_PASSTHROUGH_SELECTOR =
  '[data-editing-card="true"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], [data-radix-menu-content]';

function readElementOverflow(el: WheelScrollTargetLike): { overflowX: string; overflowY: string } {
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && el instanceof Element) {
    const style = window.getComputedStyle(el);
    return { overflowX: style.overflowX, overflowY: style.overflowY };
  }
  return { overflowX: 'visible', overflowY: 'visible' };
}

/**
 * 判断画布上的滚轮事件是否应交由内部可滚动内容（长笔记、长待办、编辑态卡片、下拉菜单）处理，
 * 而不是缩放画板。按住 Ctrl / Cmd（含触控板双指捏合）时始终优先缩放画板。
 */
export function shouldLetWheelScrollContent(
  target: WheelScrollTargetLike | null,
  boundary: WheelScrollTargetLike | null,
  event: WheelEventLike,
  getOverflow: (el: WheelScrollTargetLike) => { overflowX: string; overflowY: string } = readElementOverflow
): boolean {
  if (!target || event.ctrlKey || event.metaKey) return false;
  if (target.closest?.(WHEEL_PASSTHROUGH_SELECTOR)) return true;

  const isHorizontalDominant = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  let current: WheelScrollTargetLike | null = target;

  while (current && current !== boundary) {
    if (current.matches?.(WHEEL_PASSTHROUGH_SELECTOR)) return true;

    const { overflowX, overflowY } = getOverflow(current);
    const canScrollY = SCROLLABLE_OVERFLOW.has(overflowY) && current.scrollHeight > current.clientHeight + 1;
    const canScrollX = SCROLLABLE_OVERFLOW.has(overflowX) && current.scrollWidth > current.clientWidth + 1;

    if (isHorizontalDominant) {
      if (canScrollX) return true;
    } else if (canScrollY) {
      return true;
    }

    current = current.parentElement;
  }

  return false;
}

export type BrushSettingsTrigger = 'box-select' | 'click-drawing' | 'paste';

/**
 * 框选包含手写笔迹/图形时不自动弹出左上角属性面板，避免遮挡画布视线；
 * 仅在纯涂鸦点选或纯涂鸦粘贴时自动打开属性面板。
 */
export function shouldAutoOpenBrushSettings(
  trigger: BrushSettingsTrigger,
  counts: { cardCount: number; frameCount: number; drawingCount: number }
): boolean {
  if (counts.drawingCount <= 0) return false;
  if (trigger === 'box-select') return false;
  return counts.cardCount === 0 && counts.frameCount === 0;
}
