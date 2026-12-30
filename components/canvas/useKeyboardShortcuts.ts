/**
 * useKeyboardShortcuts.ts
 * 画板全局键盘快捷键处理 — 自定义 Hook
 * 提取自 ContentArea.tsx
 *
 * 处理：Delete/Backspace 删除、Ctrl+C/X 复制/剪切、Enter/F2 编辑文本卡片
 */
import { useEffect } from 'react';
import type { CanvasFrame, DrawingShape, DrawingStroke, SecretItem as Card } from '../../types';
import { isCanvasCovered } from '../../utils/canvasShortcuts';

interface UseKeyboardShortcutsOptions {
  viewMode: 'list' | 'grid' | 'canvas';
  /** 当前选中 ID 集合（React state，用于 effect deps） */
  selectedIds: Set<string>;
  /** selectedIds 的 ref 镜像（用于事件处理器中避免 stale closure） */
  selectedIdsRef: React.MutableRefObject<Set<string>>;
  /** 当前选中的分组面板 ID 集合 */
  selectedFrameIdsRef?: React.MutableRefObject<Set<string>>;
  setSelectedFrameIds?: React.Dispatch<React.SetStateAction<Set<string>>>;
  /** 当前选中的形状 ID 集合（ref 镜像） */
  selectedShapeIdsRef?: React.MutableRefObject<Set<string>>;
  setSelectedShapeIds?: React.Dispatch<React.SetStateAction<Set<string>>>;
  /** 当前选中的笔迹 ID 集合（ref 镜像） */
  selectedStrokeIdsRef?: React.MutableRefObject<Set<string>>;
  setSelectedStrokeIds?: React.Dispatch<React.SetStateAction<Set<string>>>;
  onDeleteSelectedDrawings?: () => void;
  /** group 的 ref（用于获取最新 items / shapes / strokes / canvasFrames） */
  groupRef: React.MutableRefObject<{ items: Card[]; shapes?: DrawingShape[]; strokes?: DrawingStroke[]; canvasFrames?: CanvasFrame[] } | null>;
  hiddenCardIdsRef?: React.MutableRefObject<Set<string>>;
  /** 删除当前选区（卡片与手绘），由画布负责确认 */
  onDeleteSelection: () => void;
  /** 剪切后的删除，不再确认 */
  onDeleteItems: (ids: string[]) => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setTextEditRequest: React.Dispatch<React.SetStateAction<{ id: string; token: number } | null>>;
  onDuplicateCards?: (targetIds?: string[]) => void;
  onDuplicateDrawings?: () => void;
  onAddMindmapChild?: (item: Card) => void;
  onAddMindmapSibling?: (item: Card) => void;
  onNavigateMindmap?: (nodeId: string, direction: 'up' | 'down' | 'left' | 'right') => void;
}

