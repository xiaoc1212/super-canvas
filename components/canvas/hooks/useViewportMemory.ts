import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { CANVAS_SIZE } from '../../../boardLayout';
import { SecretItem as Card, ProjectGroup } from '../../../types';
import { getCanvasFootprint, safeSetLocalStorage } from '../contentShared';

export interface UseViewportMemoryOptions {
    handleZoomToFit: (opening?: boolean) => void;
    outerScrollRef: React.RefObject<HTMLDivElement>;
    cameraXRef: React.MutableRefObject<number>;
    cameraYRef: React.MutableRefObject<number>;
    canvasScaleRef: React.MutableRefObject<number>;
    isWorkspaceReady: boolean;
    viewMode: "grid" | "canvas";
    group: ProjectGroup;
    fitItemsRef: React.RefObject<Card[]>;
    groupRef: React.RefObject<ProjectGroup>;
    lastRasterScaleRef: React.RefObject<number>;
    restoreScale: (scale: number) => void;
    setCameraTransform: (x: number, y: number, scale?: number) => { x: number; y: number; };
}

export function useViewportMemory({
  handleZoomToFit, outerScrollRef, cameraXRef, cameraYRef, canvasScaleRef, isWorkspaceReady, viewMode, group,
  fitItemsRef, groupRef, lastRasterScaleRef, restoreScale, setCameraTransform,
}: UseViewportMemoryOptions) {
    const canvasViewStateMap = useRef<Record<string, { x?: number; y?: number; scrollLeft?: number; scrollTop?: number; viewportWidth?: number; viewportHeight?: number; scale: number }>>({});
    const prevGroupIdRef = useRef<string | null>(null);
    const zoomToFitRef = useRef(handleZoomToFit);
    zoomToFitRef.current = handleZoomToFit;

    // 初始化从 localStorage 恢复
    useLayoutEffect(() => {
      try {
        const stored = localStorage.getItem('canvasViewStateMap');
        if (stored) canvasViewStateMap.current = JSON.parse(stored);
      } catch (e) {
        console.warn('Failed to parse canvasViewStateMap from local storage:', e);
      }
    }, []);

    const saveViewport = useCallback(() => {
      const id = prevGroupIdRef.current;
      if (!id) return;
      const viewport = outerScrollRef.current;
      canvasViewStateMap.current[id] = {
        x: cameraXRef.current,
        y: cameraYRef.current,
        scale: canvasScaleRef.current,
        viewportWidth: viewport?.clientWidth || undefined,
        viewportHeight: viewport?.clientHeight || undefined,
      };
      safeSetLocalStorage('canvasViewStateMap', JSON.stringify(canvasViewStateMap.current));
    }, [cameraXRef, cameraYRef, canvasScaleRef]);

    useEffect(() => {
      window.addEventListener('beforeunload', saveViewport);
      return () => window.removeEventListener('beforeunload', saveViewport);
    }, [saveViewport]);

    // 在绘制前恢复视角，切换画板时不会先闪现旧位置
    useLayoutEffect(() => {
      if (!isWorkspaceReady) return;
      saveViewport();
      // Cancelled restores must not overwrite the saved view with a (0, 0) camera.
      prevGroupIdRef.current = null;
      if (viewMode !== 'canvas' || !group?.id) return;

      const saved = canvasViewStateMap.current[group.id];

      if (saved) {
        const savedScale = saved.scale || 1;
          const container = outerScrollRef.current;
          if (!container) return;
          prevGroupIdRef.current = group?.id ?? null;
          const rect = container.getBoundingClientRect();
          const vw = rect.width, vh = rect.height;
          const fallbackX = vw / 2 - (CANVAS_SIZE * savedScale) / 2;
          const fallbackY = vh / 2 - (CANVAS_SIZE * savedScale) / 2;
          const restoredX = typeof saved.x === 'number'
            ? saved.x + (vw - (saved.viewportWidth ?? vw)) / 2
            : typeof saved.scrollLeft === 'number'
              ? -saved.scrollLeft
              : fallbackX;
          const restoredY = typeof saved.y === 'number'
            ? saved.y + (vh - (saved.viewportHeight ?? vh)) / 2
            : typeof saved.scrollTop === 'number'
              ? -saved.scrollTop
              : fallbackY;

          const items = fitItemsRef.current;
          if (items.length > 0 && !groupRef.current?.strokes?.length && !groupRef.current?.shapes?.length && !items.some(item => {
            const { w, h } = getCanvasFootprint(item);
            const x = (item.x ?? CANVAS_SIZE / 2) * savedScale + restoredX;
            const y = (item.y ?? CANVAS_SIZE / 2) * savedScale + restoredY;
            return x < vw && y < vh && x + w * savedScale > 0 && y + h * savedScale > 0;
          })) {
            zoomToFitRef.current(true);
            return;
          }

          lastRasterScaleRef.current = savedScale;
          restoreScale(savedScale);
          setCameraTransform(restoredX, restoredY, savedScale);
          return;
      }

      if (!outerScrollRef.current) return;
      prevGroupIdRef.current = group.id;
      zoomToFitRef.current(true);
    }, [viewMode, group?.id, isWorkspaceReady, saveViewport, restoreScale, setCameraTransform]);

    // Keep the same world point under the viewport center while resizing the sidebar or window.
    useLayoutEffect(() => {
      const viewport = outerScrollRef.current;
      if (!viewport || viewMode !== 'canvas') return;
      let width = viewport.clientWidth;
      let height = viewport.clientHeight;
      const observer = new ResizeObserver(() => {
        const nextW = viewport.clientWidth;
        const nextH = viewport.clientHeight;
        if (!nextW || !nextH || (nextW === width && nextH === height)) return;
        if (prevGroupIdRef.current === group?.id) {
          setCameraTransform(cameraXRef.current + (nextW - width) / 2,
            cameraYRef.current + (nextH - height) / 2, canvasScaleRef.current);
        }
        width = nextW;
        height = nextH;
      });
      observer.observe(viewport);
      return () => observer.disconnect();
    }, [group?.id, viewMode, setCameraTransform, cameraXRef, cameraYRef, canvasScaleRef]);
}
