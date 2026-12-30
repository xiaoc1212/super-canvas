import React from 'react';
import { getDefaultCardSize } from '../../boardLayout';
import { ItemType } from '../../types';
import { ItemCard } from '../ItemCard';

export interface RenderGhostCardOptions {
    ghostPathElRef: React.RefObject<SVGPathElement>;
    ghostDrag: { type: ItemType; x: number; y: number; startX: number; startY: number; };
    ghostCardWrapperRef: React.RefObject<HTMLDivElement>;
    canvasScaleRef: React.MutableRefObject<number>;
}

export function renderGhostCard({ ghostPathElRef, ghostDrag, ghostCardWrapperRef, canvasScaleRef }: RenderGhostCardOptions) {
    return (
        <>
          <svg className="fixed left-0 top-0 w-screen h-screen pointer-events-none z-[9998] text-primary">
            <defs>
              <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
              </marker>
            </defs>
            <path
              ref={ghostPathElRef}
              d={`M ${ghostDrag.startX} ${ghostDrag.startY} C ${ghostDrag.startX + Math.max(Math.abs(ghostDrag.x - ghostDrag.startX) * 0.5, 50)} ${ghostDrag.startY}, ${ghostDrag.x - Math.max(Math.abs(ghostDrag.x - ghostDrag.startX) * 0.5, 50)} ${ghostDrag.y}, ${ghostDrag.x} ${ghostDrag.y}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeDasharray="8 6"
              markerEnd="url(#arrowhead)"
            />
          </svg>
          <div ref={ghostCardWrapperRef} className="fixed pointer-events-none z-[9999] -translate-x-1/2 -translate-y-1/2" style={{ left: ghostDrag.x, top: ghostDrag.y }}>
            <div
              id="ghost-drag-card"
              style={{
                opacity: 0.95,
                transform: `scale(${canvasScaleRef.current})`,
                transformOrigin: 'center center',
              }}
            >
              <ItemCard
                item={{
                  id: 'ghost',
                  type: ghostDrag.type || 'todo',
                  label: ghostDrag.type === 'mindmap' ? '中心主题' : '',
                  value: '',
                  x: 0,
                  y: 0,
                  isNew: true,
                  width: getDefaultCardSize(ghostDrag.type || 'todo').w,
                  height: getDefaultCardSize(ghostDrag.type || 'todo').h,
                }}
                onCopy={() => {}}
                onDelete={() => {}}
                onUpdate={() => {}}
                isGridView={false}
                isCanvasView={true}
              />
            </div>
          </div>
        </>
    );
}
