import React, { useCallback } from 'react';

export interface UseEdgeAutoPanOptions {
    outerScrollRef: React.RefObject<HTMLDivElement>;
    viewMode: "grid" | "canvas";
    cameraXRef: React.MutableRefObject<number>;
    cameraYRef: React.MutableRefObject<number>;
    applyPanDeltaSync: (dx: number, dy: number) => void;
}

export function useEdgeAutoPan({ outerScrollRef, viewMode, cameraXRef, cameraYRef, applyPanDeltaSync }: UseEdgeAutoPanOptions) {
    const handleEdgeAutoPan = useCallback((clientX: number, clientY: number) => {
      const container = outerScrollRef.current;
      if (!container || viewMode !== 'canvas') return { actualScreenDx: 0, actualScreenDy: 0 };
      const rect = container.getBoundingClientRect();
      // 拖出画布容器（例如往左侧目录树或顶栏面包屑归档）时不触发自动滚屏
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return { actualScreenDx: 0, actualScreenDy: 0 };
      }

      const EDGE_ZONE = 44;
      const MAX_SPEED = 14;
      let camDx = 0;
      let camDy = 0;

      if (clientX < rect.left + EDGE_ZONE) {
        const ratio = 1 - (clientX - rect.left) / EDGE_ZONE;
        camDx = Math.round(MAX_SPEED * ratio);
      } else if (clientX > rect.right - EDGE_ZONE) {
        const ratio = 1 - (rect.right - clientX) / EDGE_ZONE;
        camDx = -Math.round(MAX_SPEED * ratio);
      }

      if (clientY < rect.top + EDGE_ZONE) {
        const ratio = 1 - (clientY - rect.top) / EDGE_ZONE;
        camDy = Math.round(MAX_SPEED * ratio);
      } else if (clientY > rect.bottom - EDGE_ZONE) {
        const ratio = 1 - (rect.bottom - clientY) / EDGE_ZONE;
        camDy = -Math.round(MAX_SPEED * ratio);
      }

      if (camDx === 0 && camDy === 0) {
        return { actualScreenDx: 0, actualScreenDy: 0 };
      }

      const prevX = cameraXRef.current;
      const prevY = cameraYRef.current;
      applyPanDeltaSync(camDx, camDy);
      return {
        actualScreenDx: cameraXRef.current - prevX,
        actualScreenDy: cameraYRef.current - prevY,
      };
    }, [applyPanDeltaSync, cameraXRef, cameraYRef, viewMode]);

    return {
        handleEdgeAutoPan,
    };
}
