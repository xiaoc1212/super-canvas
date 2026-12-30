import React, { useRef, useState } from 'react';
import { CANVAS_SIZE, getDefaultCardSize, snapToGrid } from '../../boardLayout';
import { executeAction, type BoardActionContext } from '../../store/boardActions';

type Point = { x: number; y: number };
type Props = {
  context: BoardActionContext;
  toCanvas: (x: number, y: number) => Point;
  scale: number;
  finish: (id?: string) => void;
};

/** A single placement gesture creates editable text at its top left, even over artwork. */
export function TextPlacement({ context, toCanvas, scale, finish }: Props) {
  const start = useRef<Point | null>(null);
  const [box, setBox] = useState<React.CSSProperties>();
  const size = getDefaultCardSize('caption');
  return <div className="absolute inset-0 z-40 cursor-text touch-none" data-text-placement=""
    onPointerDown={e => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, y: e.clientY };
    }}
    onPointerMove={e => {
      const p = start.current;
      if (!p || !e.isPrimary) return;
      const r = e.currentTarget.getBoundingClientRect();
      setBox({
        left: Math.min(p.x, e.clientX) - r.left,
        top: p.y - r.top,
        width: Math.max(64 * scale, Math.abs(p.x - e.clientX)),
        height: size.h * scale,
      });
    }}
    onPointerCancel={() => finish()}
    onPointerUp={e => {
      const p = start.current;
      if (!p || !e.isPrimary || e.button !== 0) return;
      const drag = Math.abs(p.x - e.clientX) > 5;
      const point = toCanvas(drag ? Math.min(p.x, e.clientX) : p.x, p.y);
      const width = drag ? Math.min(CANVAS_SIZE, Math.max(64, Math.round(Math.abs(p.x - e.clientX) / scale))) : size.w;
      const round = context.getSnapMode() ? snapToGrid : Math.round;
      const x = Math.max(0, Math.min(CANVAS_SIZE - width, round(point.x)));
      const y = Math.max(0, Math.min(CANVAS_SIZE - size.h, round(point.y)));
      const result = executeAction({ type: 'create_card', cardType: 'caption', width, position: { x, y } }, context);
      finish(result.createdIds?.[0]);
    }}>
    {box && <div className="absolute border border-dashed border-primary bg-primary/10" style={box} />}
    <div className="panel pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 px-3 py-2 text-list">点击输入文字，拖动指定宽度　Esc 取消</div>
  </div>;
}
