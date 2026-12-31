import React from 'react';
import { CARD_FRAME_MARGIN_TOTAL, getDefaultCardSize } from '../../boardLayout';
import { ItemCard } from '../ItemCard';
import {
  type PlacementState,
  buildGhostArrowPath,
  shouldShowGhostArrow,
} from './placementUtils';

export interface RenderGhostCardOptions {
  ghostPathElRef: React.RefObject<SVGPathElement | null>;
  placement: PlacementState;
  ghostCardWrapperRef: React.RefObject<HTMLDivElement | null>;
  ghostCardInnerRef: React.RefObject<HTMLDivElement | null>;
  canvasScaleRef: React.MutableRefObject<number>;
  cardVisualGap?: number;
}

export function renderGhostCard({
  ghostPathElRef,
  placement,
  ghostCardWrapperRef,
  ghostCardInnerRef,
  canvasScaleRef,
  cardVisualGap = CARD_FRAME_MARGIN_TOTAL,
}: RenderGhostCardOptions) {
  if (placement.phase === 'pending') return null;

  const size = getDefaultCardSize(placement.type);
  const showArrow = shouldShowGhostArrow(placement);
  const initialArrowPath =
    showArrow && placement.origin && placement.pointer
      ? buildGhostArrowPath(placement.origin, placement.pointer)
      : '';
  const inset = `${cardVisualGap / 2}px`;

  return (
    <>
      {showArrow && (
        <svg className="fixed left-0 top-0 h-screen w-screen pointer-events-none z-[9998] text-primary">
          <defs>
            <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
              <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
            </marker>
          </defs>
          <path
            ref={ghostPathElRef}
            d={initialArrowPath}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray="8 6"
            markerEnd="url(#arrowhead)"
          />
        </svg>
      )}
      <div
        ref={ghostCardWrapperRef}
        aria-hidden="true"
        className="fixed left-0 top-0 pointer-events-none z-[9999]"
      >
        <div
          id="ghost-drag-card"
          ref={ghostCardInnerRef}
          style={{
            opacity: placement.phase === 'dragging' ? 0.88 : 0.76,
            transform: `scale(${canvasScaleRef.current || 1})`,
            transformOrigin: 'top left',
          }}
        >
          {placement.type === 'caption' ? (
            <div
              data-canvas-text=""
              data-tone="ink"
              className="canvas-text rounded-md border border-dashed border-primary/70 bg-primary/10"
              style={{
                width: `calc(${size.w}px - ${cardVisualGap}px)`,
                minHeight: `calc(${size.h}px - ${cardVisualGap}px)`,
                margin: inset,
                fontSize: 32,
                fontWeight: 750,
                textAlign: 'left',
              }}
            >
              <span className="opacity-55">输入文字</span>
            </div>
          ) : (
            <div className="rounded-[12px] outline-2 outline-dashed outline-primary/60 shadow-lg">
              <ItemCard
                item={{
                  id: 'ghost-preview',
                  type: placement.type,
                  label: placement.type === 'mindmap' ? '中心主题' : placement.type === 'board' ? '新建文件夹' : '',
                  value: placement.type === 'todo' ? '- [ ] ' : '',
                  x: 0,
                  y: 0,
                  isNew: false,
                  width: size.w,
                  height: placement.type === 'link' || placement.type === 'mindmap' ? undefined : size.h,
                }}
                onCopy={() => {}}
                onDelete={() => {}}
                onUpdate={() => {}}
                isGridView={false}
                isCanvasView={true}
                isSimplifiedLod={true}
                cardVisualGap={cardVisualGap}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
