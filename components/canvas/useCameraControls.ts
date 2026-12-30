/**
 * useCameraControls.ts
 * 画布相机 / 缩放 / 平移控制 — 自定义 Hook
 * 提取自 ContentArea.tsx，封装所有视口数学逻辑
 *
 * 返回的所有函数均使用 useCallback 稳定引用，可安全传入子组件。
 *
 * 2026-05-21: 修复平移手感问题
 *   - 拖动画布时使用统一相机边界，避免低缩放下无限拖拽
 *   - 居中 / 适配屏幕等命令使用同一套相机定位工具
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { useMotionValue } from 'motion/react';
import { CANVAS_SIZE, CARD_FRAME_MARGIN_TOTAL, getDefaultCardSize } from '../../boardLayout';
import type { DrawingShape, DrawingStroke, SecretItem as Card } from '../../types';
import { getBoardContentBounds } from './shapeGeometry';
import {
  ZOOM_STATE_SYNC_DELAY_MS, ZOOM_TO_FIT_PADDING, clampPan, clampZoomForFit, dampedZoom, getCenteredPan,
  getOpeningScale,
} from './canvasUtils';

import { getCachedCardSize } from './canvasPerfStore';

export function getCanvasFootprintForFit(item: Card, visualGap: number = CARD_FRAME_MARGIN_TOTAL): { w: number; h: number } {
  const cached = getCachedCardSize(item.id);
  const fallback = getDefaultCardSize(item.type);
  const gap = Math.max(0, visualGap);
  const w = item.width || (cached ? cached.w + gap : fallback.w);
  const h = item.height || (cached ? cached.h + gap : fallback.h);
  return { w, h };
}

// ---- Hook 参数 ----
interface UseCameraControlsOptions {
  /** 视口容器 ref（由 ContentArea 传入） */
  containerRef: React.RefObject<HTMLDivElement>;
  /** 当前 group 的 ref（用于 zoomToFit） */
  groupRef: React.RefObject<{ items: Card[]; shapes?: DrawingShape[]; strokes?: DrawingStroke[] } | null>;
  fitItemsRef?: React.RefObject<Card[]>;
  cardVisualGap?: number;
}

// ---- Hook 返回值 ----
export interface CameraControls {
  // Motion values（直接驱动 transform，不触发 React re-render）
  cameraX: ReturnType<typeof useMotionValue<number>>;
  cameraY: ReturnType<typeof useMotionValue<number>>;
  canvasScaleMV: ReturnType<typeof useMotionValue<number>>;
  // React state（用于 render 逻辑）
  canvasScale: number;
  isViewportPanning: boolean;
  // Refs（用于 native 事件处理器中避免 stale closure）
  canvasScaleRef: React.MutableRefObject<number>;
  cameraXRef: React.MutableRefObject<number>;
  cameraYRef: React.MutableRefObject<number>;
  isViewportPanningRef: React.MutableRefObject<boolean>;
  // Pan batching refs（供 useCanvasPointerEvents 使用）
  pendingCameraPanRef: React.MutableRefObject<{ x: number; y: number; scale: number } | null>;
  cameraPanFrameRef: React.MutableRefObject<number | null>;
  pendingWheelRef: React.MutableRefObject<{ deltaY: number; clientX: number; clientY: number } | null>;
  wheelFrameRef: React.MutableRefObject<number | null>;
  // Stable function references
  setViewportPanningActive: (active: boolean) => void;
  setCameraPosition: (x: number, y: number) => void;
  setCameraTransform: (x: number, y: number, scale?: number) => { x: number; y: number };
  /** 零延迟增量平移（拖动时用）— 使用统一边界防止无限拖拽 */
  applyPanDeltaSync: (dx: number, dy: number) => void;
  scheduleCameraTransform: (x: number, y: number, scale?: number) => void;
  screenToCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number };
  getViewportCenterCanvasPoint: () => { x: number; y: number };
  zoomAtClientPoint: (clientX: number, clientY: number, nextScale: number) => void;
  handleZoomCenter: (newScale: number) => void;
  scrollToCenter: (scale?: number) => void;
  handleZoomToFit: (opening?: boolean) => void;
  restoreScale: (scale: number) => void;
}

