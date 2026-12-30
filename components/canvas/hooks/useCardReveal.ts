import React, { useCallback } from 'react';
import { type Rect } from '../../../boardLayout';
import { ProjectGroup } from '../../../types';
import { VIEWPORT_INSET, getCanvasFootprint } from '../contentShared';

export interface UseCardRevealOptions {
    outerScrollRef: React.RefObject<HTMLDivElement>;
    viewModeRef: React.RefObject<"grid" | "canvas">;
    screenToCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number; };
    groupRef: React.RefObject<ProjectGroup>;
    focusItemOnCanvas: (itemId: string) => boolean;
}

export function useCardReveal({ outerScrollRef, viewModeRef, screenToCanvasPoint, groupRef, focusItemOnCanvas }: UseCardRevealOptions) {
    /** 可见画布范围，扣除顶部工具栏与底部缩放控件遮挡的部分 */
    const getVisibleRect = useCallback((): Rect | null => {
      const viewport = outerScrollRef.current;
      if (!viewport || viewModeRef.current !== 'canvas') return null;
      const { left, top, right, bottom } = viewport.getBoundingClientRect();
      const start = screenToCanvasPoint(left + VIEWPORT_INSET.side, top + VIEWPORT_INSET.top);
      const end = screenToCanvasPoint(right - VIEWPORT_INSET.side, bottom - VIEWPORT_INSET.bottom);
      return { x: start.x, y: start.y, w: end.x - start.x, h: end.y - start.y };
    }, [screenToCanvasPoint]);

    const revealItem = useCallback((itemId: string) => {
      // 等新卡片写入画布后再判断
      setTimeout(() => {
        const item = groupRef.current?.items.find(entry => entry.id === itemId);
        const visible = getVisibleRect();
        if (!item || !visible) return;
        const { w, h } = getCanvasFootprint(item);
        const x = item.x ?? 0, y = item.y ?? 0;
        const isVisible = x >= visible.x && y >= visible.y && x + w <= visible.x + visible.w && y + h <= visible.y + visible.h;
        if (!isVisible) focusItemOnCanvas(itemId);
      }, 40);
    }, [focusItemOnCanvas, getVisibleRect]);

    return {
        getVisibleRect,
        revealItem,
    };
}
