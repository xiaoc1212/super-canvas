import { Check, GripHorizontal } from 'lucide-react';
import { motion, useMotionValue } from 'motion/react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Rect, type SnapGuide, CARD_FRAME_MARGIN_TOTAL, GRID_STEP, getDefaultCardSize, getDragDeltaBounds, getMindmapNodeSize, getRectsBounds, snapToGrid } from '../../boardLayout';
import { SecretItem as Card } from '../../types';
import { type FrameRectEntry, collectFullyMovedFrameIds, getDisplayedFrameBounds } from '../../utils/canvasFrames';
import { ItemCard } from '../ItemCard';
import { getCachedCardSize, registerCardElement, subscribeCardDragFollower, unregisterCardElement } from './canvasPerfStore';
import { renderCardContextMenu } from './CardContextMenu';
import { useCardDrag } from './useCardDrag';
import { useCardResize } from './useCardResize';

export interface DragLayoutContext {
    trackedIds: string[];
    trackedIdSet: Set<string>;
    trackedFrameIds: Set<string>;
    excludeDropGroupIds: Set<string>;
    trackedRects: Rect[];
    collisionRects: Rect[];
    originBounds: Rect;
    otherRects: Rect[];
    minDx: number;
    maxDx: number;
    minDy: number;
    maxDy: number;
}

export function clampValue(value: number, min: number, max: number): number {
    if (max < min) return min;
    return Math.max(min, Math.min(max, value));
}

export function dispatchSnapGuides(guides: SnapGuide[]) {
    window.dispatchEvent(new CustomEvent('snap-guides', { detail: guides }));
}

