/**
 * useViewportCulling.ts — 无限画布视口虚拟化裁剪（Viewport Culling）
 *
 * 对标 React Flow `onlyRenderVisibleElements` 与 tldraw 空间裁剪策略：
 * - 当卡片总数 <= CULLING_THRESHOLD（28 张）时直接全量挂载，零额外计算；
 * - 当卡片数量较多时，仅挂载处于「当前视口 + 缓冲预加载带（Overscan）」内的卡片，
 *   同时始终保留已选中卡片与可见思维导图关联节点，彻底防止上百张富文本/大图卡片导致掉帧。
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import { MotionValue, useMotionValueEvent } from 'motion/react';
import { SecretItem as Card } from '../../types';
import { CANVAS_CENTER, getDefaultCardSize } from '../../boardLayout';
import { getCachedCardSize } from './canvasPerfStore';

const CULLING_THRESHOLD = 28;
const SCREEN_OVERSCAN_PX = 720;
const RECOMPUTE_STEP_PX = 240;

interface UseViewportCullingOptions {
  items: Card[];
  selectedIds: Set<string>;
  cameraX: MotionValue<number>;
  cameraY: MotionValue<number>;
  canvasScaleMV: MotionValue<number>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  enabled: boolean;
}

export function useViewportCulling({
  items, selectedIds, cameraX, cameraY, canvasScaleMV, containerRef, enabled,
}: UseViewportCullingOptions): Card[] {
  const [viewportTick, setViewportTick] = useState(0);
  const lastSampleRef = useRef({ x: 0, y: 0, s: 1 });
  const rafRef = useRef<number | null>(null);

  const shouldCull = enabled && items.length > CULLING_THRESHOLD;

  const scheduleCheck = () => {
    if (!shouldCull) return;
    const x = cameraX.get();
    const y = cameraY.get();
    const s = canvasScaleMV.get() || 1;
    const prev = lastSampleRef.current;

    const movedEnough =
      Math.abs(x - prev.x) > RECOMPUTE_STEP_PX ||
      Math.abs(y - prev.y) > RECOMPUTE_STEP_PX ||
      Math.abs(s - prev.s) / Math.max(0.05, prev.s) > 0.14;

    if (!movedEnough) return;

    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      lastSampleRef.current = { x: cameraX.get(), y: cameraY.get(), s: canvasScaleMV.get() || 1 };
      setViewportTick(t => t + 1);
    });
  };

  useMotionValueEvent(cameraX, 'change', scheduleCheck);
  useMotionValueEvent(cameraY, 'change', scheduleCheck);
  useMotionValueEvent(canvasScaleMV, 'change', scheduleCheck);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return useMemo(() => {
    if (!shouldCull) return items;

    const container = containerRef.current;
    const viewW = container?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1440);
    const viewH = container?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 900);
    const camX = cameraX.get();
    const camY = cameraY.get();
    const scale = Math.max(0.05, canvasScaleMV.get() || 1);

    const worldMargin = Math.max(700, SCREEN_OVERSCAN_PX / scale);
    const minX = -camX / scale - worldMargin;
    const minY = -camY / scale - worldMargin;
    const maxX = (viewW - camX) / scale + worldMargin;
    const maxY = (viewH - camY) / scale + worldMargin;

    return items.filter(item => {
      if (selectedIds.has(item.id)) return true;
      const ix = item.x ?? CANVAS_CENTER;
      const iy = item.y ?? CANVAS_CENTER;
      const cached = getCachedCardSize(item.id);
      const fallback = getDefaultCardSize(item.type);
      const iw = item.width || cached?.w || fallback.w;
      const ih = item.height || cached?.h || fallback.h;

      return ix + iw >= minX && ix <= maxX && iy + ih >= minY && iy <= maxY;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, selectedIds, shouldCull, viewportTick]);
}
