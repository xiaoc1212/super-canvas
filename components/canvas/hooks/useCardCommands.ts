import React, { useCallback, useState } from 'react';
import { CANVAS_SIZE, type CanvasPlacementOptions, GRID_STEP, snapToGrid } from '../../../boardLayout';
import { type FolderContents, getFolderContents, hasFolderContents } from '../../../store/trash';
import { SecretItem as Card, normalizeSecretItem, ProjectGroup } from '../../../types';
import { getCanvasFootprint } from '../contentShared';
import { exportMindmapToMarkdown, findMindmapNavigationTarget, type ItemBatchMutation, parseMarkdownOutlineToMindmap, planAddMindmapNode, planDeleteMindmapNodes, planDropMindmapNode, planRelayoutMindmaps, planUpdateMindmapNode } from '../mindmapEngine';

export interface UseCardCommandsOptions {
    groupRef: React.RefObject<ProjectGroup>;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    snapMode: boolean;
    onAddItems: (items: Card[], options?: CanvasPlacementOptions) => void;
    onAddItem: (item: Card, options?: CanvasPlacementOptions) => void;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    autoLayout: boolean;
    applyAtomicItemMutation: (mutation: ItemBatchMutation) => void;
    taskTreeGroups: ProjectGroup[];
    handleDeleteSelectedDrawings: () => void;
    onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
}