export const DraggableItemInner = ({ item, isSelected, showSelectionOutline = true, onSelect, onUpdate, onUpdateSilent, onDuplicate, onAddChild, onAddSibling, onRelayoutMindmap, onDropMindmapNode, onExportMindmapMarkdown, onConvertTextToMindmap, mindmapMeta, onUpdateMultiple, onMoveCardsToGroup, onEdgeAutoPan, activeGroupId, isSimplifiedLod = false, handleCopy, onDeleteItem, canvasScale = 1, canvasScaleRef: externalCanvasScaleRef, onDragStart, allItemsRef, selectedIdsRef, selectedFrameIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef, frameRectsRef, hiddenCardIdsRef, snapMode, noOverlap, autoLayout, editRequestToken, cardVisualGap = CARD_FRAME_MARGIN_TOTAL, onOpenLinkedGroup, linkedGroupInfo, sidebarTasks, onUpdateSidebarTask }: any) => {
    const x = useMotionValue(item.x || 0);
    const y = useMotionValue(item.y || 0);
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ mx: number; my: number; ix: number; iy: number } | null>(null);
    const dragLayoutRef = useRef<DragLayoutContext | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isResizing, setIsResizing] = useState(false);
    const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
    const [localEditToken, setLocalEditToken] = useState<number | undefined>(undefined);
    const [localRenameToken, setLocalRenameToken] = useState<number | undefined>(undefined);
    const containerRef = useRef<HTMLDivElement>(null);
    const baseXRef = useRef(item.x || 0);
    const baseYRef = useRef(item.y || 0);
    // 交互数学必须读取实时缩放；优先使用画布相机的 live ref，避免延迟 state 造成拖拽漂移
    const fallbackCanvasScaleRef = useRef(canvasScale);
    fallbackCanvasScaleRef.current = canvasScale;
    const canvasScaleRef = externalCanvasScaleRef || fallbackCanvasScaleRef;
    const cardFrameMarginTotal = Math.max(0, cardVisualGap);

    // 注册全局 ResizeObserver 尺寸缓存，彻底消除拖拽/框选时的同步 offsetWidth/offsetHeight 强制回流
    useEffect(() => {
        const el = containerRef.current;
        registerCardElement(item.id, el);
        return () => unregisterCardElement(item.id, el);
    }, [item.id]);

    useEffect(() => {
        if (!contextMenuPos) return;
        const closeMenu = () => setContextMenuPos(null);
        const onKeyDown = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') setContextMenuPos(null);
        };
        window.addEventListener('pointerdown', closeMenu);
        window.addEventListener('wheel', closeMenu, { passive: true });
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('pointerdown', closeMenu);
            window.removeEventListener('wheel', closeMenu);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [contextMenuPos]);

    const getMeasuredItemRect = useCallback((card: Card): Rect => {
        const fallbackSize = card.type === 'mindmap' ? getMindmapNodeSize(card) : getDefaultCardSize(card.type);
        let width = card.width || fallbackSize.w;
        let height = card.height || fallbackSize.h;
        const cached = getCachedCardSize(card.id);

        if (cached) {
            if (!card.width) {
                width = Math.max(fallbackSize.w, Math.ceil(cached.w + cardFrameMarginTotal));
                if (snapMode) width = snapToGrid(width, GRID_STEP);
            }
            if (!card.height) {
                height = Math.max(fallbackSize.h, Math.ceil(cached.h + cardFrameMarginTotal));
                if (snapMode) height = snapToGrid(height, GRID_STEP);
            }
        }

        return {
            id: card.id,
            x: card.x || 0,
            y: card.y || 0,
            w: width,
            h: height,
        };
    }, [snapMode, cardFrameMarginTotal]);

    const collectTrackedIds = useCallback(() => {
        const selectedIds = selectedIdsRef?.current;
        const sourceIds = isSelected && selectedIds instanceof Set && selectedIds.size > 0
            ? Array.from(selectedIds) as string[]
            : [item.id];
        const trackedIds = new Set<string>(sourceIds);

        const currentAllItems = allItemsRef?.current;
        if (currentAllItems) {
            let addedNew = true;
            while (addedNew) {
                addedNew = false;
                currentAllItems.forEach((candidate: Card) => {
                    if (candidate.parentId && trackedIds.has(candidate.parentId) && !trackedIds.has(candidate.id)) {
                        trackedIds.add(candidate.id);
                        addedNew = true;
                    }
                });
            }
        }

        return trackedIds;
    }, [isSelected, item.id, selectedIdsRef]);

    const buildDragLayout = useCallback((): DragLayoutContext => {
        const items: Card[] = allItemsRef?.current || [item];
        const itemMap = new Map(items.map((candidate: Card) => [candidate.id, candidate]));
        const trackedIdSet = collectTrackedIds();
        const trackedRects = Array.from(trackedIdSet)
            .map(id => itemMap.get(id))
            .filter((candidate): candidate is Card => !!candidate)
            .map(getMeasuredItemRect);

        if (trackedRects.length === 0) {
            trackedRects.push(getMeasuredItemRect(item));
            trackedIdSet.add(item.id);
        }

        const frameEntries: FrameRectEntry[] = frameRectsRef?.current || [];
        const trackedFrameIds = collectFullyMovedFrameIds(
            frameEntries.map(entry => entry.frame),
            trackedIdSet,
            isSelected ? selectedFrameIdsRef?.current : undefined,
            hiddenCardIdsRef?.current
        );
        const trackedFrameRects = frameEntries
            .filter(entry => trackedFrameIds.has(entry.frame.id))
            .map(entry => getDisplayedFrameBounds(entry.bounds, entry.frame.collapsed));
        const collapsedFrameRects = frameEntries
            .filter(entry => entry.frame.collapsed && trackedFrameIds.has(entry.frame.id))
            .map(entry => getDisplayedFrameBounds(entry.bounds, true));
        const collisionRects = collapsedFrameRects.length > 0 ? [...trackedRects, ...collapsedFrameRects] : trackedRects;

        const originBounds = getRectsBounds([...trackedRects, ...trackedFrameRects]);
        const otherRects = items
            .filter((candidate: Card) => !trackedIdSet.has(candidate.id))
            .map(getMeasuredItemRect);
        const deltaBounds = getDragDeltaBounds(originBounds);

        const excludeDropGroupIds = new Set<string>();
        if (activeGroupId) excludeDropGroupIds.add(activeGroupId);
        trackedIdSet.forEach(id => {
            const candidate = itemMap.get(id);
            if (candidate?.type === 'board' && candidate.linkedGroupId) {
                excludeDropGroupIds.add(candidate.linkedGroupId);
            }
        });

        return {
            trackedIds: Array.from(trackedIdSet),
            trackedIdSet,
            trackedFrameIds,
            excludeDropGroupIds,
            trackedRects,
            collisionRects,
            originBounds,
            otherRects,
            minDx: deltaBounds.minDx,
            maxDx: deltaBounds.maxDx,
            minDy: deltaBounds.minDy,
            maxDy: deltaBounds.maxDy,
        };
    }, [collectTrackedIds, getMeasuredItemRect, item, activeGroupId, isSelected, frameRectsRef, selectedFrameIdsRef, hiddenCardIdsRef]);

    useEffect(() => {
        if (!isDraggingRef.current) {
            baseXRef.current = item.x || 0;
            baseYRef.current = item.y || 0;
            x.set(item.x || 0);
            y.set(item.y || 0);
        }
    }, [item.x, item.y, x, y]);

    // 仅思维导图节点需要驱动连线重绘，避免普通文本/图片大卡片每帧多派发一次 rAF 与 CustomEvent
    useEffect(() => {
        if (item.type !== 'mindmap') return;
        let rafId: number | null = null;
        let dirty = false;
        const scheduleDispatch = () => {
            dirty = true;
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                if (dirty) {
                    dirty = false;
                    window.dispatchEvent(new CustomEvent('node-moved', { detail: { id: item.id, x: x.get(), y: y.get() } }));
                }
            });
        };
        const unsubscribeX = x.on('change', scheduleDispatch);
        const unsubscribeY = y.on('change', scheduleDispatch);
        return () => {
            unsubscribeX();
            unsubscribeY();
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [item.id, item.type, x, y]);

    useEffect(() => {
        return () => {
            if (isDraggingRef.current) {
                delete document.body.dataset.cardDragging;
            }
        };
    }, []);

    // 定向 O(1) 多选/子节点跟随订阅（替代 O(N) 全局 window 'cards-drag' 广播）
    useEffect(() => {
        return subscribeCardDragFollower(item.id, (dx, dy) => {
            x.set(baseXRef.current + dx);
            y.set(baseYRef.current + dy);
        });
    }, [item.id, x, y]);

    const { handlePointerDown } = useCardDrag({
      isSelected, onSelect, item, isDraggingRef, dragLayoutRef, dragStartRef, x, y, selectedIdsRef,
      selectedFrameIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef,
      canvasScaleRef, buildDragLayout, activeGroupId, snapMode, noOverlap, onEdgeAutoPan, setIsDragging,
      onDragStart, onMoveCardsToGroup, baseXRef, baseYRef, onDropMindmapNode, autoLayout, onUpdateMultiple,
      onUpdate, showSelectionOutline,
    });

    const { getResizeHandler } = useCardResize({
      setIsResizing, item, containerRef, x, y, canvasScaleRef, cardFrameMarginTotal, onUpdate, snapMode,
    });

    const showResizeHandle = item.type !== 'mindmap' && item.type !== 'board' && item.type !== 'caption';
    const showMindmapWidthHandles = item.type === 'mindmap' || (item.type === 'caption' && isSelected);

    return (
        <motion.div
            ref={containerRef}
            data-item-id={item.id}
            data-dragging={isDragging ? 'true' : 'false'}
            style={{ x, y, position: 'absolute', touchAction: 'none', willChange: isDragging ? 'transform' : 'auto' }}

            onPointerDown={handlePointerDown}
            onMouseDown={(e) => {
                if (e.button === 1 || e.button === 2 || document.body.dataset.spacePanning === 'true') {
                    if (e.button === 1) e.preventDefault();
                    return;
                }
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
            }}
            onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (item.sidebarTodoList) return;
                if (!isSelected) {
                    onSelect(item.id, false);
                }
                const menuW = 216;
                const menuH = item.type === 'mindmap' ? 470 : 360;
                const posX = Math.min(e.clientX, window.innerWidth - menuW - 8);
                const posY = Math.min(e.clientY, window.innerHeight - menuH - 8);
                setContextMenuPos({ x: Math.max(8, posX), y: Math.max(8, posY) });
            }}
            onTouchStart={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
            className={`group/drag ${isDragging ? 'z-30' : 'z-10'} nodrag`}
        >
            <ItemCard
                item={item}
                onCopy={handleCopy}
                onDelete={() => onDeleteItem(item.id)}
                onUpdate={(updates) => onUpdate(updates)}
                onUpdateSilent={onUpdateSilent ? (updates) => onUpdateSilent(updates) : undefined}
                isGridView={false}
                isCanvasView={true}
                isSimplifiedLod={isSimplifiedLod}
                onAddChild={onAddChild}
                onAddSibling={onAddSibling}
                mindmapMeta={mindmapMeta}
                isSelected={isSelected && (item.type !== 'caption' || showSelectionOutline)}
                editRequestToken={Math.max(localEditToken ?? 0, editRequestToken ?? 0)}
                renameRequestToken={localRenameToken}
                cardVisualGap={cardVisualGap}
                autoLayout={autoLayout}
                onOpenLinkedGroup={onOpenLinkedGroup}
                linkedGroupInfo={linkedGroupInfo}
                sidebarTasks={sidebarTasks}
                onUpdateSidebarTask={onUpdateSidebarTask}
            />

            {contextMenuPos && typeof document !== 'undefined' && createPortal(
                renderCardContextMenu({
                  contextMenuPos, item, onOpenLinkedGroup, setContextMenuPos, onRelayoutMindmap, mindmapMeta,
                  onUpdate, onExportMindmapMarkdown, onConvertTextToMindmap, isSelected, onSelect,
                  setLocalRenameToken, setLocalEditToken, handleCopy, onDuplicate, onDeleteItem,
                }),
                document.body
            )}

            {isSelected && showSelectionOutline && <div className="canvas-selection-outline" aria-hidden="true" />}

            {/* Super Todo Quadrant Badge */}
            {item.quadrant !== undefined && (
                <div 
                    className="absolute -top-3 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center rounded-full shadow text-white font-bold text-xs px-2 py-0.5"
                    style={{ 
                        backgroundColor: item.quadrant === 1 ? '#ef4444' : item.quadrant === 2 ? '#3b82f6' : item.quadrant === 3 ? '#eab308' : '#22c55e',
                        border: '1px solid var(--background)'
                    }}
                    title={`超级待办 - 第 ${item.quadrant} 象限 [${item.todoStatus || 'todo'}]`}
                >
                    {item.todoStatus === 'doing' && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse mr-1" />}
                    Q{item.quadrant}
                    {item.todoStatus === 'done' && <Check size={14} className="ml-1" />}
                </div>
            )}

            {showMindmapWidthHandles && (
                <>
                    <div data-resize-handle onPointerDown={getResizeHandler('w')} className="absolute top-2 -left-1.5 bottom-2 w-2.5 cursor-ew-resize z-40 hover:bg-accent rounded-md" title={item.type === 'caption' ? '调整文字宽度' : '调整节点换行宽度'} />
                    <div data-resize-handle onPointerDown={getResizeHandler('e')} className="absolute top-2 -right-1.5 bottom-2 w-2.5 cursor-ew-resize z-40 hover:bg-accent rounded-md" title={item.type === 'caption' ? '调整文字宽度' : '调整节点换行宽度'} />
                </>
            )}

            {showResizeHandle && (
                <>
                    {/* Transparent resize handles for edges */}
                    <div data-resize-handle onPointerDown={getResizeHandler('n')} className="absolute -top-1.5 left-2 right-2 h-3 cursor-ns-resize z-50 hover:bg-accent rounded-md" title="调整上方高度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('s')} className="absolute -bottom-1.5 left-2 right-2 h-3 cursor-ns-resize z-50 hover:bg-accent rounded-md" title="调整下方高度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('w')} className="absolute top-2 -left-1.5 bottom-2 w-3 cursor-ew-resize z-50 hover:bg-accent rounded-md" title="调整左侧宽度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('e')} className="absolute top-2 -right-1.5 bottom-2 w-3 cursor-ew-resize z-50 hover:bg-accent rounded-md" title="调整右侧宽度" />

                    {/* Transparent resize handles for top corners */}
                    <div data-resize-handle onPointerDown={getResizeHandler('nw')} className="absolute -top-2 -left-2 w-4 h-4 cursor-nwse-resize z-50 rounded-tl-xl" title="左上角缩放" />
                    <div data-resize-handle onPointerDown={getResizeHandler('ne')} className="absolute -top-2 -right-2 w-4 h-4 cursor-nesw-resize z-50 rounded-tr-xl" title="右上角缩放" />

                    {/* Visual corner handles for bottom corners */}
                    <div
                        data-resize-handle
                        onPointerDown={getResizeHandler('sw')}
                        className="absolute bottom-0 left-0 w-5 h-5 cursor-nesw-resize flex items-center justify-center opacity-0 group-hover/drag:opacity-60 hover:!opacity-100 transition-opacity z-50 rounded-bl-xl"
                        title="左下角缩放"
                    >
                        <GripHorizontal size={14} className="text-gray-400 rotate-[45deg]" />
                    </div>
                    <div
                        data-resize-handle
                        onPointerDown={getResizeHandler('se')}
                        className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-center justify-center opacity-0 group-hover/drag:opacity-60 hover:!opacity-100 transition-opacity z-50 rounded-br-xl"
                        title="右下角缩放"
                    >
                        <GripHorizontal size={14} className="text-gray-400 rotate-[-45deg]" />
                    </div>
                </>
            )}
        </motion.div>
    );
};

