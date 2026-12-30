import { MotionValue } from 'motion/react';
import React, { useLayoutEffect, useRef } from 'react';
import { subscribeSelectionToolbarDrag } from '../canvasPerfStore';
import { BoxBounds } from '../shapeGeometry';

export interface UseSelectionToolbarPositionOptions {
    outerScrollRef: React.RefObject<HTMLDivElement>;
    selectionBounds: BoxBounds;
    canvasScaleMV: MotionValue<number>;
    cameraX: MotionValue<number>;
    cameraY: MotionValue<number>;
}

export function useSelectionToolbarPosition({ outerScrollRef, selectionBounds, canvasScaleMV, cameraX, cameraY }: UseSelectionToolbarPositionOptions) {
    const selectionOverlayElRef = useRef<HTMLDivElement>(null);
    const selectionToolbarElRef = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
      const viewport = outerScrollRef.current;
      const outline = selectionOverlayElRef.current;
      const toolbar = selectionToolbarElRef.current;
      if (!selectionBounds || !viewport || !outline || !toolbar) return;

      const { minY, maxX, maxY } = selectionBounds;
      const margin = 8;
      let viewportWidth = 0, viewportHeight = 0;
      let toolbarWidth = 0, toolbarHeight = 0;
      let dragX = 0, dragY = 0;
      let resetFrame = 0;

      const positionToolbar = () => {
        const scale = canvasScaleMV.get();
        const right = (maxX + dragX) * scale + cameraX.get();
        const top = (minY + dragY) * scale + cameraY.get();
        const bottom = (maxY + dragY) * scale + cameraY.get();
        const left = Math.max(margin, Math.min(right - toolbarWidth, viewportWidth - toolbarWidth - margin));
        const above = top - toolbarHeight - margin;
        const y = Math.max(margin, Math.min(above >= margin ? above : bottom + margin, viewportHeight - toolbarHeight - margin));
        toolbar.style.transform = `translate(${left}px, ${y}px)`;
      };
      const measure = () => {
        viewportWidth = viewport.clientWidth;
        viewportHeight = viewport.clientHeight;
        toolbarWidth = toolbar.offsetWidth;
        toolbarHeight = toolbar.offsetHeight;
        positionToolbar();
      };
      const updateDrag = (dx: number, dy: number) => {
        dragX = dx;
        dragY = dy;
        outline.style.transform = dx === 0 && dy === 0 ? '' : `translate(${dx}px, ${dy}px)`;
        positionToolbar();
      };
      const resetDrag = () => {
        cancelAnimationFrame(resetFrame);
        resetFrame = requestAnimationFrame(() => updateDrag(0, 0));
      };

      outline.style.transform = '';
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(viewport);
      observer.observe(toolbar);
      const unsubscribeDrag = subscribeSelectionToolbarDrag(updateDrag);
      const unsubscribeCamera = [cameraX, cameraY, canvasScaleMV].map(value => value.on('change', positionToolbar));
      window.addEventListener('pointerup', resetDrag);
      window.addEventListener('pointercancel', resetDrag);
      return () => {
        observer.disconnect();
        unsubscribeDrag();
        unsubscribeCamera.forEach(unsubscribe => unsubscribe());
        cancelAnimationFrame(resetFrame);
        window.removeEventListener('pointerup', resetDrag);
        window.removeEventListener('pointercancel', resetDrag);
      };
    }, [selectionBounds, cameraX, cameraY, canvasScaleMV]);

    return {
        selectionToolbarElRef,
        selectionOverlayElRef,
    };
}