export function useCardCommands({
  groupRef, selectedIdsRef, selectedFrameIdsRef, setSelectedFrameIds, snapMode, onAddItems, onAddItem,
  setSelectedIds, autoLayout, applyAtomicItemMutation, taskTreeGroups, handleDeleteSelectedDrawings,
  onUpdateItem,
}: UseCardCommandsOptions) {
    const handleDuplicateCards = useCallback((targetIds?: string[]) => {
      const currentItems = groupRef.current?.items || [];
      const idsSet = new Set(targetIds && targetIds.length > 0 ? targetIds : Array.from(selectedIdsRef.current));
      if (idsSet.size === 0) return;

      const sourceItems = currentItems.filter(i => idsSet.has(i.id) && !i.sidebarTodoList);
      if (sourceItems.length === 0) return;

      const idMap = new Map<string, string>();
      sourceItems.forEach(item => {
        idMap.set(item.id, crypto.randomUUID());
      });

      const placeCoord = (val: number) => snapMode ? snapToGrid(val) : Math.round(val);
      const offset = GRID_STEP * 2;
      const newItems: Card[] = sourceItems.map(item => normalizeSecretItem({
        ...item,
        id: idMap.get(item.id)!,
        parentId: item.parentId && idMap.has(item.parentId) ? idMap.get(item.parentId) : item.parentId,
        x: placeCoord((item.x ?? 0) + offset),
        y: placeCoord((item.y ?? 0) + offset),
        isNew: false,
      }));

      if (onAddItems) {
        onAddItems(newItems);
      } else {
        newItems.forEach(item => onAddItem(item));
      }
      const nextSelected = new Set(newItems.map(item => item.id));
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, [snapMode, onAddItems, onAddItem]);

    const handleAddChildForCard = useCallback((item: Card, pendingValue?: string) => {
      const currentItems = groupRef.current?.items || [];
      const newId = crypto.randomUUID();
      const plan = planAddMindmapNode(currentItems, item, 'child', {
        newId,
        autoLayout,
        anchorValueUpdate: pendingValue,
      });
      applyAtomicItemMutation(plan);

      const nextSelected = new Set([newId]);
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, [autoLayout, applyAtomicItemMutation]);

    const handleAddSiblingForCard = useCallback((item: Card, pendingValue?: string) => {
      const currentItems = groupRef.current?.items || [];
      const newId = crypto.randomUUID();
      const plan = planAddMindmapNode(currentItems, item, 'sibling', {
        newId,
        autoLayout,
        anchorValueUpdate: pendingValue,
      });
      applyAtomicItemMutation(plan);

      const nextSelected = new Set([newId]);
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, [autoLayout, applyAtomicItemMutation]);

    const handleRelayoutMindmap = useCallback((targetNodeId?: string) => {
      const currentItems = groupRef.current?.items || [];
      const plan = planRelayoutMindmaps(currentItems, targetNodeId);
      if (plan.updates && plan.updates.length > 0) {
        applyAtomicItemMutation(plan);
      }
    }, [applyAtomicItemMutation]);

    const handleDropMindmapNode = useCallback((
      draggedId: string,
      dropCenter: { x: number; y: number },
      targetParentId?: string | null
    ) => {
      const currentItems = groupRef.current?.items || [];
      const plan = planDropMindmapNode(currentItems, draggedId, dropCenter, {
        targetParentId,
        autoLayout,
      });
      if (plan.updates && plan.updates.length > 0) {
        applyAtomicItemMutation(plan);
      }
    }, [autoLayout, applyAtomicItemMutation]);

    const handleExportMindmapMarkdown = useCallback((nodeId: string) => {
      const currentItems = groupRef.current?.items || [];
      const md = exportMindmapToMarkdown(currentItems, nodeId);
      if (md) {
        navigator.clipboard.writeText(md);
      }
    }, []);

    const handleConvertCardToMindmap = useCallback((card: Card) => {
      const dim = getCanvasFootprint(card);
      const anchor = {
        x: Math.round((card.x ?? CANVAS_SIZE / 2) + dim.w + 80),
        y: Math.round(card.y ?? CANVAS_SIZE / 2),
      };
      const sourceMarkdown = (card.value || '').trim();
      const fallbackTitle = (card.label || '').trim() || '中心主题';
      const nodes = parseMarkdownOutlineToMindmap(
        sourceMarkdown,
        anchor,
        () => crypto.randomUUID(),
        fallbackTitle
      );
      if (nodes.length === 0) return;
      applyAtomicItemMutation({ add: nodes });
      const rootNode = nodes.find(n => !n.parentId) ?? nodes[0];
      const nextSelected = new Set([rootNode.id]);
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, [applyAtomicItemMutation]);

    const handleNavigateMindmap = useCallback((nodeId: string, direction: 'up' | 'down' | 'left' | 'right') => {
      const currentItems = groupRef.current?.items || [];
      const nextId = findMindmapNavigationTarget(currentItems, nodeId, direction);
      if (!nextId) return;
      const nextSelected = new Set([nextId]);
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, []);

    const handleDeleteCards = useCallback((ids: string[]) => {
      const currentItems = groupRef.current?.items || [];
      const plan = planDeleteMindmapNodes(currentItems, ids, { autoLayout });
      if (!plan.removeIds?.length) return;
      applyAtomicItemMutation(plan);

      const nextSelected = plan.nextFocusId ? new Set([plan.nextFocusId]) : new Set<string>();
      selectedIdsRef.current = nextSelected;
      setSelectedIds(nextSelected);
    }, [autoLayout, applyAtomicItemMutation]);

    const [pendingDelete, setPendingDelete] = useState<{
      names: string[];
      contents: FolderContents;
      confirm: () => void;
    } | null>(null);

    /** 选区里有非空文件夹时先确认；空文件夹与普通卡片直接删除 */
    const confirmFolderDelete = useCallback((ids: string[], confirm: () => void) => {
      const idSet = new Set(ids);
      const groups = taskTreeGroups ?? [];
      const folders = (groupRef.current?.items ?? []).flatMap(item => {
        if (!idSet.has(item.id) || item.type !== 'board' || !item.linkedGroupId) return [];
        const contents = getFolderContents(groups, item.linkedGroupId);
        return hasFolderContents(contents) ? [{ name: item.label || '未命名文件夹', contents }] : [];
      });
      if (folders.length === 0) {
        confirm();
        return;
      }
      setPendingDelete({
        names: folders.map(folder => folder.name),
        contents: {
          folders: folders.reduce((sum, folder) => sum + folder.contents.folders, 0),
          cards: folders.reduce((sum, folder) => sum + folder.contents.cards, 0),
          drawings: folders.reduce((sum, folder) => sum + folder.contents.drawings, 0),
        },
        confirm,
      });
    }, [taskTreeGroups]);

    const handleDeleteSingleCard = useCallback((itemId: string) => {
      confirmFolderDelete([itemId], () => handleDeleteCards([itemId]));
    }, [confirmFolderDelete, handleDeleteCards]);

    const handleDeleteSelection = useCallback(() => {
      const idSet = new Set(selectedIdsRef.current);
      if (selectedFrameIdsRef.current.size > 0) {
        (groupRef.current?.canvasFrames ?? []).forEach(frame => {
          if (selectedFrameIdsRef.current.has(frame.id) && frame.collapsed) {
            frame.cardIds.forEach(cardId => idSet.add(cardId));
          }
        });
      }
      const ids = Array.from(idSet);
      confirmFolderDelete(ids, () => {
        if (ids.length > 0) handleDeleteCards(ids);
        handleDeleteSelectedDrawings();
        if (selectedFrameIdsRef.current.size > 0) {
          const empty = new Set<string>();
          selectedFrameIdsRef.current = empty;
          setSelectedFrameIds(empty);
        }
      });
    }, [confirmFolderDelete, handleDeleteCards, handleDeleteSelectedDrawings, setSelectedFrameIds]);

    const handleUpdateCard = useCallback((itemId: string, updates: Partial<Card>) => {
      const currentItems = groupRef.current?.items || [];
      const target = currentItems.find(i => i.id === itemId);
      if (target?.type === 'mindmap') {
        const plan = planUpdateMindmapNode(currentItems, itemId, updates, { autoLayout });
        applyAtomicItemMutation(plan);
        return;
      }
      onUpdateItem(itemId, updates);
    }, [autoLayout, applyAtomicItemMutation, onUpdateItem]);

    return {
      handleDeleteSelection, handleDeleteCards, handleDuplicateCards, handleAddChildForCard,
      handleAddSiblingForCard, handleNavigateMindmap, handleUpdateCard, handleRelayoutMindmap,
      handleDropMindmapNode, handleExportMindmapMarkdown, handleConvertCardToMindmap, handleDeleteSingleCard,
      confirmFolderDelete, pendingDelete, setPendingDelete,
    };
}
