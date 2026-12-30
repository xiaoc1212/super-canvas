import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { motion, useMotionValue } from 'motion/react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { CANVAS_SIZE, type Rect } from '../../boardLayout';
import type { CanvasFrame } from '../../types';
import { getDisplayedFrameBounds } from '../../utils/canvasFrames';
import {
  publishGroupDragDelta,
  registerFrameElement,
  subscribeFrameDragFollower,
  unregisterFrameElement,
} from './canvasPerfStore';

interface MultiDragContext {
  cardIds: Set<string>;
  frameIds: Set<string>;
  bounds: Rect;
}

interface Props {
  frame: CanvasFrame;
  bounds: Rect;
  selected: boolean;
  showSelectionRing?: boolean;
  isMultiSelected?: boolean;
  renaming: boolean;
  snap: boolean;
  getScale: () => number;
  getMultiDragContext?: () => MultiDragContext | null;
  onSelect: (additive?: boolean) => void;
  onToggle: () => void;
  onRename: (title?: string) => void;
  onMove: (dx: number, dy: number) => void;
  onMoveSelection?: (dx: number, dy: number) => void;
}

export const CanvasFrameView = React.memo(function CanvasFrameView({
  frame, bounds, selected, showSelectionRing = true, isMultiSelected = false, renaming, snap, getScale,
  getMultiDragContext, onSelect, onToggle, onRename, onMove, onMoveSelection,
}: Props) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const article = useRef<HTMLElement>(null);
  const drag = useRef<{
    id: number;
    fromX: number;
    fromY: number;
    members: Set<string>;
    frameIds: Set<string>;
    dragBounds: Rect;
    isMultiDrag: boolean;
    moved: boolean;
    scale: number;
    raf: number;
    dx: number;
    dy: number;
  } | null>(null);
  const displayed = getDisplayedFrameBounds(bounds, frame.collapsed);

  useLayoutEffect(() => {
    x.set(0);
    y.set(0);
  }, [bounds.x, bounds.y, x, y]);

  useEffect(() => {
    const el = article.current;
    registerFrameElement(frame.id, el);
    return () => unregisterFrameElement(frame.id, el);
  }, [frame.id]);

  useEffect(() => subscribeFrameDragFollower(frame.id, (dx, dy) => {
    x.set(dx);
    y.set(dy);
  }), [frame.id, x, y]);

  useEffect(() => () => {
    if (drag.current) {
      cancelAnimationFrame(drag.current.raf);
      delete document.body.dataset.cardDragging;
      publishGroupDragDelta(frame.id, drag.current.members, 0, 0, drag.current.frameIds);
    }
  }, [frame.id]);

  const preview = (current: NonNullable<typeof drag.current>) => {
    x.set(current.dx);
    y.set(current.dy);
    publishGroupDragDelta(frame.id, current.members, current.dx, current.dy, current.frameIds);
  };

  const updateOffset = (event: React.PointerEvent, current: NonNullable<typeof drag.current>) => {
    const dx = (event.clientX - current.fromX) / current.scale;
    const dy = (event.clientY - current.fromY) / current.scale;
    if (!current.moved && Math.hypot(event.clientX - current.fromX, event.clientY - current.fromY) < 4) return;
    current.moved = true;
    const limit = current.dragBounds;
    current.dx = Math.max(-limit.x, Math.min(Math.max(0, CANVAS_SIZE - limit.x - limit.w), dx));
    current.dy = Math.max(-limit.y, Math.min(Math.max(0, CANVAS_SIZE - limit.y - limit.h), dy));
  };

  const finish = (event: React.PointerEvent, cancelled = false) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    cancelAnimationFrame(current.raf);
    article.current?.removeAttribute('data-dragging');
    delete document.body.dataset.cardDragging;
    if (cancelled || !current.moved) {
      current.dx = 0;
      current.dy = 0;
      preview(current);
      if (!cancelled && !current.moved && current.isMultiDrag) {
        onSelect(false);
      }
      return;
    }
    updateOffset(event, current);
    current.dx = Math.round(current.dx);
    current.dy = Math.round(current.dy);
    preview(current);
    if (current.dx || current.dy) {
      if (current.isMultiDrag && onMoveSelection) onMoveSelection(current.dx, current.dy);
      else onMove(current.dx, current.dy);
    }
  };

  return (
    <motion.article
      ref={article}
      aria-label={frame.title}
      data-canvas-frame={frame.id}
      data-canvas-frame-collapsed={frame.collapsed || undefined}
      className={`pointer-events-none absolute z-[3] select-none rounded-lg border ${
        selected
          ? (showSelectionRing ? 'border-primary ring-1 ring-primary' : 'border-primary/70')
          : 'border-input'
      } ${frame.collapsed ? 'bg-card shadow-sm' : 'bg-card/45'}`}
      style={{ left: displayed.x, top: displayed.y, width: displayed.w, height: displayed.h, x, y }}
    >
      <header
        data-canvas-frame-handle=""
        title="拖拽移动 · 双击卷起/展开"
        className={`pointer-events-auto flex h-[36px] items-center rounded-t-lg px-1.5 ${frame.collapsed ? 'rounded-b-lg' : ''}`}
        onDoubleClick={event => {
          if (renaming || (event.target as Element).closest('button,input')) return;
          event.stopPropagation();
          onToggle();
        }}
        onPointerDown={event => {
          if (event.button !== 0 || document.body.dataset.spacePanning === 'true') return;
          event.stopPropagation();
          if (renaming || (event.target as Element).closest('button,input')) return;
          const isMultiModifier = event.shiftKey || event.ctrlKey || event.metaKey;
          if (isMultiModifier) {
            onSelect(true);
            return;
          }
          const multiCtx = isMultiSelected && getMultiDragContext ? getMultiDragContext() : null;
          if (!multiCtx) {
            onSelect(false);
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            id: event.pointerId,
            fromX: event.clientX,
            fromY: event.clientY,
            members: multiCtx ? multiCtx.cardIds : new Set(frame.cardIds),
            frameIds: multiCtx ? multiCtx.frameIds : new Set([frame.id]),
            dragBounds: multiCtx ? multiCtx.bounds : bounds,
            isMultiDrag: Boolean(multiCtx),
            moved: false,
            scale: getScale(),
            raf: 0,
            dx: 0,
            dy: 0,
          };
        }}
        onPointerMove={event => {
          const current = drag.current;
          if (!current || current.id !== event.pointerId) return;
          event.stopPropagation();
          updateOffset(event, current);
          if (!current.moved && !article.current?.hasAttribute('data-dragging')) return;
          article.current?.setAttribute('data-dragging', 'true');
          document.body.dataset.cardDragging = 'true';
          if (current.raf) return;
          current.raf = requestAnimationFrame(() => {
            current.raf = 0;
            preview(current);
          });
        }}
        onPointerUp={event => finish(event)}
        onPointerCancel={event => finish(event, true)}
        onLostPointerCapture={event => finish(event, true)}
      >
        <button
          type="button"
          className="flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-accent"
          aria-label={frame.collapsed ? '展开分组' : '折叠分组'}
          aria-expanded={!frame.collapsed}
          onClick={onToggle}
        >
          {frame.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>
        {renaming ? (
          <input
            aria-label="分组名称"
            autoFocus
            defaultValue={frame.title}
            className="min-w-0 flex-1 rounded-md border border-primary/50 bg-background px-1.5 py-0.5 text-sm"
            onFocus={event => event.currentTarget.select()}
            onBlur={event => onRename(event.currentTarget.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') {
                event.currentTarget.value = frame.title;
                event.currentTarget.blur();
              }
            }}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate px-1.5 text-sm font-medium" title={frame.title}>{frame.title}</span>
        )}
        <span className="shrink-0 px-2 text-xs tabular-nums text-muted-foreground">{frame.cardIds.length}</span>
      </header>
    </motion.article>
  );
});
