import React, { useCallback, useEffect } from 'react';

export interface UseSnapGuidesOptions {
    snapGuideLineRefs: React.RefObject<SVGLineElement[]>;
    selectionBoxElRef: React.RefObject<HTMLDivElement>;
    guideVElRef: React.RefObject<HTMLDivElement>;
    guideHElRef: React.RefObject<HTMLDivElement>;
}

export function useSnapGuides({ snapGuideLineRefs, selectionBoxElRef, guideVElRef, guideHElRef }: UseSnapGuidesOptions) {
    useEffect(() => {
      const handler = (e: Event) => {
        const guides = (((e as CustomEvent).detail || []) as { x1: number; y1: number; x2: number; y2: number }[]).slice(0, 2);
        snapGuideLineRefs.current.forEach((line, index) => {
          if (!line) return;
          const guide = guides[index];
          if (!guide) {
            line.style.display = 'none';
            return;
          }
          line.setAttribute('x1', String(guide.x1));
          line.setAttribute('y1', String(guide.y1));
          line.setAttribute('x2', String(guide.x2));
          line.setAttribute('y2', String(guide.y2));
          line.style.display = 'block';
        });
      };
      window.addEventListener('snap-guides', handler);
      return () => window.removeEventListener('snap-guides', handler);
    }, []);

    const updateSelectionBoxStyle = useCallback((box: { startX: number, startY: number, endX: number, endY: number } | null) => {
      const el = selectionBoxElRef.current;
      if (!el) return;
      if (!box) {
        el.style.display = 'none';
      } else {
        el.style.display = 'block';
        el.style.transform = `translate3d(${Math.min(box.startX, box.endX)}px, ${Math.min(box.startY, box.endY)}px, 0)`;
        el.style.width = `${Math.abs(box.endX - box.startX)}px`;
        el.style.height = `${Math.abs(box.endY - box.startY)}px`;
      }
    }, []);

    const setGuidesManually = useCallback((newGuides: { type: 'h' | 'v', pos: number }[]) => {
      let hasV = false;
      let hasH = false;
      newGuides.forEach(g => {
        if (g.type === 'v') {
          hasV = true;
          if (guideVElRef.current) {
            guideVElRef.current.style.display = 'block';
            guideVElRef.current.style.left = `${g.pos}px`;
          }
        }
        if (g.type === 'h') {
          hasH = true;
          if (guideHElRef.current) {
            guideHElRef.current.style.display = 'block';
            guideHElRef.current.style.top = `${g.pos}px`;
          }
        }
      });
      if (!hasV && guideVElRef.current) guideVElRef.current.style.display = 'none';
      if (!hasH && guideHElRef.current) guideHElRef.current.style.display = 'none';
    }, []);

    return {
        updateSelectionBoxStyle,
        setGuidesManually,
    };
}