export const DraggableItem = React.memo(DraggableItemInner, (prev, next) => {
    return (
        prev.item === next.item &&
        prev.isSelected === next.isSelected &&
        prev.showSelectionOutline === next.showSelectionOutline &&
        prev.isSimplifiedLod === next.isSimplifiedLod &&
        prev.activeGroupId === next.activeGroupId &&
        // canvasScale 不再比较：通过 ref 读取，缩放不触发所有卡片重渲染
        prev.canvasScaleRef === next.canvasScaleRef &&
        prev.snapMode === next.snapMode &&
        prev.noOverlap === next.noOverlap &&
        prev.autoLayout === next.autoLayout &&
        prev.sidebarTasks === next.sidebarTasks &&
        prev.cardVisualGap === next.cardVisualGap &&
        prev.selectedIdsRef === next.selectedIdsRef &&
        prev.selectedFrameIdsRef === next.selectedFrameIdsRef &&
        prev.selectedShapeIdsRef === next.selectedShapeIdsRef &&
        prev.selectedStrokeIdsRef === next.selectedStrokeIdsRef &&
        prev.frameRectsRef === next.frameRectsRef &&
        prev.hiddenCardIdsRef === next.hiddenCardIdsRef &&
        prev.editRequestToken === next.editRequestToken &&
        prev.linkedGroupInfo?.name === next.linkedGroupInfo?.name &&
        prev.linkedGroupInfo?.nodeType === next.linkedGroupInfo?.nodeType &&
        prev.linkedGroupInfo?.cardCount === next.linkedGroupInfo?.cardCount &&
        prev.linkedGroupInfo?.color === next.linkedGroupInfo?.color &&
        prev.mindmapMeta?.depth === next.mindmapMeta?.depth &&
        prev.mindmapMeta?.descendantCount === next.mindmapMeta?.descendantCount &&
        prev.mindmapMeta?.branchSide === next.mindmapMeta?.branchSide &&
        prev.mindmapMeta?.accentColor === next.mindmapMeta?.accentColor &&
        prev.linkedGroupInfo?.subGroupCount === next.linkedGroupInfo?.subGroupCount &&
        (prev.linkedGroupInfo?.previewLabels?.join('\u0001') ?? '') === (next.linkedGroupInfo?.previewLabels?.join('\u0001') ?? '') &&
        prev.mindmapMeta?.depth === next.mindmapMeta?.depth &&
        prev.mindmapMeta?.descendantCount === next.mindmapMeta?.descendantCount &&
        prev.mindmapMeta?.branchSide === next.mindmapMeta?.branchSide &&
        prev.mindmapMeta?.accentColor === next.mindmapMeta?.accentColor &&
        // allItemsRef 是稳定的 ref 对象，不会因数据变化而改变引用
        prev.allItemsRef === next.allItemsRef
    );
});
