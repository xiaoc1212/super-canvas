import { MotionValue } from 'motion/react';
import React, { useCallback } from 'react';
import { CARD_COLLISION_GAP, type Rect, SNAP_SCREEN_PX, type SnapGuide, getMindmapNodeSize, resolveCardMovement, resolveCardSnap, resolveGroupMovement } from '../../boardLayout';
import { playThock } from '../../utils/audio';
import { type DragLayoutContext, clampValue, dispatchSnapGuides } from './DraggableItem';
import { clearDropTargetHitCache, clearFolderDropHover, clearMindmapReparentHover, getActiveDropTargetGroupId, getActiveMindmapDropTargetId, invalidateDropTargetHitCache, publishGroupDragDelta, updateFolderDropHover, updateMindmapReparentHover } from './canvasPerfStore';

export interface UseCardDragOptions {
    isSelected: any;
    onSelect: any;
    item: any;
    isDraggingRef: React.RefObject<boolean>;
    dragLayoutRef: React.RefObject<DragLayoutContext>;
    dragStartRef: React.RefObject<{ mx: number; my: number; ix: number; iy: number; }>;
    x: MotionValue<any>;
    y: MotionValue<any>;
    selectedIdsRef: any;
    selectedFrameIdsRef?: any;
    selectedShapeIdsRef?: any;
    selectedStrokeIdsRef?: any;
    canvasScaleRef: any;
    buildDragLayout: () => DragLayoutContext;
    activeGroupId: any;
    snapMode: any;
    noOverlap: any;
    onEdgeAutoPan: any;
    setIsDragging: React.Dispatch<React.SetStateAction<boolean>>;
    onDragStart: any;
    onMoveCardsToGroup: any;
    baseXRef: React.RefObject<any>;
    baseYRef: React.RefObject<any>;
    onDropMindmapNode: any;
    autoLayout: any;
    onUpdateMultiple: any;
    onUpdate: any;
    showSelectionOutline: any;
}