export function useKeyboardShortcuts({
  viewMode, selectedIds, selectedIdsRef, selectedFrameIdsRef, setSelectedFrameIds, selectedShapeIdsRef,
  setSelectedShapeIds, selectedStrokeIdsRef, setSelectedStrokeIds, onDeleteSelectedDrawings, groupRef,
  hiddenCardIdsRef, onDeleteSelection, onDeleteItems, setSelectedIds, setTextEditRequest,
  onDuplicateCards, onDuplicateDrawings, onAddMindmapChild, onAddMindmapSibling, onNavigateMindmap,
}: UseKeyboardShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable) return;
      if (isCanvasCovered()) return;

      // Escape：取消卡片、分组面板、形状与笔迹选中
      if (
        e.key === 'Escape' &&
        viewMode === 'canvas' &&
        (selectedIdsRef.current.size > 0 ||
          (selectedFrameIdsRef?.current.size ?? 0) > 0 ||
          (selectedShapeIdsRef?.current.size ?? 0) > 0 ||
          (selectedStrokeIdsRef?.current.size ?? 0) > 0)
      ) {
        if (selectedIdsRef.current.size > 0) {
          const empty = new Set<string>();
          selectedIdsRef.current = empty;
          setSelectedIds(empty);
        }
        if (selectedFrameIdsRef && setSelectedFrameIds && selectedFrameIdsRef.current.size > 0) {
          const emptyFrames = new Set<string>();
          selectedFrameIdsRef.current = emptyFrames;
          setSelectedFrameIds(emptyFrames);
        }
        if (selectedShapeIdsRef && setSelectedShapeIds && selectedShapeIdsRef.current.size > 0) {
          const emptyShapes = new Set<string>();
          selectedShapeIdsRef.current = emptyShapes;
          setSelectedShapeIds(emptyShapes);
        }
        if (selectedStrokeIdsRef && setSelectedStrokeIds && selectedStrokeIdsRef.current.size > 0) {
          const emptyStrokes = new Set<string>();
          selectedStrokeIdsRef.current = emptyStrokes;
          setSelectedStrokeIds(emptyStrokes);
        }
        return;
      }

      // Ctrl/Cmd + A：全选画布卡片、分组面板、形状与笔迹
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && viewMode === 'canvas') {
        const items = (groupRef.current?.items || []).filter(item => !hiddenCardIdsRef?.current.has(item.id));
        const frames = groupRef.current?.canvasFrames || [];
        const shapes = groupRef.current?.shapes || [];
        const strokes = groupRef.current?.strokes || [];
        if (items.length > 0 || frames.length > 0 || shapes.length > 0 || strokes.length > 0) {
          e.preventDefault();
          const allIds = new Set(items.map((i: Card) => i.id));
          selectedIdsRef.current = allIds;
          setSelectedIds(allIds);
          if (selectedFrameIdsRef && setSelectedFrameIds) {
            const allFrameIds = new Set(frames.map(f => f.id));
            selectedFrameIdsRef.current = allFrameIds;
            setSelectedFrameIds(allFrameIds);
          }
          if (selectedShapeIdsRef && setSelectedShapeIds) {
            const allShapeIds = new Set(shapes.map((s: DrawingShape) => s.id));
            selectedShapeIdsRef.current = allShapeIds;
            setSelectedShapeIds(allShapeIds);
          }
          if (selectedStrokeIdsRef && setSelectedStrokeIds) {
            const allStrokeIds = new Set(strokes.map((st: DrawingStroke) => st.id));
            selectedStrokeIdsRef.current = allStrokeIds;
            setSelectedStrokeIds(allStrokeIds);
          }
        }
        return;
      }

      // Ctrl/Cmd + D：快速复制选中卡片、形状与笔迹（Duplicate）
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && viewMode === 'canvas') {
        const hasCards = selectedIdsRef.current.size > 0;
        const hasDrawings =
          (selectedShapeIdsRef?.current.size ?? 0) > 0 ||
          (selectedStrokeIdsRef?.current.size ?? 0) > 0;
        if (hasCards || hasDrawings) {
          e.preventDefault();
          if (hasCards && onDuplicateCards) onDuplicateCards();
          if (hasDrawings && onDuplicateDrawings) onDuplicateDrawings();
        }
        return;
      }

      // 单选卡片时的思维导图快捷键（Tab 添加子节点 / Enter 添加同级节点）及通用编辑快捷键（F2 / Enter）
      if (viewMode === 'canvas' && selectedIdsRef.current.size === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const selectedId = Array.from(selectedIdsRef.current)[0];
        const selectedItem = groupRef.current?.items.find((item: Card) => item.id === selectedId);
        if (selectedItem) {
          if (selectedItem.type === 'mindmap') {
            if (e.key === 'Tab' && onAddMindmapChild) {
              e.preventDefault();
              onAddMindmapChild(selectedItem);
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey && onAddMindmapSibling) {
              e.preventDefault();
              onAddMindmapSibling(selectedItem);
              return;
            }
            if (e.key === 'F2') {
              e.preventDefault();
              setTextEditRequest({ id: selectedId, token: Date.now() });
              return;
            }
            if (
              onNavigateMindmap &&
              (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            ) {
              e.preventDefault();
              const dirMap = {
                ArrowUp: 'up',
                ArrowDown: 'down',
                ArrowLeft: 'left',
                ArrowRight: 'right',
              } as const;
              onNavigateMindmap(selectedId, dirMap[e.key]);
              return;
            }
          } else if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            setTextEditRequest({ id: selectedId, token: Date.now() });
            return;
          }
        }
      }

      // Delete / Backspace：删除选中卡片、选中形状与选中笔迹（以及多选中的折叠分组）
      if ((e.key === 'Delete' || e.key === 'Backspace') && viewMode === 'canvas') {
        const hasSelection = selectedIdsRef.current.size > 0 ||
          (selectedFrameIdsRef?.current.size ?? 0) > 1 ||
          (selectedShapeIdsRef?.current.size ?? 0) > 0 ||
          (selectedStrokeIdsRef?.current.size ?? 0) > 0;
        if (hasSelection) {
          e.preventDefault();
          onDeleteSelection();
        }
      }

      // Ctrl/Cmd + C：复制选中卡片、形状与笔迹
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (groupRef.current) {
          const items = groupRef.current.items.filter((i: Card) => selectedIdsRef.current.has(i.id) && !i.sidebarTodoList);
          const shapes = (groupRef.current.shapes || []).filter(s => selectedShapeIdsRef?.current.has(s.id));
          const strokes = (groupRef.current.strokes || []).filter(st => selectedStrokeIdsRef?.current.has(st.id));
          if (items.length > 0 || shapes.length > 0 || strokes.length > 0) {
            navigator.clipboard.writeText(
              JSON.stringify({
                source: 'super-canvas',
                items,
                ...(shapes.length > 0 ? { shapes } : {}),
                ...(strokes.length > 0 ? { strokes } : {}),
              })
            );
          }
        }
      }

      // Ctrl/Cmd + X：剪切（复制 + 删除）
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        if (groupRef.current && viewMode === 'canvas') {
          const items = groupRef.current.items.filter((i: Card) => selectedIdsRef.current.has(i.id) && !i.sidebarTodoList);
          const shapes = (groupRef.current.shapes || []).filter(s => selectedShapeIdsRef?.current.has(s.id));
          const strokes = (groupRef.current.strokes || []).filter(st => selectedStrokeIdsRef?.current.has(st.id));
          if (items.length > 0 || shapes.length > 0 || strokes.length > 0) {
            navigator.clipboard.writeText(
              JSON.stringify({
                source: 'super-canvas',
                items,
                ...(shapes.length > 0 ? { shapes } : {}),
                ...(strokes.length > 0 ? { strokes } : {}),
              })
            );
            if (items.length > 0) onDeleteItems(items.map(item => item.id));
            if ((shapes.length > 0 || strokes.length > 0) && onDeleteSelectedDrawings) {
              onDeleteSelectedDrawings();
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  // 通过 selectedIdsRef 读取最新选区，避免框选期间频繁解绑/重绑全局键盘事件
  }, [
    viewMode,
    onDeleteSelection,
    onDeleteItems,
    selectedIdsRef,
    selectedFrameIdsRef,
    setSelectedFrameIds,
    selectedShapeIdsRef,
    setSelectedShapeIds,
    selectedStrokeIdsRef,
    setSelectedStrokeIds,
    onDeleteSelectedDrawings,
    groupRef,
    hiddenCardIdsRef,
    setSelectedIds,
    setTextEditRequest,
    onDuplicateCards,
    onDuplicateDrawings,
    onAddMindmapChild,
    onAddMindmapSibling,
    onNavigateMindmap,
  ]);
}
