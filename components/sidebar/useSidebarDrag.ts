import React, { useEffect, useRef } from 'react';
import { type Project, type ProjectGroup } from '../../types';
import { getDragState, resetDragState, setDragState } from './sidebarDragStore';
import { getSelectedKeys, groupKey, itemKey } from './sidebarSelection';
import { type DropPosition } from './sidebarTree';

/** 拖动的行属于多选时，整组一起移动 */
const isBulkDrag = (key: string) => getSelectedKeys().size > 1 && getSelectedKeys().has(key);

/** 拖着内容停在文件夹上多久后自动展开 */
const SPRING_OPEN_MS = 600;

export interface UseSidebarDragOptions {
    scrollContainerRef: React.RefObject<HTMLDivElement>;
    activeProject: Project;
    onMoveGroupItem: (projectId: string, sourceGroupId: string, itemId: string, targetGroupId: string) => void;
    setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
    onMoveGroup: (projectId: string, groupId: string, targetGroupId: string | null, position: "before" | "after" | "child") => void;
    activeTree: any;
    onMoveSelection: (targetGroupId: string) => void;
}

export function useSidebarDrag({ scrollContainerRef, activeProject, onMoveGroupItem, setExpanded, onMoveGroup, activeTree, onMoveSelection }: UseSidebarDragOptions) {
    // ── Drag & Drop State ──
    const dragCounterRef = useRef(0);
    const hoverRef = useRef<{ id: string | null; timer?: ReturnType<typeof setTimeout> }>({ id: null });
    const holdOver = (id: string | null) => {
      if (hoverRef.current.id === id) return;
      clearTimeout(hoverRef.current.timer);
      hoverRef.current = { id, timer: id ? setTimeout(() => setExpanded(prev => prev[id] === false ? { ...prev, [id]: true } : prev), SPRING_OPEN_MS) : undefined };
    };

    // 从画布拖卡片到左侧时，由画布通知停在哪个文件夹上
    useEffect(() => {
      const onHover = (event: Event) => holdOver((event as CustomEvent<string | null>).detail);
      window.addEventListener('sidebar-drop-hover', onHover);
      return () => {
        window.removeEventListener('sidebar-drop-hover', onHover);
        holdOver(null);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isDescendant = (groupId: string, potentialAncestorId: string, childrenMap: Map<string, ProjectGroup[]>): boolean => {
      const check = (id: string): boolean => {
        const children = childrenMap.get(id) || [];
        return children.some(c => c.id === groupId || check(c.id));
      };
      return check(potentialAncestorId);
    };

    const handleDragStart = (e: React.DragEvent, groupId: string) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', groupId);
      setTimeout(() => {
        setDragState({ dragId: groupId, dragKind: isBulkDrag(groupKey(groupId)) ? 'bulk' : 'group', sourceGroupId: null, targetId: null, position: null });
      }, 0);
    };

    const handleItemDragStart = (e: React.DragEvent, sourceGroupId: string, itemId: string) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', itemId);
      setTimeout(() => {
        setDragState({ dragId: itemId, dragKind: isBulkDrag(itemKey(sourceGroupId, itemId)) ? 'bulk' : 'item', sourceGroupId, targetId: null, position: null });
      }, 0);
    };

    const handleDragOver = (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';

      const dragState = getDragState();
      if (!dragState.dragId || dragState.dragId === targetId) return;
      holdOver(targetId);

      if (dragState.dragKind !== 'group') {
        if (dragState.targetId !== targetId || dragState.position !== 'child') {
          setDragState({ targetId, position: 'child' });
        }
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const ratio = y / rect.height;

      let position: DropPosition;
      if (ratio < 0.25) {
        position = 'before';
      } else if (ratio > 0.75) {
        position = 'after';
      } else {
        position = 'child';
      }

      if (dragState.targetId !== targetId || dragState.position !== position) {
        setDragState({ targetId, position });
      }
    };

    const handleDragEnter = (e: React.DragEvent) => {
      e.preventDefault();
      dragCounterRef.current++;
    };

    const handleDragLeave = () => {
      dragCounterRef.current--;
      if (dragCounterRef.current <= 0) {
        dragCounterRef.current = 0;
        holdOver(null);
        setDragState({ targetId: null, position: null });
      }
    };

    const handleContainerDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      const container = scrollContainerRef.current;
      if (!container || !getDragState().dragId) return;

      const rect = container.getBoundingClientRect();
      const y = e.clientY - rect.top;
      const threshold = 60;
      const maxScrollSpeed = 15;

      if (y < threshold) {
        container.scrollTop -= maxScrollSpeed;
      } else if (y > rect.height - threshold) {
        container.scrollTop += maxScrollSpeed;
      }
    };

    const handleDrop = (e: React.DragEvent, targetId: string) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      holdOver(null);

      const { dragId: sourceId, dragKind, sourceGroupId, position } = getDragState();
      resetDragState();

      if (!sourceId || !activeProject) return;

      if (dragKind === 'bulk') {
        onMoveSelection(targetId);
        return;
      }

      if (dragKind === 'item') {
        if (sourceGroupId && sourceGroupId !== targetId && onMoveGroupItem) {
          onMoveGroupItem(activeProject.id, sourceGroupId, sourceId, targetId);
          setExpanded(prev => ({ ...prev, [targetId]: true }));
        }
        return;
      }

      if (!position || sourceId === targetId || !onMoveGroup) return;

      if (position === 'child' && activeTree) {
        if (isDescendant(targetId, sourceId, activeTree.childrenMap)) return;
      }

      onMoveGroup(activeProject.id, sourceId, targetId, position);
    };

    const handleDragEnd = () => {
      holdOver(null);
      dragCounterRef.current = 0;
      resetDragState();
    };

    return {
      handleItemDragStart, handleDragEnd, handleDragStart, handleDragOver, handleDragEnter,
      handleDragLeave, handleDrop, handleContainerDragOver,
    };
}
