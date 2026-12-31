import React, { useEffect, useRef, useState } from 'react';
import type { ItemType } from '../../types';
import {
  TEXT_WIDTH_DRAG_THRESHOLD_PX,
  computePlacementGeometry,
  getCreationToolName,
} from './placementUtils';

interface PlacementOverlayProps {
  type: ItemType;
  snapMode: boolean;
  cameraXRef: React.MutableRefObject<number>;
  cameraYRef: React.MutableRefObject<number>;
  canvasScaleRef: React.MutableRefObject<number>;
  spaceHeldRef: React.MutableRefObject<boolean>;
  toCanvas: (clientX: number, clientY: number) => { x: number; y: number };
  onCommit: (
    geometry: { x: number; y: number; width: number; height: number },
    shiftKey: boolean
  ) => void;
  onCaptionWidthDragChange: (active: boolean) => void;
}

/**
 * 画布内点击落位覆盖层（位于卡片与手绘层之上、小地图与底部工具栏之下）：
 * - 拦截左键点击用于放置对象，避免触发底层卡片拖拽或框选
 * - 「文字」额外支持按住水平拖动拉出虚线框定宽
 * - 滚轮缩放、空格+拖动、中键拖动与右键拖动直接冒泡给画布容器，导航零中断
 */
export function PlacementOverlay({
  type,
  snapMode,
  cameraXRef,
  cameraYRef,
  canvasScaleRef,
  spaceHeldRef,
  toCanvas,
  onCommit,
  onCaptionWidthDragChange,
}: PlacementOverlayProps) {
  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    canvasPoint: { x: number; y: number };
  } | null>(null);
  const [captionDragBox, setCaptionDragBox] = useState<React.CSSProperties | null>(null);

  useEffect(() => {
    dragStartRef.current = null;
    setCaptionDragBox(null);
    onCaptionWidthDragChange(false);
  }, [type, onCaptionWidthDragChange]);

  const hintText =
    type === 'caption'
      ? '点击画布输入文字，拖动指定宽度 · Esc 取消'
      : `点击画布放置「${getCreationToolName(type)}」 · Shift 连续放置 · Esc 取消`;

  return (
    <div
      className={`absolute inset-0 z-[35] touch-none select-none ${type === 'caption' ? 'cursor-text' : 'cursor-default'}`}
      data-object-placement={type}
      data-text-placement={type === 'caption' ? '' : undefined}
      onMouseDown={e => {
        // 中键、右键、空格平移时放行给外层画布处理；仅拦截普通左键避免底层框选
        if (e.button === 0 && !spaceHeldRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary || spaceHeldRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStartRef.current = {
          clientX: e.clientX,
          clientY: e.clientY,
          canvasPoint: toCanvas(e.clientX, e.clientY),
        };
      }}
      onPointerMove={e => {
        const start = dragStartRef.current;
        if (!start || !e.isPrimary || type !== 'caption') return;
        const scale = canvasScaleRef.current || 1;
        if (Math.abs(e.clientX - start.clientX) <= TEXT_WIDTH_DRAG_THRESHOLD_PX) {
          if (captionDragBox) {
            setCaptionDragBox(null);
            onCaptionWidthDragChange(false);
          }
          return;
        }
        onCaptionWidthDragChange(true);
        const geo = computePlacementGeometry({
          type: 'caption',
          canvasPoint: toCanvas(e.clientX, e.clientY),
          captionDragStartCanvas: start.canvasPoint,
          snapMode,
          scale,
        });
        setCaptionDragBox({
          left: cameraXRef.current + geo.x * scale,
          top: cameraYRef.current + geo.y * scale,
          width: geo.width * scale,
          height: geo.height * scale,
        });
      }}
      onPointerCancel={() => {
        dragStartRef.current = null;
        setCaptionDragBox(null);
        onCaptionWidthDragChange(false);
      }}
      onPointerUp={e => {
        const start = dragStartRef.current;
        if (!start || !e.isPrimary || e.button !== 0) return;
        dragStartRef.current = null;
        setCaptionDragBox(null);
        onCaptionWidthDragChange(false);

        const scale = canvasScaleRef.current || 1;
        const isCaptionWidthDrag =
          type === 'caption' &&
          Math.abs(e.clientX - start.clientX) > TEXT_WIDTH_DRAG_THRESHOLD_PX;
        const canvasPoint =
          type === 'caption'
            ? (isCaptionWidthDrag ? toCanvas(e.clientX, e.clientY) : start.canvasPoint)
            : toCanvas(e.clientX, e.clientY);

        const geometry = computePlacementGeometry({
          type,
          canvasPoint,
          captionDragStartCanvas: isCaptionWidthDrag ? start.canvasPoint : null,
          snapMode,
          scale,
        });
        onCommit(geometry, e.shiftKey);
      }}
    >
      {captionDragBox && (
        <div
          className="pointer-events-none absolute rounded-md border border-dashed border-primary bg-primary/10"
          style={captionDragBox}
        />
      )}
      <div
        className="panel pointer-events-none absolute left-1/2 -translate-x-1/2 px-3 py-1.5 text-list text-foreground shadow-sm"
        style={{ top: 'calc(var(--desk-top, 18px) + 14px)' }}
      >
        {hintText}
      </div>
    </div>
  );
}