export function useCardDrag({
  isSelected, onSelect, item, isDraggingRef, dragLayoutRef, dragStartRef, x, y, selectedIdsRef,
  selectedFrameIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef,
  canvasScaleRef, buildDragLayout, activeGroupId, snapMode, noOverlap, onEdgeAutoPan, setIsDragging,
  onDragStart, onMoveCardsToGroup, baseXRef, baseYRef, onDropMindmapNode, autoLayout, onUpdateMultiple,
  onUpdate, showSelectionOutline,
}: UseCardDragOptions) {
    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        // 只允许左键且非 Space 平移模式时拖拽卡片，中键/右键/Space+左键交由画布平移
        if (e.button !== 0 || document.body.dataset.spacePanning === 'true') return;
        const target = e.target as HTMLElement;
        const interactiveAncestor = target.closest('input, textarea, button, a, select, label, [contenteditable="true"], [data-interactive="true"]');
        if (interactiveAncestor || target.isContentEditable) return;
        // Don't start drag if resizing
        if (target.closest('[data-resize-handle]')) return;

        const isMultiModifier = e.shiftKey || e.ctrlKey || e.metaKey;
        if (isMultiModifier) {
            const wasSelected = isSelected;
            onSelect(item.id, true);
            if (wasSelected) {
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
                return;
            }
        } else if (!isSelected) {
            onSelect(item.id, false);
        }
        e.stopPropagation();
        e.nativeEvent.stopPropagation();

        isDraggingRef.current = false;
        dragLayoutRef.current = null;
        dragStartRef.current = { mx: e.clientX, my: e.clientY, ix: x.get(), iy: y.get() };
        const lastPointer = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey };
        let dragRaf: number | null = null;
        let pointerChanged = false;
        let lastGuidesKey = '';

        const syncSnapGuides = (guides: SnapGuide[]) => {
            const nextKey = guides.length === 0
                ? ''
                : guides.map(g => `${g.x1},${g.y1},${g.x2},${g.y2}`).join('|');
            if (nextKey === lastGuidesKey) return;
            lastGuidesKey = nextKey;
            dispatchSnapGuides(guides);
        };

        dispatchSnapGuides([]);
        clearFolderDropHover();
        clearMindmapReparentHover();
        document.body.style.userSelect = 'none';
        playThock('down');

        const isMindmapChildDrag =
            item.type === 'mindmap' &&
            Boolean(item.parentId) &&
            selectedIdsRef.current.size <= 1 &&
            (selectedFrameIdsRef?.current?.size ?? 0) === 0 &&
            (selectedShapeIdsRef?.current?.size ?? 0) === 0 &&
            (selectedStrokeIdsRef?.current?.size ?? 0) === 0;

        const applyDragAtPointer = (clientX: number, clientY: number, altKey: boolean) => {
            if (!dragStartRef.current) return;
            const { mx, my, ix, iy } = dragStartRef.current;
            const dx = (clientX - mx) / canvasScaleRef.current;
            const dy = (clientY - my) / canvasScaleRef.current;

            const layout = dragLayoutRef.current || buildDragLayout();
            dragLayoutRef.current = layout;

            // 检测指针下方是否悬停在文件夹归档目标（画布子文件夹卡片 / 左侧目录树 / 顶栏面包屑）
            const hoveredFolderId = updateFolderDropHover(
                clientX,
                clientY,
                activeGroupId,
                layout.excludeDropGroupIds,
                layout.trackedIds.length
            );

            // 导图非根节点单拖时，探测下方是否有可挂靠的新父节点（自动排除自身及后代防循环）
            const hoveredMindmapParentId = !hoveredFolderId && isMindmapChildDrag
                ? updateMindmapReparentHover(clientX, clientY, layout.trackedIdSet)
                : null;
            if (hoveredFolderId && isMindmapChildDrag) {
                clearMindmapReparentHover();
            }

            let desiredDx = dx;
            let desiredDy = dy;
            // Fences 风格智能磁吸：平时完全自由平滑移动，只在靠近对齐线/相邻卡片时吸附（不再每 20px 硬跳）
            const snapActive = snapMode && !altKey && !hoveredFolderId && !hoveredMindmapParentId;

            desiredDx = clampValue(desiredDx, layout.minDx, layout.maxDx);
            desiredDy = clampValue(desiredDy, layout.minDy, layout.maxDy);

            const targetBounds: Rect = {
                ...layout.originBounds,
                x: layout.originBounds.x + desiredDx,
                y: layout.originBounds.y + desiredDy,
            };
            let finalDx: number;
            let finalDy: number;
            let guides: SnapGuide[];

            if (hoveredFolderId || hoveredMindmapParentId) {
                // 悬停在目标文件夹或目标导图父节点上方时允许平滑悬浮于其上方，不被防重叠推开
                finalDx = desiredDx;
                finalDy = desiredDy;
                guides = [];
            } else if (noOverlap) {
                if (layout.collisionRects.length > 1) {
                    const groupResult = resolveGroupMovement(
                        layout.collisionRects, desiredDx, desiredDy,
                        layout.otherRects, { gap: CARD_COLLISION_GAP }
                    );
                    finalDx = clampValue(groupResult.dx, layout.minDx, layout.maxDx);
                    finalDy = clampValue(groupResult.dy, layout.minDy, layout.maxDy);
                    guides = groupResult.guides;
                } else {
                    const resolved = resolveCardMovement(targetBounds, layout.otherRects, {
                        threshold: snapActive ? SNAP_SCREEN_PX / canvasScaleRef.current : 0,
                        gap: CARD_COLLISION_GAP,
                    });
                    finalDx = clampValue(resolved.x - layout.originBounds.x, layout.minDx, layout.maxDx);
                    finalDy = clampValue(resolved.y - layout.originBounds.y, layout.minDy, layout.maxDy);
                    guides = resolved.guides;
                }
            } else if (snapActive) {
                const resolved = resolveCardSnap(targetBounds, layout.otherRects, {
                    threshold: SNAP_SCREEN_PX / canvasScaleRef.current,
                    gap: CARD_COLLISION_GAP,
                });
                finalDx = clampValue(resolved.x - layout.originBounds.x, layout.minDx, layout.maxDx);
                finalDy = clampValue(resolved.y - layout.originBounds.y, layout.minDy, layout.maxDy);
                guides = resolved.guides;
            } else {
                finalDx = desiredDx;
                finalDy = desiredDy;
                guides = [];
            }

            const newX = ix + finalDx;
            const newY = iy + finalDy;

            const changed = x.get() !== newX || y.get() !== newY;
            if (changed) {
                x.set(newX);
                y.set(newY);
            }
            syncSnapGuides(guides);

            if (changed && isDraggingRef.current) {
                publishGroupDragDelta(
                    item.id,
                    layout.trackedIdSet,
                    newX - dragStartRef.current.ix,
                    newY - dragStartRef.current.iy,
                    layout.trackedFrameIds,
                );
            }
        };

        const runDragFrame = () => {
            dragRaf = null;
            if (!isDraggingRef.current || !dragStartRef.current) {
                return;
            }
            let isEdgePanning = false;
            if (onEdgeAutoPan) {
                const pan = onEdgeAutoPan(lastPointer.clientX, lastPointer.clientY);
                if (pan && (pan.actualScreenDx !== 0 || pan.actualScreenDy !== 0)) {
                    isEdgePanning = true;
                    dragStartRef.current.mx += pan.actualScreenDx;
                    dragStartRef.current.my += pan.actualScreenDy;
                    invalidateDropTargetHitCache();
                    pointerChanged = true;
                }
            }
            if (pointerChanged) {
                pointerChanged = false;
                applyDragAtPointer(lastPointer.clientX, lastPointer.clientY, lastPointer.altKey);
            }
            if (isEdgePanning) dragRaf = requestAnimationFrame(runDragFrame);
        };

        const onMove = (ev: PointerEvent) => {
            if (!dragStartRef.current) return;
            lastPointer.clientX = ev.clientX;
            lastPointer.clientY = ev.clientY;
            lastPointer.altKey = ev.altKey;

            if (!isDraggingRef.current) {
                const { mx, my } = dragStartRef.current;
                if (Math.abs(ev.clientX - mx) > 3 || Math.abs(ev.clientY - my) > 3) {
                    isDraggingRef.current = true;
                    setIsDragging(true);
                    document.body.dataset.cardDragging = 'true';
                    invalidateDropTargetHitCache();
                    dragLayoutRef.current = buildDragLayout();
                    onDragStart?.(dragLayoutRef.current.trackedRects);
                } else return;
            }

            pointerChanged = true;
            if (dragRaf === null) dragRaf = requestAnimationFrame(runDragFrame);
        };

        const onUp = (event: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            if (dragRaf !== null) cancelAnimationFrame(dragRaf);
            const cancelled = event.type === 'pointercancel';
            if (!cancelled && isDraggingRef.current) applyDragAtPointer(event.clientX, event.clientY, event.altKey);
            playThock('up');
            syncSnapGuides([]);

            const dropTargetGroupId = getActiveDropTargetGroupId();
            clearFolderDropHover();
            const dropTargetMindmapId = getActiveMindmapDropTargetId();
            clearMindmapReparentHover();
            clearDropTargetHitCache();

            if (isDraggingRef.current && dragStartRef.current) {
                const layout = dragLayoutRef.current;
                if (cancelled || (dropTargetGroupId && onMoveCardsToGroup && layout)) {
                    // Milanote 空间文件夹归档：还原当前画布临时偏移，并将卡片组移入目标文件夹
                    x.set(baseXRef.current);
                    y.set(baseYRef.current);
                    if (layout) publishGroupDragDelta(item.id, layout.trackedIdSet, 0, 0, layout.trackedFrameIds);
                    if (!cancelled && layout && dropTargetGroupId) onMoveCardsToGroup(layout.trackedIds, dropTargetGroupId);
                } else if (
                    isMindmapChildDrag &&
                    onDropMindmapNode &&
                    (dropTargetMindmapId || autoLayout)
                ) {
                    const finalX = Math.round(x.get());
                    const finalY = Math.round(y.get());
                    const selfSize = getMindmapNodeSize(item);
                    const dropCenter = { x: finalX + selfSize.w / 2, y: finalY + selfSize.h / 2 };
                    if (layout) publishGroupDragDelta(item.id, layout.trackedIdSet, 0, 0, layout.trackedFrameIds);
                    onDropMindmapNode(item.id, dropCenter, dropTargetMindmapId);
                } else {
                    const finalX = Math.round(x.get());
                    const finalY = Math.round(y.get());
                    if (x.get() !== finalX) x.set(finalX);
                    if (y.get() !== finalY) y.set(finalY);
                    const finalDx = finalX - dragStartRef.current.ix;
                    const finalDy = finalY - dragStartRef.current.iy;

                    if (finalDx === 0 && finalDy === 0) {
                        if (layout) publishGroupDragDelta(item.id, layout.trackedIdSet, 0, 0, layout.trackedFrameIds);
                    } else if (onUpdateMultiple) {
                        onUpdateMultiple(finalDx, finalDy);
                    } else if (onUpdate) {
                        onUpdate({ x: finalX, y: finalY });
                    }
                }

                // Block the upcoming click event since we dragged
                const captureClick = (e: MouseEvent) => {
                    e.stopPropagation();
                    window.removeEventListener('click', captureClick, true);
                };
                window.addEventListener('click', captureClick, true);
                setTimeout(() => window.removeEventListener('click', captureClick, true), 50);
            } else if (!cancelled && !isMultiModifier && isSelected && !showSelectionOutline) {
                // 多选状态下未拖拽直接单击其中一张卡片：松手时收敛为仅选中当前卡片
                onSelect(item.id, false);
            }

            isDraggingRef.current = false;
            dragStartRef.current = null;
            dragLayoutRef.current = null;
            setIsDragging(false);
            delete document.body.dataset.cardDragging;
            document.body.style.userSelect = '';
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
    }, [item, isSelected, showSelectionOutline, onSelect, selectedIdsRef, selectedFrameIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef, x, y, onUpdate, onUpdateMultiple, onMoveCardsToGroup, onDropMindmapNode, onEdgeAutoPan, onDragStart, buildDragLayout, snapMode, noOverlap, autoLayout]);

    return {
        handlePointerDown,
    };
}