export function useCameraControls({ containerRef, groupRef, fitItemsRef, cardVisualGap = CARD_FRAME_MARGIN_TOTAL }: UseCameraControlsOptions): CameraControls {
  const [canvasScale, setCanvasScale] = useState(1);
  const canvasScaleRef = useRef(1);
  const canvasScaleMV = useMotionValue(1);
  const cameraX = useMotionValue(0);
  const cameraY = useMotionValue(0);

  const cameraXRef = useRef(0);
  const cameraYRef = useRef(0);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const isViewportPanningRef = useRef(false);
  const pendingCameraPanRef = useRef<{ x: number; y: number; scale: number } | null>(null);
  const cameraPanFrameRef = useRef<number | null>(null);
  const pendingWheelRef = useRef<{ deltaY: number; clientX: number; clientY: number } | null>(null);
  const wheelFrameRef = useRef<number | null>(null);
  const zoomDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 保持 ref 与 state 同步
  useEffect(() => {
    canvasScaleRef.current = canvasScale;
  }, [canvasScale]);

  // 卸载时清理所有定时器和 rAF
  useEffect(() => {
    return () => {
      if (cameraPanFrameRef.current !== null) cancelAnimationFrame(cameraPanFrameRef.current);
      if (wheelFrameRef.current !== null) cancelAnimationFrame(wheelFrameRef.current);
      if (zoomDebounceTimerRef.current !== null) clearTimeout(zoomDebounceTimerRef.current);
    };
  }, []);

  const setViewportPanningActive = useCallback((active: boolean) => {
    if (isViewportPanningRef.current === active) return;
    isViewportPanningRef.current = active;
    setIsViewportPanning(active);
  }, []);

  const getViewportMetrics = useCallback(() => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    return { container, rect, width: rect.width, height: rect.height };
  }, [containerRef]);

  const setCameraPosition = useCallback((x: number, y: number) => {
    cameraXRef.current = x;
    cameraYRef.current = y;
    cameraX.set(x);
    cameraY.set(y);
  }, [cameraX, cameraY]);

  const setCameraTransform = useCallback((x: number, y: number, scale = canvasScaleRef.current) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      setCameraPosition(x, y);
      return { x, y };
    }
    const clamped = clampPan(x, y, scale, metrics.width, metrics.height);
    setCameraPosition(clamped.x, clamped.y);
    return clamped;
  }, [getViewportMetrics, setCameraPosition]);

  const scheduleCameraTransform = useCallback((x: number, y: number, scale = canvasScaleRef.current) => {
    setCameraTransform(x, y, scale);
  }, [setCameraTransform]);

  /** 增量平移（拖动时用）— 同步执行，边界与缩放/小地图保持一致。 */
  const applyPanDeltaSync = useCallback((dx: number, dy: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      setCameraPosition(cameraXRef.current + dx, cameraYRef.current + dy);
      return;
    }
    setCameraTransform(
      cameraXRef.current + dx,
      cameraYRef.current + dy,
      canvasScaleRef.current
    );
  }, [getViewportMetrics, setCameraPosition, setCameraTransform]);

  const screenToCanvasPoint = useCallback((clientX: number, clientY: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) return { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    return {
      x: (clientX - metrics.rect.left - cameraXRef.current) / canvasScaleRef.current,
      y: (clientY - metrics.rect.top - cameraYRef.current) / canvasScaleRef.current,
    };
  }, [getViewportMetrics]);

  const getViewportCenterCanvasPoint = useCallback(() => {
    const metrics = getViewportMetrics();
    if (!metrics) return { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    return {
      x: (metrics.width / 2 - cameraXRef.current) / canvasScaleRef.current,
      y: (metrics.height / 2 - cameraYRef.current) / canvasScaleRef.current,
    };
  }, [getViewportMetrics]);

  const zoomAtClientPoint = useCallback((clientX: number, clientY: number, nextScale: number) => {
    const metrics = getViewportMetrics();
    const newScale = dampedZoom(nextScale);
    if (!metrics) {
      canvasScaleRef.current = newScale;
      canvasScaleMV.set(newScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), ZOOM_STATE_SYNC_DELAY_MS);
      return;
    }
    const oldScale = canvasScaleRef.current;
    if (Math.abs(newScale - oldScale) < 1e-6) return;

    const focusX = (clientX - metrics.rect.left - cameraXRef.current) / oldScale;
    const focusY = (clientY - metrics.rect.top - cameraYRef.current) / oldScale;
    const nextX = clientX - metrics.rect.left - focusX * newScale;
    const nextY = clientY - metrics.rect.top - focusY * newScale;

    canvasScaleRef.current = newScale;
    canvasScaleMV.set(newScale);
    if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
    zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), ZOOM_STATE_SYNC_DELAY_MS);
    setCameraTransform(nextX, nextY, newScale);
  }, [getViewportMetrics, setCameraTransform, canvasScaleMV]);

  const handleZoomCenter = useCallback((newScale: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      const clampedScale = dampedZoom(newScale);
      canvasScaleRef.current = clampedScale;
      canvasScaleMV.set(clampedScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(clampedScale), ZOOM_STATE_SYNC_DELAY_MS);
      return;
    }
    zoomAtClientPoint(metrics.rect.left + metrics.width / 2, metrics.rect.top + metrics.height / 2, newScale);
  }, [getViewportMetrics, zoomAtClientPoint, canvasScaleMV]);

  const scrollToCenter = useCallback((scale = canvasScaleRef.current) => {
    const metrics = getViewportMetrics();
    if (!metrics) return;
    const centered = getCenteredPan(scale, metrics.width, metrics.height);
    setCameraTransform(centered.x, centered.y, scale);
  }, [getViewportMetrics, setCameraTransform]);

  const restoreScale = useCallback((scale: number) => {
    if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
    canvasScaleRef.current = scale;
    canvasScaleMV.set(scale);
    setCanvasScale(scale);
  }, [canvasScaleMV]);

  const handleZoomToFit = useCallback((opening = false) => {
    const currentGroup = groupRef.current;
    if (!currentGroup) return;
    const metrics = getViewportMetrics();
    if (!metrics) return;

    const bounds = getBoardContentBounds(
      fitItemsRef?.current ?? currentGroup.items,
      currentGroup.shapes || [],
      currentGroup.strokes || [],
      (item: Card) => getCanvasFootprintForFit(item, cardVisualGap)
    );
    if (!bounds) {
      if (opening) {
        restoreScale(1);
        scrollToCenter(1);
      }
      return;
    }
    const { minX, minY, maxX, maxY } = bounds;

    const contentW = maxX - minX;
    const contentH = maxY - minY;
    const padding = ZOOM_TO_FIT_PADDING;
    const scaleX = metrics.width / (contentW + padding * 2);
    const scaleY = metrics.height / (contentH + padding * 2);
    const newScale = opening
      ? getOpeningScale(metrics.width - 44, metrics.height, contentW, contentH)
      : clampZoomForFit(Math.min(scaleX, scaleY));

    const centerX = minX + contentW / 2;
    const centerY = minY + contentH / 2;
    const camX = metrics.width / 2 - centerX * newScale;
    const camY = metrics.height / 2 - centerY * newScale;

    restoreScale(newScale);
    setCameraTransform(camX, camY, newScale);
  }, [getViewportMetrics, setCameraTransform, restoreScale, scrollToCenter, groupRef, fitItemsRef, cardVisualGap]);

  return {
    cameraX, cameraY, canvasScaleMV,
    canvasScale, isViewportPanning,
    canvasScaleRef, cameraXRef, cameraYRef, isViewportPanningRef,
    pendingCameraPanRef, cameraPanFrameRef, pendingWheelRef, wheelFrameRef,
    setViewportPanningActive, setCameraPosition, setCameraTransform,
    scheduleCameraTransform, applyPanDeltaSync,
    screenToCanvasPoint, getViewportCenterCanvasPoint,
    zoomAtClientPoint, handleZoomCenter, scrollToCenter, handleZoomToFit, restoreScale,
  };
}
