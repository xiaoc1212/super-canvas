export const MIN_ZOOM = 0.8;
export const MAX_ZOOM = 2;
const ZOOM_STEP = 0.1;
/** 鼠标滚轮一格约 100；触控板的细小滚动累积到这个量才算一档 */
const WHEEL_PER_STEP = 50;

export const clampZoom = (zoom: number): number =>
  Number.isFinite(zoom) ? Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 10) / 10 : 1;

/** 累积滚动量，够一档时返回新的倍数；向上滚放大 */
export function applyWheel(zoom: number, pending: number, deltaY: number): { zoom: number; pending: number } {
  // 换方向时重新累积
  const total = Math.sign(pending) === -Math.sign(deltaY) ? deltaY : pending + deltaY;
  if (Math.abs(total) < WHEEL_PER_STEP) return { zoom, pending: total };
  return { zoom: clampZoom(zoom - Math.sign(total) * ZOOM_STEP), pending: 0 };
}
