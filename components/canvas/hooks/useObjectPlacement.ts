import type { MotionValue } from 'motion/react';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type BoardActionContext, executeAction } from '../../../store/boardActions';
import type { ItemType } from '../../../types';
import { playThock } from '../../../utils/audio';
import {
  type PlacementState,
  type ScreenPoint,
  advancePlacementMove,
  beginButtonPress,
  buildGhostArrowPath,
  computeGhostScreenBox,
  computePlacementGeometry,
  isPointInCanvasDropArea,
  resolveButtonRelease,
  shouldKeepStampAfterCommit,
  shouldShowGhostArrow,
  shouldShowGhostPreview,
  toggleStampPlacement,
} from '../placementUtils';

const CHROME_SELECTOR = '.toolbar-container, .workspace-header, [data-frame-menu], [role="dialog"], [role="menu"]';

export interface UseObjectPlacementOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  cameraX: MotionValue<number>;
  cameraY: MotionValue<number>;
  canvasScaleMV: MotionValue<number>;
  cameraXRef: React.MutableRefObject<number>;
  cameraYRef: React.MutableRefObject<number>;
  canvasScaleRef: React.MutableRefObject<number>;
  isPanningRef: React.MutableRefObject<boolean>;
  snapMode: boolean;
  screenToCanvasPoint: (cx: number, cy: number) => { x: number; y: number };
  actionContext: BoardActionContext;
  onSelectCreated: (createdIds: string[]) => void;
  onClearSelection: () => void;
  onExitDrawingModes: () => void;
}

