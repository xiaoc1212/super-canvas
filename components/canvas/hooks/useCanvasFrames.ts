import React, { useCallback, useMemo, useRef } from 'react';
import { CanvasFrame, SecretItem as Card, ProjectGroup } from '../../../types';
import { type FrameRectEntry, getCanvasFrameBounds, getDisplayedFrameBounds, groupCanvasCards } from '../../../utils/canvasFrames';
import { getCachedCardSize } from '../canvasPerfStore';
import { getCanvasFootprint } from '../contentShared';
import { buildMindmapVisualMetaMap, getCollapsedMindmapDescendantIds } from '../mindmapEngine';

export interface UseCanvasFramesOptions {
    group: ProjectGroup;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    groupRef: React.RefObject<ProjectGroup>;
    groupUpdaterRef: React.RefObject<(groupId: string, props: Record<string, any>) => void>;
}

export function useCanvasFrames({
  group, selectedFrameIdsRef, setSelectedFrameIds, selectedIdsRef, setSelectedIds, selectedShapeIdsRef,
  setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds, setShowBrushSettings, groupRef,
  groupUpdaterRef,
}: UseCanvasFramesOptions) {
    const hiddenCardIds = useMemo(() => {
      const hidden = new Set(
        (group?.canvasFrames ?? []).filter(frame => frame.collapsed).flatMap(frame => frame.cardIds)
      );
      const collapsedMindmapIds = getCollapsedMindmapDescendantIds(group?.items ?? []);
      collapsedMindmapIds.forEach(id => hidden.add(id));
      return hidden;
    }, [group?.canvasFrames, group?.items]);
    const hiddenCardIdsRef = useRef(hiddenCardIds);
    hiddenCardIdsRef.current = hiddenCardIds;
    const mindmapVisualMetaMap = useMemo(
      () => buildMindmapVisualMetaMap(group?.items ?? []),
      [group?.items]
    );
    const canvasItems = useMemo(() => (group?.items ?? []).filter(item => !hiddenCardIds.has(item.id)), [group?.items, hiddenCardIds]);

    const frameRects = useMemo<FrameRectEntry[]>(() => {
      const byId = new Map((group?.items ?? []).map(item => [item.id, item]));
      return (group?.canvasFrames ?? []).flatMap(frame => {
        const bounds = getCanvasFrameBounds(frame.cardIds.flatMap(id => {
          const item = byId.get(id);
          if (!item) return [];
          const dim = getCanvasFootprint(item);
          const cached = getCachedCardSize(item.id);
          return [{ x: item.x ?? 0, y: item.y ?? 0, w: item.width ?? cached?.w ?? dim.w, h: item.height ?? cached?.h ?? dim.h }];
        }));
        return bounds ? [{ frame, bounds }] : [];
      });
    }, [group?.canvasFrames, group?.items]);
    const frameRectsRef = useRef<FrameRectEntry[]>(frameRects);
    frameRectsRef.current = frameRects;

    const fitItems = useMemo<Card[]>(() => [...canvasItems, ...frameRects.map(({ frame, bounds }) => {
      const rect = getDisplayedFrameBounds(bounds, frame.collapsed);
      return { id: frame.id, label: frame.title, type: 'text' as const, value: '', x: rect.x, y: rect.y, width: rect.w, height: rect.h };
    })], [canvasItems, frameRects]);
    const fitItemsRef = useRef(fitItems);
    fitItemsRef.current = fitItems;

    const selectFrame = useCallback((id: string | null, additive = false) => {
      if (!id) {
        if (selectedFrameIdsRef.current.size) {
          const none = new Set<string>();
          selectedFrameIdsRef.current = none;
          setSelectedFrameIds(none);
        }
        return;
      }

      if (additive) {
        const nextFrames = new Set(selectedFrameIdsRef.current);
        const removing = nextFrames.has(id);
        if (removing) nextFrames.delete(id);
        else nextFrames.add(id);
        selectedFrameIdsRef.current = nextFrames;
        setSelectedFrameIds(nextFrames);

        const targetFrame = groupRef.current?.canvasFrames?.find(frame => frame.id === id);
        if (targetFrame && !targetFrame.collapsed) {
          const nextCards = new Set(selectedIdsRef.current);
          targetFrame.cardIds.forEach(cardId => {
            if (hiddenCardIdsRef.current.has(cardId)) return;
            if (removing) nextCards.delete(cardId);
            else nextCards.add(cardId);
          });
          selectedIdsRef.current = nextCards;
          setSelectedIds(nextCards);
        }
        return;
      }

      const nextFrames = new Set([id]);
      selectedFrameIdsRef.current = nextFrames;
      setSelectedFrameIds(nextFrames);
      const none = new Set<string>();
      if (selectedIdsRef.current.size) {
        selectedIdsRef.current = none;
        setSelectedIds(none);
      }
      if (selectedShapeIdsRef.current.size) {
        selectedShapeIdsRef.current = none;
        setSelectedShapeIds(none);
      }
      if (selectedStrokeIdsRef.current.size) {
        selectedStrokeIdsRef.current = none;
        setSelectedStrokeIds(none);
      }
      setShowBrushSettings(false);
    }, []);

    const updateFrame = useCallback((frameId: string, updates: Partial<CanvasFrame> | null) => {
      const current = groupRef.current;
      if (!current?.canvasFrames || !groupUpdaterRef.current) return;
      const canvasFrames = updates
        ? current.canvasFrames.map(frame => frame.id === frameId ? { ...frame, ...updates } : frame)
        : current.canvasFrames.filter(frame => frame.id !== frameId);
      groupUpdaterRef.current(current.id, { canvasFrames });
    }, []);

    const createCanvasFrame = useCallback((cardIds: string[]) => {
      const current = groupRef.current;
      if (!current || !groupUpdaterRef.current) return;
      const chosen = new Set(cardIds);
      const cards = current.items.filter(item => chosen.has(item.id) && !hiddenCardIdsRef.current.has(item.id));
      if (cards.length < 2) return;
      const bounds = getCanvasFrameBounds(cards.map(item => {
        const dim = getCanvasFootprint(item);
        return { x: item.x ?? 0, y: item.y ?? 0, ...dim };
      }));
      if (!bounds) return;
      const currentFrames = current.canvasFrames ?? [];
      const titles = new Set(currentFrames.map(frame => frame.title));
      let number = 1;
      while (titles.has(`分组 ${number}`)) number++;
      const frame = {
        id: crypto.randomUUID(), title: `分组 ${number}`,
        x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h, cardIds: cards.map(item => item.id),
      };
      groupUpdaterRef.current(current.id, { canvasFrames: groupCanvasCards(currentFrames, frame) });
      selectFrame(frame.id);
    }, [selectFrame]);

    return {
      canvasItems, fitItemsRef, hiddenCardIdsRef, selectFrame, updateFrame, fitItems, createCanvasFrame,
      frameRects, frameRectsRef, mindmapVisualMetaMap,
    };
}
