import { motion, MotionValue } from 'motion/react';
import React from 'react';
import { type Rect, CANVAS_SIZE } from '../../boardLayout';
import { CanvasFrame, SecretItem as Card, ProjectGroup } from '../../types';
import { type FrameRectEntry, collectFullyMovedFrameIds, collectMovedCardIds } from '../../utils/canvasFrames';
import { type LinkedGroupSummary } from '../cards/cardShared';
import { ConnectionLines } from './';
import { CanvasFrameView } from './CanvasFrameView';
import { DraggableItem } from './DraggableItem';
import { MindmapNodeVisualMeta } from './mindmapEngine';
import { BoxBounds } from './shapeGeometry';

export interface RenderCardLayerOptions {
    cameraX: MotionValue<number>;
    cameraY: MotionValue<number>;
    canvasScaleMV: MotionValue<number>;
    isCanvasTransforming: boolean;
    canvasBgElRef: React.RefObject<HTMLDivElement>;
    isCardOverview: boolean;
    canvasRasterKey: number;
    cardVisualGap: number;
    cardFrameInset: number;
    canvasItems: Card[];
    frameRects: FrameRectEntry[];
    frameRectsRef: React.MutableRefObject<FrameRectEntry[]>;
    hiddenCardIdsRef: React.MutableRefObject<Set<string>>;
    selectedFrameIds: Set<string>;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    renamingFrameId: string | null;
    snapMode: boolean;
    canvasScaleRef: React.MutableRefObject<number>;
    selectFrame: (id: string | null, additive?: boolean) => void;
    updateFrame: (frameId: string, updates: Partial<CanvasFrame> | null) => void;
    setRenamingFrameId: React.Dispatch<React.SetStateAction<string | null>>;
    onMoveCanvasFrame?: (groupId: string, frameId: string, dx: number, dy: number) => void;
    handleMoveSelection: (dx: number, dy: number) => void;
    group: ProjectGroup;
    snapGuideLineRefs: React.RefObject<SVGLineElement[]>;
    selectionBoxElRef: React.RefObject<HTMLDivElement>;
    selectionBounds: BoxBounds | null;
    selectionOverlayElRef: React.RefObject<HTMLDivElement>;
    guideVElRef: React.RefObject<HTMLDivElement>;
    guideHElRef: React.RefObject<HTMLDivElement>;
    visibleItems: Card[];
    selectedIds: Set<string>;
    isSimplifiedLod: boolean;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    handleUpdateCard: (itemId: string, updates: Partial<Card>) => void;
    onUpdateItemSilent?: (itemId: string, updates: Partial<Card>) => void;
    onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
    handleDuplicateCards: (targetIds?: string[]) => void;
    handleAddChildForCard: (item: Card, pendingValue?: string) => void;
    handleAddSiblingForCard: (item: Card, pendingValue?: string) => void;
    handleRelayoutMindmap: (targetNodeId?: string) => void;
    handleDropMindmapNode: (draggedId: string, dropCenter: { x: number; y: number; }, targetParentId?: string | null) => void;
    handleExportMindmapMarkdown: (nodeId: string) => void;
    handleConvertCardToMindmap: (card: Card) => void;
    mindmapVisualMetaMap: Map<string, MindmapNodeVisualMeta>;
    draggedOriginsRef: React.MutableRefObject<Record<string, { x: number; y: number; }>>;
    handleCopy: (text: string) => void;
    handleDeleteSingleCard: (itemId: string) => void;
    handleUpdateMultipleItems: (dx: number, dy: number) => void;
    handleMoveCardsFromCanvas: (itemIds: string[], targetGroupId: string) => number;
    handleEdgeAutoPan: (clientX: number, clientY: number) => { actualScreenDx: number; actualScreenDy: number; };
    allItemsRef: React.RefObject<Card[]>;
    setGuidesManually: (newGuides: { type: "h" | "v"; pos: number; }[]) => void;
    noOverlap: boolean;
    autoLayout: boolean;
    textEditRequest: { id: string; token: number; } | null;
    onSetActiveGroup?: (groupId: string) => void;
    linkedGroupSummaryMap: Map<string, LinkedGroupSummary>;
    sidebarTasks: ProjectGroup[];
    onUpdateGroupProps?: (groupId: string, props: Record<string, any>) => void;
}

