import { MotionValue } from 'motion/react';
import React, { useCallback } from 'react';
import { getMindmapNodeSize, MINDMAP_MAX_MANUAL_WIDTH } from '../../boardLayout';
import { SecretItem as Card } from '../../types';
import { playThock } from '../../utils/audio';

export interface UseCardResizeOptions {
    setIsResizing: React.Dispatch<React.SetStateAction<boolean>>;
    item: any;
    containerRef: React.RefObject<HTMLDivElement>;
    x: MotionValue<any>;
    y: MotionValue<any>;
    canvasScaleRef: any;
    cardFrameMarginTotal: number;
    onUpdate: any;
    snapMode: any;
}

export function useCardResize({
  setIsResizing, item, containerRef, x, y, canvasScaleRef, cardFrameMarginTotal, onUpdate, snapMode,
}: UseCardResizeOptions) {
    type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

    // Resize handle
    const getResizeHandler = useCallback((direction: ResizeDirection) => (e: React.PointerEvent) => {
        e.stopPropagation();
        e.nativeEvent.stopPropagation();
        e.preventDefault();
        setIsResizing(true);
        playThock('down');

        const startMouseX = e.clientX;
        const startMouseY = e.clientY;
        const isMindmapResize = item.type === 'mindmap';
        const autoHeight = isMindmapResize || item.type === 'caption';
        const mindmapInitSize = isMindmapResize ? getMindmapNodeSize(item) : null;
        const startW = (isMindmapResize ? mindmapInitSize!.w : item.width) || (containerRef.current?.offsetWidth || 280);
        const startH = (isMindmapResize ? (containerRef.current?.offsetHeight || mindmapInitSize!.h) : item.height) || (containerRef.current?.offsetHeight || 200);
        const startItemX = x.get();
        const startItemY = y.get();

        // 图片卡片：获取图片原始宽高比，resize 时保持比例
        let aspectRatio = 0; // 0 = 不锁定
        if (item.type === 'image' && item.value) {
            const imgEl = containerRef.current?.querySelector('img[src]') as HTMLImageElement | null;
            if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
                aspectRatio = imgEl.naturalWidth / imgEl.naturalHeight;
            }
        }

        document.body.style.userSelect = 'none';
        document.body.style.cursor =
            (direction === 'nw' || direction === 'se') ? 'nwse-resize' :
                (direction === 'ne' || direction === 'sw') ? 'nesw-resize' :
                    (direction === 'n' || direction === 's') ? 'ns-resize' : 'ew-resize';
        document.body.dataset.canvasResizing = 'true';

        /**
         * 对图片卡片应用宽高比锁定：
         * - 角缩放 / 左右边缩放：以宽度为主，高度按比例计算
         * - 上下边缩放：以高度为主，宽度按比例计算
         */
        const applyAspectRatio = (
            tX: number, tY: number, tRight: number, tBottom: number
        ): { tX: number; tY: number; tRight: number; tBottom: number } => {
            if (aspectRatio <= 0) return { tX, tY, tRight, tBottom };

            const isVerticalOnly = (direction === 'n' || direction === 's');

            if (isVerticalOnly) {
                // 以高度为主，宽度按比例
                const newH = tBottom - tY;
                const newW = Math.round(newH * aspectRatio);
                // 宽度从右侧调整（保持左边不变）
                tRight = tX + newW;
            } else {
                // 角缩放或左右边缩放：以宽度为主，高度按比例
                const newW = tRight - tX;
                const newH = Math.round(newW / aspectRatio);
                if (direction.includes('n')) {
                    // 从上方调整：top 往上推
                    tY = tBottom - newH;
                } else {
                    // 从下方或角缩放：bottom 往下推
                    tBottom = tY + newH;
                }
            }
            return { tX, tY, tRight, tBottom };
        };

        const onMove = (ev: PointerEvent) => {
            const dx = (ev.clientX - startMouseX) / canvasScaleRef.current;
            const dy = (ev.clientY - startMouseY) / canvasScaleRef.current;

            let targetX = startItemX;
            let targetY = startItemY;
            let targetRight = startItemX + startW;
            let targetBottom = startItemY + startH;

            if (direction.includes('e')) targetRight = startItemX + startW + dx;
            if (direction.includes('w')) targetX = startItemX + dx;
            if (direction.includes('s')) targetBottom = startItemY + startH + dy;
            if (direction.includes('n')) targetY = startItemY + dy;

            // 图片卡片：在 clamp 前应用宽高比锁定
            const ar = applyAspectRatio(targetX, targetY, targetRight, targetBottom);
            targetX = ar.tX; targetY = ar.tY; targetRight = ar.tRight; targetBottom = ar.tBottom;

            const minW = item.type === 'caption' ? 64 : isMindmapResize ? 120 : 180;
            const maxW = isMindmapResize ? MINDMAP_MAX_MANUAL_WIDTH : Infinity;
            if (targetRight - targetX < minW) {
                if (direction.includes('e')) targetRight = targetX + minW;
                if (direction.includes('w')) targetX = targetRight - minW;
                // 重新锁定比例
                if (aspectRatio > 0) {
                    const r = applyAspectRatio(targetX, targetY, targetRight, targetBottom);
                    targetX = r.tX; targetY = r.tY; targetRight = r.tRight; targetBottom = r.tBottom;
                }
            }
            if (targetRight - targetX > maxW) {
                if (direction.includes('e')) targetRight = targetX + maxW;
                if (direction.includes('w')) targetX = targetRight - maxW;
            }
            if (!isMindmapResize && aspectRatio <= 0 && targetBottom - targetY < 100) {
                if (direction.includes('s')) targetBottom = targetY + 100;
                if (direction.includes('n')) targetY = targetBottom - 100;
            }

            const newW = targetRight - targetX;
            const newH = targetBottom - targetY;

            if (containerRef.current) {
                const inner = containerRef.current.firstElementChild as HTMLElement;
                if (inner) {
                    inner.style.width = Math.max(0, newW - cardFrameMarginTotal) + 'px';
                    if (!autoHeight) {
                        inner.style.height = Math.max(0, newH - cardFrameMarginTotal) + 'px';
                    }
                }
            }
            if (direction.includes('w')) x.set(targetX);
            if (!isMindmapResize && direction.includes('n')) y.set(targetY);
        };

        const onUp = (ev: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            playThock('up');

            const dx = (ev.clientX - startMouseX) / canvasScaleRef.current;
            const dy = (ev.clientY - startMouseY) / canvasScaleRef.current;

            let targetX = startItemX;
            let targetY = startItemY;
            let targetRight = startItemX + startW;
            let targetBottom = startItemY + startH;

            if (direction.includes('e')) targetRight = startItemX + startW + dx;
            if (direction.includes('w')) targetX = startItemX + dx;
            if (direction.includes('s')) targetBottom = startItemY + startH + dy;
            if (direction.includes('n')) targetY = startItemY + dy;

            // 图片卡片：应用宽高比锁定
            const ar = applyAspectRatio(targetX, targetY, targetRight, targetBottom);
            targetX = Math.round(ar.tX); targetY = Math.round(ar.tY); targetRight = Math.round(ar.tRight); targetBottom = Math.round(ar.tBottom);

            const minW = item.type === 'caption' ? 64 : isMindmapResize ? 120 : 180;
            const maxW = isMindmapResize ? MINDMAP_MAX_MANUAL_WIDTH : Infinity;
            if (targetRight - targetX < minW) {
                if (direction.includes('e')) targetRight = targetX + minW;
                if (direction.includes('w')) targetX = targetRight - minW;
                if (aspectRatio > 0) {
                    const r = applyAspectRatio(targetX, targetY, targetRight, targetBottom);
                    targetX = r.tX; targetY = r.tY; targetRight = r.tRight; targetBottom = r.tBottom;
                }
            }
            if (targetRight - targetX > maxW) {
                if (direction.includes('e')) targetRight = targetX + maxW;
                if (direction.includes('w')) targetX = targetRight - maxW;
            }
            if (!isMindmapResize && aspectRatio <= 0 && targetBottom - targetY < 100) {
                if (direction.includes('s')) targetBottom = targetY + 100;
                if (direction.includes('n')) targetY = targetBottom - 100;
            }

            const updates: Partial<Card> = item.type === 'caption' ? { width: targetRight - targetX } : isMindmapResize
                ? {
                    width: Math.max(120, Math.min(MINDMAP_MAX_MANUAL_WIDTH, targetRight - targetX)),
                    height: undefined,
                    mindmapManualWidth: true,
                }
                : {
                    width: Math.max(100, targetRight - targetX),
                    height: Math.max(40, targetBottom - targetY)
                };

            if (direction.includes('w')) updates.x = targetX;
            if (!isMindmapResize && direction.includes('n')) updates.y = targetY;

            onUpdate(updates);

            setIsResizing(false);
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
            delete document.body.dataset.canvasResizing;
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [item, snapMode, onUpdate, x, y, cardFrameMarginTotal]);

    return {
        getResizeHandler,
    };
}
