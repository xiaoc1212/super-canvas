import { MotionValue, useMotionValueEvent } from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';
import { ProjectGroup } from '../../../types';
import { CANVAS_RASTER_REFRESH_DELAY_MS } from '../../ContentArea';
import { OVERVIEW_CARD_SCALE } from '../canvasUtils';

export interface UseRasterRefreshOptions {
    canvasScaleRef: React.MutableRefObject<number>;
    isViewportPanning: boolean;
    canvasScale: number;
    canvasScaleMV: MotionValue<number>;
    outerScrollRef: React.RefObject<HTMLDivElement>;
    viewMode: "grid" | "canvas";
    group: ProjectGroup;
}

export function useRasterRefresh({
  canvasScaleRef, isViewportPanning, canvasScale, canvasScaleMV, outerScrollRef, viewMode, group,
}: UseRasterRefreshOptions) {
    const [isCardOverview, setIsCardOverview] = useState(() => canvasScaleRef.current <= OVERVIEW_CARD_SCALE);
    const isCardOverviewRef = useRef(isCardOverview);
    const [isCanvasZooming, setIsCanvasZooming] = useState(false);
    const isCanvasZoomingRef = useRef(false);
    const [canvasRasterVersion, setCanvasRasterVersion] = useState(0);
    const canvasRasterRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastRasterScaleRef = useRef(canvasScaleRef.current);
    const isCanvasTransforming = isViewportPanning || isCanvasZooming;
    const canvasRasterKey = canvasRasterVersion * 10000 + Math.round(canvasScale * 1000);

    // 这个变量会被画布里所有元素继承，每帧写入会让全部卡片重算样式，因此缩放停下后才写
    const syncScaleVariable = () => outerScrollRef.current?.style.setProperty("--canvas-scale", String(canvasScaleMV.get()));

    useMotionValueEvent(canvasScaleMV, "change", (latest) => {
      const nextOverview = latest <= OVERVIEW_CARD_SCALE;
      if (nextOverview !== isCardOverviewRef.current) {
        isCardOverviewRef.current = nextOverview;
        setIsCardOverview(nextOverview);
      }
      if (viewMode === 'canvas' && Math.abs(latest - lastRasterScaleRef.current) > 0.005) {
        if (!isCanvasZoomingRef.current) {
          isCanvasZoomingRef.current = true;
          setIsCanvasZooming(true);
        }
        if (canvasRasterRefreshTimerRef.current) clearTimeout(canvasRasterRefreshTimerRef.current);
        canvasRasterRefreshTimerRef.current = setTimeout(() => {
          canvasRasterRefreshTimerRef.current = null;
          syncScaleVariable();
          lastRasterScaleRef.current = canvasScaleMV.get();
          isCanvasZoomingRef.current = false;
          setIsCanvasZooming(false);
          setCanvasRasterVersion(version => version + 1);
        }, CANVAS_RASTER_REFRESH_DELAY_MS);
      } else if (!isCanvasZoomingRef.current) {
        syncScaleVariable();
      }
    });

    useEffect(() => {
      const latest = canvasScaleRef.current;
      outerScrollRef.current?.style.setProperty("--canvas-scale", String(latest));
      const nextOverview = latest <= OVERVIEW_CARD_SCALE;
      isCardOverviewRef.current = nextOverview;
      setIsCardOverview(nextOverview);
    }, [viewMode, group?.id, canvasScaleRef]);

    useEffect(() => {
      if (viewMode === 'canvas') return;
      if (canvasRasterRefreshTimerRef.current) {
        clearTimeout(canvasRasterRefreshTimerRef.current);
        canvasRasterRefreshTimerRef.current = null;
      }
      isCanvasZoomingRef.current = false;
      setIsCanvasZooming(false);
    }, [viewMode]);

    useEffect(() => {
      return () => {
        if (canvasRasterRefreshTimerRef.current) clearTimeout(canvasRasterRefreshTimerRef.current);
      };
    }, []);

    return {
        lastRasterScaleRef,
        isCardOverview,
        isCanvasTransforming,
        canvasRasterKey,
    };
}