export function renderCardLayer({
  cameraX, cameraY, canvasScaleMV, isCanvasTransforming, canvasBgElRef, isCardOverview, canvasRasterKey,
  cardVisualGap, cardFrameInset, canvasItems, frameRects, frameRectsRef, hiddenCardIdsRef, selectedFrameIds,
  selectedFrameIdsRef, setSelectedFrameIds, renamingFrameId, snapMode, canvasScaleRef, selectFrame,
  updateFrame, setRenamingFrameId, onMoveCanvasFrame, handleMoveSelection, group, snapGuideLineRefs,
  selectionBoxElRef, selectionBounds, selectionOverlayElRef, guideVElRef, guideHElRef, visibleItems,
  selectedIds, isSimplifiedLod, setSelectedIds, selectedIdsRef, selectedShapeIdsRef, setSelectedShapeIds,
  selectedStrokeIdsRef, setSelectedStrokeIds, setShowBrushSettings, handleUpdateCard, onUpdateItemSilent,
  onUpdateItem, handleDuplicateCards, handleAddChildForCard, handleAddSiblingForCard, handleRelayoutMindmap,
  handleDropMindmapNode, handleExportMindmapMarkdown, handleConvertCardToMindmap, mindmapVisualMetaMap,
  draggedOriginsRef, handleCopy, handleDeleteSingleCard, handleUpdateMultipleItems, handleMoveCardsFromCanvas,
  handleEdgeAutoPan, allItemsRef, setGuidesManually, noOverlap, autoLayout, textEditRequest,
  onSetActiveGroup, linkedGroupSummaryMap, sidebarTasks, onUpdateGroupProps,
}: RenderCardLayerOptions) {
    return (
        <motion.div
          className="absolute left-0 top-0"
          style={{
            x: cameraX,
            y: cameraY,
            scale: canvasScaleMV,
            transformOrigin: '0 0',
            width: CANVAS_SIZE,
            height: CANVAS_SIZE,
            zIndex: 2,
            willChange: isCanvasTransforming ? 'transform' : 'auto',
            contain: 'layout style',
          }}
        >
          <motion.div
            id="canvas-bg"
            ref={canvasBgElRef}
            className="absolute left-0 top-0 origin-top-left flex-none"
            data-card-overview={isCardOverview ? 'true' : 'false'}
            data-transforming={isCanvasTransforming ? 'true' : 'false'}
            data-raster-refresh={canvasRasterKey}
            style={{
              width: CANVAS_SIZE,
              height: CANVAS_SIZE,
              '--canvas-card-gap': `${cardVisualGap}px`,
              '--canvas-card-inset': `${cardFrameInset}px`,
            } as React.CSSProperties}
            onPointerDown={() => {}}
            onPointerMove={() => {}}
            onPointerUp={() => {}}
          >
            <ConnectionLines items={canvasItems} />
            {frameRects.map(({ frame, bounds }) => {
              const isSelected = selectedFrameIds.has(frame.id);
              const visibleMembers = frame.cardIds.filter(id => !hiddenCardIdsRef.current.has(id));
              const allVisibleSelected =
                !frame.collapsed &&
                visibleMembers.length > 0 &&
                visibleMembers.every(id => selectedIds.has(id));
              const isMultiSelected = Boolean(selectionBounds) && (isSelected || allVisibleSelected);

              return (
                <CanvasFrameView
                  key={frame.id}
                  frame={frame}
                  bounds={bounds}
                  selected={isSelected}
                  showSelectionRing={!selectionBounds}
                  isMultiSelected={isMultiSelected}
                  renaming={renamingFrameId === frame.id}
                  snap={snapMode}
                  getScale={() => canvasScaleRef.current || 1}
                  getMultiDragContext={() => {
                    if (!selectionBounds) return null;
                    const cardIds = collectMovedCardIds(
                      group.items,
                      selectedIdsRef.current,
                      group.canvasFrames ?? [],
                      selectedFrameIdsRef.current
                    );
                    const frameIds = collectFullyMovedFrameIds(
                      group.canvasFrames ?? [],
                      cardIds,
                      selectedFrameIdsRef.current,
                      hiddenCardIdsRef.current
                    );
                    return {
                      cardIds,
                      frameIds,
                      bounds: {
                        x: selectionBounds.minX,
                        y: selectionBounds.minY,
                        w: Math.max(1, selectionBounds.maxX - selectionBounds.minX),
                        h: Math.max(1, selectionBounds.maxY - selectionBounds.minY),
                      },
                    };
                  }}
                  onSelect={(additive) => selectFrame(frame.id, additive)}
                  onToggle={() => { selectFrame(frame.id); updateFrame(frame.id, { collapsed: !frame.collapsed }); }}
                  onRename={title => {
                    setRenamingFrameId(null);
                    const trimmed = title?.trim();
                    if (trimmed && trimmed !== frame.title) updateFrame(frame.id, { title: trimmed });
                  }}
                  onMove={(dx, dy) => onMoveCanvasFrame?.(group.id, frame.id, dx, dy)}
                  onMoveSelection={handleMoveSelection}
                />
              );
            })}

            {/* 吸附参考线：1×1 + overflow: visible 避免 15000×15000 超大 SVG 图层开销 */}
            <svg className="absolute left-0 top-0 pointer-events-none" style={{ width: 1, height: 1, overflow: 'visible', zIndex: 999 }}>
              {[0, 1].map(i => (
                <line
                  key={i}
                  ref={el => { snapGuideLineRefs.current[i] = el; }}
                  stroke="var(--ring)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  style={{
                    display: 'none',
                    opacity: 0.55,
                  }}
                />
              ))}
            </svg>

            <div
              ref={selectionBoxElRef}
              className="bg-primary/20 border-primary border-dashed"
              style={{
                display: 'none',
                position: 'absolute',
                left: 0,
                top: 0,
                borderWidth: 'max(1px, calc(1.5px / var(--canvas-scale, 1)))',
                zIndex: 40,
                pointerEvents: 'none',
                willChange: 'transform, width, height',
              }}
            />

            {selectionBounds && (
              <div
                ref={selectionOverlayElRef}
                aria-hidden="true"
                data-selection-outline
                className="pointer-events-none absolute z-[90] rounded-md border-solid border-primary"
                style={{
                  left: selectionBounds.minX,
                  top: selectionBounds.minY,
                  width: selectionBounds.maxX - selectionBounds.minX,
                  height: selectionBounds.maxY - selectionBounds.minY,
                  borderWidth: 'calc(1.5px / var(--canvas-scale, 1))',
                }}
              />
            )}

            <div ref={guideVElRef} style={{ display: 'none', position: 'absolute', top: 0, width: 1, height: '4000px', backgroundColor: 'var(--ring)', zIndex: 50, pointerEvents: 'none' }} />
            <div ref={guideHElRef} style={{ display: 'none', position: 'absolute', left: 0, width: '4000px', height: 1, backgroundColor: 'var(--ring)', zIndex: 50, pointerEvents: 'none' }} />

            {visibleItems.map(item => {
              const isSelected = selectedIds.has(item.id);

              return (
                <DraggableItem
                  key={item.id}
                  item={item}
                  activeGroupId={group.id}
                  isSimplifiedLod={isSimplifiedLod}
                  isSelected={isSelected}
                  showSelectionOutline={!selectionBounds}
                  onSelect={(id: string, shiftKey: boolean) => {
                    if (shiftKey) {
                      setSelectedIds(prev => {
                        const next = new Set(prev);
                        if (next.has(id)) next.delete(id);
                        else next.add(id);
                        selectedIdsRef.current = next;
                        return next;
                      });
                    } else {
                      const next = new Set([id]);
                      selectedIdsRef.current = next;
                      setSelectedIds(next);
                      if (selectedFrameIdsRef.current.size > 0) {
                        const emptyFrames = new Set<string>();
                        selectedFrameIdsRef.current = emptyFrames;
                        setSelectedFrameIds(emptyFrames);
                      }
                      if (selectedShapeIdsRef.current.size > 0) {
                        const emptyShapes = new Set<string>();
                        selectedShapeIdsRef.current = emptyShapes;
                        setSelectedShapeIds(emptyShapes);
                      }
                      if (selectedStrokeIdsRef.current.size > 0) {
                        const emptyStrokes = new Set<string>();
                        selectedStrokeIdsRef.current = emptyStrokes;
                        setSelectedStrokeIds(emptyStrokes);
                      }
                      setShowBrushSettings(false);
                    }
                  }}
                  onUpdate={(updates: Partial<Card>) => handleUpdateCard(item.id, updates)}
                  onUpdateSilent={(updates: Partial<Card>) => (onUpdateItemSilent ?? onUpdateItem)(item.id, updates)}
                  onDuplicate={() => handleDuplicateCards([item.id])}
                  onAddChild={(pendingValue?: string) => handleAddChildForCard(item, pendingValue)}
                  onAddSibling={(pendingValue?: string) => handleAddSiblingForCard(item, pendingValue)}
                  onRelayoutMindmap={() => handleRelayoutMindmap(item.id)}
                  onDropMindmapNode={handleDropMindmapNode}
                  onExportMindmapMarkdown={() => handleExportMindmapMarkdown(item.id)}
                  onConvertTextToMindmap={() => handleConvertCardToMindmap(item)}
                  mindmapMeta={item.type === 'mindmap' ? mindmapVisualMetaMap.get(item.id) : undefined}
                  onDragStart={(rects: Rect[]) => {
                    draggedOriginsRef.current = Object.fromEntries(rects.flatMap(({ id, x, y }) => id ? [[id, { x, y }]] : []));
                  }}
                  handleCopy={handleCopy}
                  onDeleteItem={handleDeleteSingleCard}
                  onUpdateMultiple={handleUpdateMultipleItems}
                  onMoveCardsToGroup={handleMoveCardsFromCanvas}
                  onEdgeAutoPan={handleEdgeAutoPan}
                  allItemsRef={allItemsRef}
                  selectedIdsRef={selectedIdsRef}
                  selectedFrameIdsRef={selectedFrameIdsRef}
                  selectedShapeIdsRef={selectedShapeIdsRef}
                  selectedStrokeIdsRef={selectedStrokeIdsRef}
                  frameRectsRef={frameRectsRef}
                  hiddenCardIdsRef={hiddenCardIdsRef}
                  onSetGuides={setGuidesManually}
                  canvasScaleRef={canvasScaleRef}
                  snapMode={snapMode}
                  noOverlap={noOverlap}
                  autoLayout={autoLayout}
                  cardVisualGap={cardVisualGap}
                  editRequestToken={textEditRequest?.id === item.id ? textEditRequest.token : undefined}
                  onOpenLinkedGroup={onSetActiveGroup}
                  linkedGroupInfo={item.linkedGroupId ? linkedGroupSummaryMap.get(item.linkedGroupId) : undefined}
                  sidebarTasks={item.sidebarTodoList ? sidebarTasks : undefined}
                  onUpdateSidebarTask={onUpdateGroupProps}
                />
              );
            })}
          </motion.div>
        </motion.div>
    );
}
