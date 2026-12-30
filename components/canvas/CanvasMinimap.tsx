import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useMotionValueEvent, MotionValue } from 'motion/react';
import { SecretItem as Card, DrawingShape, DrawingStroke } from '../../types';
import { getCanvasFootprintForFit } from './useCameraControls';
import { getStrokeMinimapFingerprint } from './strokeGeometry';

interface CanvasMinimapProps {
  items: Card[];
  shapes?: DrawingShape[];
  strokes?: DrawingStroke[];
  cameraX: MotionValue<number>;
  cameraY: MotionValue<number>;
  canvasScaleMV: MotionValue<number>;
  setCameraTransform: (x: number, y: number, scale?: number) => { x: number; y: number };
  containerRef: React.RefObject<HTMLDivElement>;
  collapsed?: boolean;
}

type MinimapRect = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'card' | 'shape' | 'stroke';
};

export const CanvasMinimap: React.FC<CanvasMinimapProps> = React.memo(({
  items,
  shapes = [],
  strokes = [],
  cameraX,
  cameraY,
  canvasScaleMV,
  setCameraTransform,
  containerRef,
  collapsed = false,
}) => {
  const minimapSize = 124;
  
  const [drawnItems, setDrawnItems] = useState<MinimapRect[]>([]);
  
  const isDraggingRef = useRef(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const viewRectElRef = useRef<HTMLDivElement>(null);
  const updateFrameRef = useRef<number | null>(null);
  const itemRectsRef = useRef<MinimapRect[]>([]);
  const metricsRef = useRef({
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    viewRect: { x: 0, y: 0, w: minimapSize, h: minimapSize },
    lastFingerprint: '',
  });

  // 用指纹判断 items / shapes / strokes 是否真正变化，避免引用变化导致的无效重建
  const itemsFingerprint = useMemo(() => {
    const cardsPart = items.map(it => `${it.id}:${it.x || 0}:${it.y || 0}:${it.width || 0}:${it.height || 0}`).join('|');
    const shapesPart = shapes.map(s => `${s.id}:${s.startX}:${s.startY}:${s.endX}:${s.endY}`).join('|');
    const strokesPart = getStrokeMinimapFingerprint(strokes);
    return `${cardsPart}#${shapesPart}#${strokesPart}`;
  }, [items, shapes, strokes]);

  const rebuildItemRects = () => {
    const cardRects: MinimapRect[] = items.map(item => {
      const { w, h } = getCanvasFootprintForFit(item);
      return {
        id: item.id,
        x: item.x || 0,
        y: item.y || 0,
        w,
        h,
        kind: 'card',
      };
    });

    const shapeRects: MinimapRect[] = shapes.map(s => ({
      id: `shape-${s.id}`,
      x: Math.min(s.startX, s.endX),
      y: Math.min(s.startY, s.endY),
      w: Math.max(Math.abs(s.endX - s.startX), 16),
      h: Math.max(Math.abs(s.endY - s.startY), 16),
      kind: 'shape',
    }));

    const strokeRects: MinimapRect[] = [];
    for (const st of strokes) {
      if (!st.points || st.points.length === 0) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const pt of st.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      if (Number.isFinite(minX)) {
        strokeRects.push({
          id: `stroke-${st.id}`,
          x: minX,
          y: minY,
          w: Math.max(maxX - minX, 12),
          h: Math.max(maxY - minY, 12),
          kind: 'stroke',
        });
      }
    }

    itemRectsRef.current = [...cardRects, ...shapeRects, ...strokeRects];
  };

  const updateViewRect = (forceRebuildItems = false) => {
    const cx = cameraX.get();
    const cy = cameraY.get();
    const scale = canvasScaleMV.get();
    const container = containerRef.current;
    
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const vwCanvas = width / scale;
    const vhCanvas = height / scale;
    const vxCanvas = -cx / scale;
    const vyCanvas = -cy / scale;
    
    // 动态计算内容的边界
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;

    itemRectsRef.current.forEach(item => {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.w);
      maxY = Math.max(maxY, item.y + item.h);
    });

    // 包含当前视窗
    minX = Math.min(minX, vxCanvas);
    minY = Math.min(minY, vyCanvas);
    maxX = Math.max(maxX, vxCanvas + vwCanvas);
    maxY = Math.max(maxY, vyCanvas + vhCanvas);

    if (minX === Infinity) {
      minX = 0; minY = 0; maxX = 1000; maxY = 1000;
    }

    const paddingX = Math.max((maxX - minX) * 0.1, 200);
    const paddingY = Math.max((maxY - minY) * 0.1, 200);
    
    const finalMinX = minX - paddingX;
    const finalMaxX = maxX + paddingX;
    const finalMinY = minY - paddingY;
    const finalMaxY = maxY + paddingY;

    const contentW = finalMaxX - finalMinX;
    const contentH = finalMaxY - finalMinY;
    const contentSize = Math.max(contentW, contentH);
    const minimapScale = minimapSize / contentSize;
    
    // 居中偏移
    const offsetX = finalMinX - (contentSize - contentW) / 2;
    const offsetY = finalMinY - (contentSize - contentH) / 2;

    const nextViewRect = {
      x: (vxCanvas - offsetX) * minimapScale,
      y: (vyCanvas - offsetY) * minimapScale,
      w: Math.max(vwCanvas * minimapScale, 4),
      h: Math.max(vhCanvas * minimapScale, 4),
    };

    const prevMetrics = metricsRef.current;
    const boundsChanged =
      forceRebuildItems ||
      prevMetrics.lastFingerprint !== itemsFingerprint ||
      Math.abs(prevMetrics.offsetX - offsetX) > 0.5 ||
      Math.abs(prevMetrics.offsetY - offsetY) > 0.5 ||
      Math.abs(prevMetrics.scale - minimapScale) > 1e-6;

    metricsRef.current = {
      offsetX,
      offsetY,
      scale: minimapScale,
      viewRect: nextViewRect,
      lastFingerprint: itemsFingerprint,
    };

    if (viewRectElRef.current) {
      viewRectElRef.current.style.left = `${nextViewRect.x}px`;
      viewRectElRef.current.style.top = `${nextViewRect.y}px`;
      viewRectElRef.current.style.width = `${nextViewRect.w}px`;
      viewRectElRef.current.style.height = `${nextViewRect.h}px`;
    }

    if (boundsChanged) {
      const nextDrawnItems: MinimapRect[] = itemRectsRef.current.map(item => ({
        id: item.id,
        x: (item.x - offsetX) * minimapScale,
        y: (item.y - offsetY) * minimapScale,
        w: Math.max(item.w * minimapScale, item.kind === 'card' ? 4 : 3),
        h: Math.max(item.h * minimapScale, item.kind === 'card' ? 4 : 3),
        kind: item.kind,
      }));
      setDrawnItems(nextDrawnItems);
    }
  };

  const scheduleUpdateViewRect = () => {
    if (collapsed) return;
    if (updateFrameRef.current !== null) return;
    updateFrameRef.current = requestAnimationFrame(() => {
      updateFrameRef.current = null;
      updateViewRect();
    });
  };

  useMotionValueEvent(cameraX, "change", () => { if (!collapsed && !isDraggingRef.current) scheduleUpdateViewRect() });
  useMotionValueEvent(cameraY, "change", () => { if (!collapsed && !isDraggingRef.current) scheduleUpdateViewRect() });
  useMotionValueEvent(canvasScaleMV, "change", () => { if (!collapsed && !isDraggingRef.current) scheduleUpdateViewRect() });

  // 依赖项包含 items / shapes / strokes 这样增删元素也能更新边界
  useEffect(() => {
    if (collapsed) return;
    rebuildItemRects();
    updateViewRect(true);
    const handleResize = () => scheduleUpdateViewRect();
    window.addEventListener('resize', handleResize);
    let resizeObserver: ResizeObserver | null = null;
    if (containerRef.current && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) resizeObserver.disconnect();
      if (updateFrameRef.current !== null) {
        cancelAnimationFrame(updateFrameRef.current);
        updateFrameRef.current = null;
      }
    };
  }, [itemsFingerprint, collapsed]);

  const updateCameraFromMinimap = (mapX: number, mapY: number) => {
    const mainScale = canvasScaleMV.get();
    const { offsetX, offsetY, scale } = metricsRef.current;
    
    // mapX, mapY 对应的是视口框的左上角在小地图上的坐标
    const vxCanvas = offsetX + (mapX / scale);
    const vyCanvas = offsetY + (mapY / scale);
    
    const newCx = -vxCanvas * mainScale;
    const newCy = -vyCanvas * mainScale;
    
    setCameraTransform(newCx, newCy, mainScale);
    // 自己拖动时也需要更新一下 viewRect 位置让它跟手
    updateViewRect();
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!mapRef.current) return;
    
    isDraggingRef.current = true;
    
    const rect = mapRef.current.getBoundingClientRect();
    const mouseMapX = e.clientX - rect.left;
    const mouseMapY = e.clientY - rect.top;
    
    const { viewRect } = metricsRef.current;
    const isInViewRect = 
      mouseMapX >= viewRect.x && 
      mouseMapX <= viewRect.x + viewRect.w &&
      mouseMapY >= viewRect.y &&
      mouseMapY <= viewRect.y + viewRect.h;
      
    let grabOffsetX = 0;
    let grabOffsetY = 0;
    
    if (isInViewRect) {
      grabOffsetX = mouseMapX - viewRect.x;
      grabOffsetY = mouseMapY - viewRect.y;
    } else {
      grabOffsetX = viewRect.w / 2;
      grabOffsetY = viewRect.h / 2;
      updateCameraFromMinimap(mouseMapX - grabOffsetX, mouseMapY - grabOffsetY);
    }
    
    const handlePointerMove = (ev: PointerEvent) => {
      const currentMouseMapX = ev.clientX - rect.left;
      const currentMouseMapY = ev.clientY - rect.top;
      
      const newViewX = currentMouseMapX - grabOffsetX;
      const newViewY = currentMouseMapY - grabOffsetY;
      
      updateCameraFromMinimap(newViewX, newViewY);
    };

    const handlePointerUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  if (collapsed) return null;

  return (
    <div 
      className="toolbar-container canvas-map absolute z-40 cursor-pointer overflow-hidden pointer-events-auto"
      style={{ width: minimapSize, height: minimapSize, right: '12px', bottom: '66px' }}
      onPointerDown={handlePointerDown}
      ref={mapRef}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <div className="relative w-full h-full">
        {drawnItems.map(item => (
          <div 
            key={item.id}
            className={
              item.kind === 'card'
                ? 'absolute bg-muted-foreground/45 rounded-xs pointer-events-none'
                : 'absolute border border-amber-500/60 bg-amber-500/25 rounded-xs pointer-events-none'
            }
            style={{
              left: item.x,
              top: item.y,
              width: item.w,
              height: item.h
            }}
          />
        ))}
        <div
          ref={viewRectElRef}
          className="absolute rounded-md border border-primary bg-primary/10 pointer-events-none"
          style={{
            left: metricsRef.current.viewRect.x,
            top: metricsRef.current.viewRect.y,
            width: metricsRef.current.viewRect.w,
            height: metricsRef.current.viewRect.h
          }}
        />
      </div>
    </div>
  );
});
