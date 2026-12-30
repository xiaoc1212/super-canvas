import { useCallback, useRef, useState } from 'react';
import { ItemType } from '../../../types';

export interface UseGhostDragOptions {

}

export function useGhostDrag({  }: UseGhostDragOptions) {
    const [ghostDrag, setGhostDrag] = useState<{ type: ItemType; x: number; y: number; startX: number; startY: number } | null>(null);
    const ghostDragTypeRef = useRef<ItemType | null>(null);
    const ghostDragStartRef = useRef<{ x: number; y: number } | null>(null);
    const ghostCardWrapperRef = useRef<HTMLDivElement>(null);
    const ghostPathElRef = useRef<SVGPathElement>(null);

    const updateGhostDragDOM = useCallback((cx: number, cy: number) => {
      if (ghostCardWrapperRef.current) {
        ghostCardWrapperRef.current.style.left = `${cx}px`;
        ghostCardWrapperRef.current.style.top = `${cy}px`;
      }
      if (ghostPathElRef.current && ghostDragStartRef.current) {
        const sx = ghostDragStartRef.current.x;
        const sy = ghostDragStartRef.current.y;
        const offset = Math.max(Math.abs(cx - sx) * 0.5, 50);
        ghostPathElRef.current.setAttribute(
          'd',
          `M ${sx} ${sy} C ${sx + offset} ${sy}, ${cx - offset} ${cy}, ${cx} ${cy}`
        );
      }
    }, []);

    return {
      ghostDragTypeRef, ghostDragStartRef, setGhostDrag, updateGhostDragDOM, ghostDrag, ghostPathElRef,
      ghostCardWrapperRef,
    };
}
