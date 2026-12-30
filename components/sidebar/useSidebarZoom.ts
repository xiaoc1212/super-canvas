import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { applyWheel, clampZoom } from './sidebarZoom';

const ZOOM_KEY = 'supercanvas-sidebar-zoom';
const HINT_MS = 2000;

function readZoom(): number {
  try { return clampZoom(Number(localStorage.getItem(ZOOM_KEY) ?? 1)); } catch { return 1; }
}

/** 鼠标在左侧时，Ctrl+滚轮调整文字大小；不影响右侧画板 */
export function useSidebarZoom(sidebarRef: React.RefObject<HTMLElement | null>, scrollRef: React.RefObject<HTMLElement | null>) {
  const [zoom, setZoom] = useState(readZoom);
  const [isHintVisible, setIsHintVisible] = useState(false);
  const zoomRef = useRef(zoom);
  const anchorRef = useRef<{ row: Element; top: number } | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const changeZoom = useCallback((next: number) => {
    zoomRef.current = next;
    setZoom(next);
    setIsHintVisible(true);
    clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setIsHintVisible(false), HINT_MS);
    try { localStorage.setItem(ZOOM_KEY, String(next)); } catch { /* 存储不可用时只在本次生效 */ }
  }, []);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    let pending = 0;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const result = applyWheel(zoomRef.current, pending, event.deltaY);
      pending = result.pending;
      if (result.pending !== 0) return;
      const row = (event.target as Element).closest('[data-row-key]');
      anchorRef.current = row && { row, top: row.getBoundingClientRect().top };
      changeZoom(result.zoom);
    };
    sidebar.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      sidebar.removeEventListener('wheel', onWheel);
      clearTimeout(hintTimerRef.current);
    };
  }, [sidebarRef, changeZoom]);

  // 缩放后，鼠标指着的那一行留在原位
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (anchor && scrollRef.current) scrollRef.current.scrollTop += (anchor.row.getBoundingClientRect().top - anchor.top) / zoom;
  }, [zoom, scrollRef]);

  return { zoom, isHintVisible, resetZoom: () => changeZoom(1) };
}