export function useObjectPlacement({
  containerRef,
  cameraX,
  cameraY,
  canvasScaleMV,
  cameraXRef,
  cameraYRef,
  canvasScaleRef,
  isPanningRef,
  snapMode,
  screenToCanvasPoint,
  actionContext,
  onSelectCreated,
  onClearSelection,
  onExitDrawingModes,
}: UseObjectPlacementOptions) {
  const [placement, setPlacement] = useState<PlacementState | null>(null);
  const placementRef = useRef<PlacementState | null>(null);
  const isCaptionWidthDraggingRef = useRef(false);

  const ghostCardWrapperRef = useRef<HTMLDivElement>(null);
  const ghostCardInnerRef = useRef<HTMLDivElement>(null);
  const ghostPathElRef = useRef<SVGPathElement>(null);

  const snapModeRef = useRef(snapMode);
  snapModeRef.current = snapMode;
  const actionContextRef = useRef(actionContext);
  actionContextRef.current = actionContext;
  const screenToCanvasRef = useRef(screenToCanvasPoint);
  screenToCanvasRef.current = screenToCanvasPoint;
  const onSelectCreatedRef = useRef(onSelectCreated);
  onSelectCreatedRef.current = onSelectCreated;
  const onClearSelectionRef = useRef(onClearSelection);
  onClearSelectionRef.current = onClearSelection;
  const onExitDrawingModesRef = useRef(onExitDrawingModes);
  onExitDrawingModesRef.current = onExitDrawingModes;

  const isPointerOverCanvasDropArea = useCallback(
    (clientX: number, clientY: number, target?: EventTarget | null): boolean => {
      const container = containerRef.current;
      if (!container) return false;
      const hitEl = target instanceof Element
        ? target
        : (typeof document !== 'undefined' ? document.elementFromPoint(clientX, clientY) : null);
      const isOverChrome = Boolean(hitEl?.closest(CHROME_SELECTOR));
      return isPointInCanvasDropArea(
        { x: clientX, y: clientY },
        container.getBoundingClientRect(),
        isOverChrome
      );
    },
    [containerRef]
  );

  const syncGhostDOM = useCallback(() => {
    const state = placementRef.current;
    const wrapper = ghostCardWrapperRef.current;
    const inner = ghostCardInnerRef.current;
    const pathEl = ghostPathElRef.current;
    const container = containerRef.current;

    const visible =
      !isCaptionWidthDraggingRef.current &&
      shouldShowGhostPreview(state, isPanningRef.current);

    if (wrapper) {
      wrapper.style.display = visible ? '' : 'none';
    }
    if (!visible || !state?.pointer || !container) {
      if (pathEl) pathEl.style.display = 'none';
      return;
    }

    const rect = container.getBoundingClientRect();
    const scale = canvasScaleRef.current || 1;
    const box = computeGhostScreenBox({
      type: state.type,
      pointer: state.pointer,
      inCanvas: state.inCanvas,
      containerRect: rect,
      cameraX: cameraXRef.current,
      cameraY: cameraYRef.current,
      scale,
      snapMode: snapModeRef.current,
    });

    if (wrapper) {
      wrapper.style.left = `${box.left}px`;
      wrapper.style.top = `${box.top}px`;
    }
    if (inner) {
      inner.style.transform = `scale(${scale})`;
    }
    if (pathEl) {
      if (shouldShowGhostArrow(state) && state.origin) {
        pathEl.style.display = '';
        pathEl.setAttribute(
          'd',
          buildGhostArrowPath(state.origin, { x: box.arrowTargetX, y: box.arrowTargetY })
        );
      } else {
        pathEl.style.display = 'none';
      }
    }
  }, [containerRef, cameraXRef, cameraYRef, canvasScaleRef, isPanningRef]);

  useLayoutEffect(() => {
    if (placementRef.current) {
      syncGhostDOM();
    }
  });

  // 缩放或相机变化时保持虚影与画布比例及吸附位置实时同步
  useEffect(() => {
    if (!placement || placement.phase === 'pending') return;
    const unsubX = cameraX.on('change', syncGhostDOM);
    const unsubY = cameraY.on('change', syncGhostDOM);
    const unsubScale = canvasScaleMV.on('change', syncGhostDOM);
    return () => {
      unsubX();
      unsubY();
      unsubScale();
    };
  }, [placement, cameraX, cameraY, canvasScaleMV, syncGhostDOM]);

  const commitCreation = useCallback(
    (
      type: ItemType,
      geometry: { x: number; y: number; width: number; height: number },
      autoEdit: boolean
    ) => {
      const res = executeAction(
        {
          type: 'create_card',
          cardType: type,
          position: { x: geometry.x, y: geometry.y },
          ...(type === 'caption' ? { width: geometry.width } : {}),
          autoEdit,
        },
        actionContextRef.current
      );
      if (res.createdIds && res.createdIds.length > 0) {
        onSelectCreatedRef.current(res.createdIds);
      }
      playThock('up');
    },
    []
  );

  const cancelPlacement = useCallback(() => {
    isCaptionWidthDraggingRef.current = false;
    if (!placementRef.current) return;
    placementRef.current = null;
    setPlacement(null);
  }, []);

  const handlePlacementButtonDown = useCallback((type: ItemType, cx: number, cy: number) => {
    onExitDrawingModesRef.current();
    isCaptionWidthDraggingRef.current = false;
    placementRef.current = beginButtonPress(placementRef.current, type, { x: cx, y: cy });
  }, []);

  const handlePlacementPointerMove = useCallback(
    (cx: number, cy: number, target?: EventTarget | null) => {
      const prev = placementRef.current;
      if (!prev) return;
      const inCanvas = isPointerOverCanvasDropArea(cx, cy, target);
      const next = advancePlacementMove(prev, { x: cx, y: cy }, inCanvas);
      placementRef.current = next;

      if (prev.phase === 'pending' && next?.phase === 'dragging') {
        onClearSelectionRef.current();
        playThock('down');
        setPlacement(next);
        return;
      }

      if (next && (next.phase === 'dragging' || next.phase === 'stamp')) {
        syncGhostDOM();
      }
    },
    [isPointerOverCanvasDropArea, syncGhostDOM]
  );

  const handlePlacementButtonRelease = useCallback(
    (cx: number, cy: number, target?: EventTarget | null) => {
      const prev = placementRef.current;
      if (!prev || (prev.phase !== 'pending' && prev.phase !== 'dragging')) return;

      const validDrop = isPointerOverCanvasDropArea(cx, cy, target);
      const { nextState, action } = resolveButtonRelease(prev, { x: cx, y: cy }, validDrop);
      placementRef.current = nextState;
      setPlacement(nextState);

      if (action === 'enter-stamp') {
        onClearSelectionRef.current();
        playThock('down');
        return;
      }

      if (action === 'drop') {
        const canvasPoint = screenToCanvasRef.current(cx, cy);
        const geo = computePlacementGeometry({
          type: prev.type,
          canvasPoint,
          snapMode: snapModeRef.current,
          scale: canvasScaleRef.current || 1,
        });
        commitCreation(prev.type, geo, true);
      }
    },
    [isPointerOverCanvasDropArea, canvasScaleRef, commitCreation]
  );

  const handleToggleStamp = useCallback(
    (type: ItemType, pointer: ScreenPoint | null) => {
      const current = placementRef.current;
      const isTurningOff = current?.phase === 'stamp' && current.type === type;
      if (!isTurningOff) {
        onExitDrawingModesRef.current();
        onClearSelectionRef.current();
      }
      isCaptionWidthDraggingRef.current = false;
      const inCanvas = pointer ? isPointerOverCanvasDropArea(pointer.x, pointer.y) : false;
      const next = toggleStampPlacement(current, type, pointer, inCanvas);
      placementRef.current = next;
      setPlacement(next);
    },
    [isPointerOverCanvasDropArea]
  );

  const handleStampCommit = useCallback(
    (geometry: { x: number; y: number; width: number; height: number }, shiftKey: boolean) => {
      const current = placementRef.current;
      if (!current || current.phase !== 'stamp') return;
      const keepStamp = shouldKeepStampAfterCommit(current.type, shiftKey);
      isCaptionWidthDraggingRef.current = false;
      if (!keepStamp) {
        placementRef.current = null;
        setPlacement(null);
      }
      commitCreation(current.type, geometry, !keepStamp);
      if (keepStamp) {
        syncGhostDOM();
      }
    },
    [commitCreation, syncGhostDOM]
  );

  const handleCaptionWidthDragChange = useCallback(
    (active: boolean) => {
      isCaptionWidthDraggingRef.current = active;
      syncGhostDOM();
    },
    [syncGhostDOM]
  );

  const activePlacementType: ItemType | null =
    placement && placement.phase !== 'pending' ? placement.type : null;

  return {
    placement,
    placementRef,
    activePlacementType,
    ghostCardWrapperRef,
    ghostCardInnerRef,
    ghostPathElRef,
    syncGhostDOM,
    cancelPlacement,
    handlePlacementButtonDown,
    handlePlacementPointerMove,
    handlePlacementButtonRelease,
    handleToggleStamp,
    handleStampCommit,
    handleCaptionWidthDragChange,
  };
}
