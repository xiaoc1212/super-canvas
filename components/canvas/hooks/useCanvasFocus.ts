import React, { useCallback, useEffect, useRef } from 'react';
import { type Rect, CANVAS_SIZE } from '../../../boardLayout';
import { CanvasFrame, ProjectGroup } from '../../../types';
import { getCanvasFrameBounds, getDisplayedFrameBounds } from '../../../utils/canvasFrames';
import { getCanvasFootprint } from '../contentShared';

export interface UseCanvasFocusOptions {
    outerScrollRef: React.RefObject<HTMLDivElement>;
    canvasScaleRef: React.MutableRefObject<number>;
    setCameraTransform: (x: number, y: number, scale?: number) => { x: number; y: number; };
    groupRef: React.RefObject<ProjectGroup>;
    viewMode: "grid" | "canvas";
    setViewMode: (next: "grid" | "canvas" | ((previous: "grid" | "canvas") => "grid" | "canvas")) => void;
    selectFrame: (id: string | null, additive?: boolean) => void;
    updateFrame: (frameId: string, updates: Partial<CanvasFrame> | null) => void;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setIsAdding: React.Dispatch<React.SetStateAction<boolean>>;
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setRenamingFrameId: React.Dispatch<React.SetStateAction<string | null>>;
    setFrameMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; frameId?: string; cardIds?: string[]; canvasPoint?: { x: number; y: number; }; } | null>>;
    setTextEditRequest: React.Dispatch<React.SetStateAction<{ id: string; token: number; } | null>>;
    group: ProjectGroup;
}

export function useCanvasFocus({
  outerScrollRef, canvasScaleRef, setCameraTransform, groupRef, viewMode, setViewMode, selectFrame,
  updateFrame, selectedFrameIdsRef, setSelectedFrameIds, selectedIdsRef, setSelectedIds, setIsAdding,
  selectedShapeIdsRef, setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds, setRenamingFrameId,
  setFrameMenu, setTextEditRequest, group,
}: UseCanvasFocusOptions) {
    const pendingFocusItemIdRef = useRef<string | null>(null);
    const pendingFocusFrameIdRef = useRef<string | null>(null);

    const focusRect = useCallback((bounds: Rect) => {
      const container = outerScrollRef.current;
      if (!container) return;
      const scale = canvasScaleRef.current || 1;
      setCameraTransform(container.clientWidth / 2 - (bounds.x + bounds.w / 2) * scale,
        container.clientHeight / 2 - (bounds.y + bounds.h / 2) * scale, scale);
    }, [canvasScaleRef, setCameraTransform]);

    const focusFrameOnCanvas = useCallback((frameId: string) => {
      const current = groupRef.current;
      const frame = current?.canvasFrames?.find(entry => entry.id === frameId);
      if (!current || !frame) return;
      const ids = new Set(frame.cardIds);
      const bounds = getCanvasFrameBounds(current.items.filter(item => ids.has(item.id)).map(item => ({
        x: item.x ?? 0, y: item.y ?? 0, ...getCanvasFootprint(item),
      })));
      if (!bounds) return;
      if (viewMode !== 'canvas') setViewMode('canvas');
      selectFrame(frame.id);
      requestAnimationFrame(() => focusRect(getDisplayedFrameBounds(bounds, frame.collapsed)));
    }, [focusRect, selectFrame, viewMode]);

    const focusItemOnCanvas = useCallback((itemId: string) => {
      const currentGroup = groupRef.current;
      if (!currentGroup) return false;
      const targetItem = currentGroup.items.find(i => i.id === itemId);
      if (!targetItem) return false;
      const collapsed = currentGroup.canvasFrames?.find(frame => frame.collapsed && frame.cardIds.includes(itemId));
      if (collapsed) updateFrame(collapsed.id, { collapsed: false });
      const emptyFrames = new Set<string>();
      selectedFrameIdsRef.current = emptyFrames;
      setSelectedFrameIds(emptyFrames);

      const nextSelected = new Set([itemId]);
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);

      const container = outerScrollRef.current;
      if (container && viewMode === 'canvas') {
        const rect = container.getBoundingClientRect();
        const scale = canvasScaleRef.current || 1;
        const footprint = getCanvasFootprint(targetItem);
        const centerX = (targetItem.x ?? CANVAS_SIZE / 2) + footprint.w / 2;
        const centerY = (targetItem.y ?? CANVAS_SIZE / 2) + footprint.h / 2;
        const nextCamX = rect.width / 2 - centerX * scale;
        const nextCamY = rect.height / 2 - centerY * scale;
        setCameraTransform(nextCamX, nextCamY, scale);
      }
      return true;
    }, [canvasScaleRef, setCameraTransform, updateFrame, viewMode]);

    useEffect(() => {
      const handleFocusEvent = (e: Event) => {
        const detail = (e as CustomEvent<{ groupId: string; itemId: string }>).detail;
        if (!detail?.itemId) return;
        if (groupRef.current && groupRef.current.id === detail.groupId) {
          setTimeout(() => focusItemOnCanvas(detail.itemId), 0);
        } else {
          pendingFocusItemIdRef.current = detail.itemId;
        }
      };
      window.addEventListener('focus-canvas-item', handleFocusEvent);
      return () => window.removeEventListener('focus-canvas-item', handleFocusEvent);
    }, [focusItemOnCanvas]);

    useEffect(() => {
      const handleFocus = (event: Event) => {
        const detail = (event as CustomEvent<{ groupId: string; frameId: string }>).detail;
        if (!detail?.frameId) return;
        if (groupRef.current?.id === detail.groupId) setTimeout(() => focusFrameOnCanvas(detail.frameId), 0);
        else pendingFocusFrameIdRef.current = detail.frameId;
      };
      window.addEventListener('focus-canvas-frame', handleFocus);
      return () => window.removeEventListener('focus-canvas-frame', handleFocus);
    }, [focusFrameOnCanvas]);

    useEffect(() => {
      setIsAdding(false);
      const emptyShapes = new Set<string>();
      selectedShapeIdsRef.current = emptyShapes;
      setSelectedShapeIds(prev => prev.size === 0 ? prev : emptyShapes);
      const emptyStrokes = new Set<string>();
      selectedStrokeIdsRef.current = emptyStrokes;
      setSelectedStrokeIds(prev => prev.size === 0 ? prev : emptyStrokes);
      const emptyFrames = new Set<string>();
      selectedFrameIdsRef.current = emptyFrames;
      setSelectedFrameIds(prev => prev.size === 0 ? prev : emptyFrames);
      setRenamingFrameId(null);
      setFrameMenu(null);
      if (pendingFocusFrameIdRef.current) {
        const id = pendingFocusFrameIdRef.current;
        pendingFocusFrameIdRef.current = null;
        setTimeout(() => focusFrameOnCanvas(id), 0);
      }
      if (pendingFocusItemIdRef.current) {
        const targetId = pendingFocusItemIdRef.current;
        pendingFocusItemIdRef.current = null;
        setTimeout(() => focusItemOnCanvas(targetId), 0);
      } else {
        setSelectedIds(prev => prev.size === 0 ? prev : new Set());
      }
      setTextEditRequest(null);
    }, [group?.id, focusItemOnCanvas, focusFrameOnCanvas]);

    return {
        focusItemOnCanvas,
    };
}
