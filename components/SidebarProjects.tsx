import {
  Check,
  ChevronsDownUp, ChevronsUpDown,
  Layers,
  ListTree,
  FolderPlus,
  History,
  Keyboard,
  ListChecks,
  MoreHorizontal,
  Plus,
  Search,
  Trash2
} from 'lucide-react';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getHiddenGroupIds, withoutHiddenContent } from '../store/hiddenContent';
import { searchOtherProjects, type SearchResult } from '../store/workspaceSearch';
import type { CanvasFrame, Project, ProjectGroup, SecretItem, WorkspaceNodeType } from '../types';
import { AppLogo } from './AppLogo';
import { renderBoardMenu } from './sidebar/BoardMenu';
import { renderBoardRow } from './sidebar/BoardRow';
import { renderCardRow } from './sidebar/CardRow';
import { renderDeleteDialog } from './sidebar/DeleteDialog';
import { renderFrameRow } from './sidebar/FrameRow';
import { renderOtherResults } from './sidebar/OtherResults';
import { BulkMenu } from './sidebar/BulkMenu';
import { CardMenu } from './sidebar/CardMenu';
import { IconMenu } from './sidebar/IconMenu';
import { SidebarMenus } from './sidebar/SidebarMenus';
import { TailDropZone } from './sidebar/TailDropZone';
import { SelectionBar } from './sidebar/SelectionBar';
import {
  activateRow, canMoveInto, clearSelection, extendSelection, frameKey, getSelectedKeys, groupKey, isActiveWithin,
  itemKey, resolveSelection, toggleRow,
} from './sidebar/sidebarSelection';
import { buildGroupTree, countRootFolders, groupMatchesQuery, type DeleteRequest, type GroupTree } from './sidebar/sidebarTree';
import { useStableCallbacks } from '../utils/useStableCallbacks';
import { QuickAccess } from './sidebar/QuickAccess';
import { useSidebarZoom } from './sidebar/useSidebarZoom';
import { useSidebarTree } from './sidebar/useSidebarTree';
import { useSidebarDrag } from './sidebar/useSidebarDrag';
import { ThemeSwitcher } from './ThemeSwitcher';
import { ContextMenuContent, ContextMenuItem } from './ui/context-menu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';

const SIDEBAR_WIDTH_KEY = 'supercanvas-task-sidebar-width';
const SIDEBAR_MIN_WIDTH = 240;
const SIDEBAR_MAX_WIDTH = 680;
const DEFAULT_SIDEBAR_WIDTH = 300;

interface SidebarProjectsProps {
  projects: Project[];
  activeProjectId: string | null;
  activeGroupId: string | null;
  onSelectProject: (id: string) => void;
  onAddProject: (name: string) => void | string;
  onDeleteProject: (id: string) => void;
  onUpdateProject: (id: string, name: string) => void;
  onToggleProjectChecked: (id: string, checked: boolean) => void;
  onSelectGroup: (projectId: string, groupId: string) => void;
  onAddGroup: (projectId: string, name: string, parentId?: string, nodeType?: WorkspaceNodeType, options?: { stayInCurrent?: boolean; groupType?: ProjectGroup['groupType'] }) => void | string;
  onDeleteGroup: (projectId: string, groupId: string) => void;
  onUpdateGroup: (projectId: string, groupId: string, name: string) => void;
  onUpdateGroupProps: (projectId: string, groupId: string, props: Partial<ProjectGroup>) => void;
  onToggleGroupChecked: (projectId: string, groupId: string, checked: boolean) => void;
  onMoveGroup?: (projectId: string, groupId: string, targetGroupId: string | null, position: 'before' | 'after' | 'child') => void;
  onAddGroupItem?: (projectId: string, groupId: string, item: SecretItem) => void;
  onUpdateGroupItem?: (projectId: string, groupId: string, itemId: string, updates: Partial<SecretItem>) => void;
  onDeleteGroupItem?: (projectId: string, groupId: string, itemId: string) => void;
  onMoveGroupItem?: (projectId: string, sourceGroupId: string, itemId: string, targetGroupId: string) => void;
  onMoveGroupItems: (projectId: string, sourceGroupId: string, itemIds: string[], targetGroupId: string) => number;
  undoLimit?: number;
  onUpdateUndoLimit?: (limit: number) => void;
  trashCount?: number;
  onOpenTrash?: () => void;
  onOpenShortcuts?: () => void;
  onOpenBackups?: () => void;
}

function getInitialSidebarWidth() {
  if (typeof window === 'undefined') return DEFAULT_SIDEBAR_WIDTH;
  let saved = NaN;
  try { saved = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY) ?? DEFAULT_SIDEBAR_WIDTH); } catch {}
  if (!Number.isFinite(saved)) return DEFAULT_SIDEBAR_WIDTH;
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, saved));
}

export const SidebarProjects: React.FC<SidebarProjectsProps> = ({
  projects: allProjects,
  activeProjectId,
  activeGroupId,
  undoLimit = 50,
  trashCount = 0,
  ...callbacks
}) => {
  // 回调引用保持不变，切换画板时整棵树可以直接复用
  const {
    onSelectProject, onAddProject, onDeleteProject, onUpdateProject, onToggleProjectChecked, onSelectGroup,
    onAddGroup, onDeleteGroup, onUpdateGroup, onUpdateGroupProps, onToggleGroupChecked, onMoveGroup,
    onAddGroupItem, onUpdateGroupItem, onDeleteGroupItem, onMoveGroupItem, onMoveGroupItems, onUpdateUndoLimit,
    onOpenTrash, onOpenShortcuts, onOpenBackups,
  } = useStableCallbacks(callbacks);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingFrameId, setEditingFrameId] = useState<string | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(getInitialSidebarWidth);
  const sidebarWidthRef = useRef(sidebarWidth);
  const sidebarElRef = useRef<HTMLDivElement>(null);
  const resizeRafRef = useRef<number | null>(null);
  const [query, setQuery] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteRequest | null>(null);
  const isResizing = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef(allProjects);
  projectsRef.current = allProjects;
  // 左侧和搜索都只用这份数据，隐藏的内容不会从任何一处漏出来
  const projects = useMemo(() => allProjects.map(withoutHiddenContent), [allProjects]);

  const treeByProject = useMemo(() => {
    const map = new Map<string, GroupTree>();
    // 数量按完整内容计算，隐藏后仍能看出里面有多少
    projects.forEach((project, index) => map.set(project.id, {
      ...buildGroupTree(project.groups),
      descendantCountMap: buildGroupTree(allProjects[index].groups).descendantCountMap,
    }));
    return map;
  }, [projects, allProjects]);

  const activeProject = projects.find(project => project.id === activeProjectId) || projects[0] || null;
  const activeTree = activeProject ? treeByProject.get(activeProject.id) || buildGroupTree(activeProject.groups) : null;

  const { zoom, isHintVisible, resetZoom } = useSidebarZoom(sidebarElRef, scrollContainerRef);
  const normalizedQuery = query.trim().toLowerCase();
  const {
    expanded, setExpanded, cardsVisible, showCards, hasCollapsed, toggleCards, toggleAll,
  } = useSidebarTree({ project: activeProject, activeGroupId, isSearching: normalizedQuery !== '', scrollContainerRef });

  const moveSelection = (targetGroupId: string) => {
    if (!activeProject) return;
    const targets = resolveSelection(activeProject, getSelectedKeys());
    if (!canMoveInto(activeProject, targets, targetGroupId)) return;
    clearSelection();
    for (const sourceId of new Set(targets.items.map(item => item.groupId))) {
      if (sourceId === targetGroupId) continue;
      onMoveGroupItems(activeProject.id, sourceId, targets.items.filter(item => item.groupId === sourceId).map(item => item.itemId), targetGroupId);
    }
    targets.groupIds.forEach(groupId => onMoveGroup?.(activeProject.id, groupId, targetGroupId, 'child'));
    setExpanded(prev => ({ ...prev, [targetGroupId]: true }));
  };

  const {
    handleItemDragStart, handleDragEnd, handleDragStart, handleDragOver, handleDragEnter,
    handleDragLeave, handleDrop, handleContainerDragOver,
  } = useSidebarDrag({ scrollContainerRef, activeProject, onMoveGroupItem, setExpanded, onMoveGroup, activeTree, onMoveSelection: moveSelection });

  const otherResults = useMemo(
    () => searchOtherProjects(projects, normalizedQuery, activeProjectId),
    [projects, normalizedQuery, activeProjectId]
  );
  const openSearchResult = (result: SearchResult) => {
    activateRow(result.kind === 'card' ? itemKey(result.groupId, result.targetId!)
      : result.kind === 'frame' ? frameKey(result.groupId, result.targetId!) : groupKey(result.groupId));
    onSelectGroup(result.projectId, result.groupId);
    if (!result.targetId) return;
    const target = result.kind === 'frame'
      ? { event: 'focus-canvas-frame', detail: { groupId: result.groupId, frameId: result.targetId } }
      : { event: 'focus-canvas-item', detail: { groupId: result.groupId, itemId: result.targetId } };
    window.dispatchEvent(new CustomEvent(target.event, { detail: target.detail }));
  };
  useLayoutEffect(() => {
    if (!activeGroupId) activateRow(null);
    else if (!isActiveWithin(activeGroupId)) activateRow(groupKey(activeGroupId));
  }, [activeGroupId]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const newWidth = Math.max(SIDEBAR_MIN_WIDTH, Math.min(e.clientX - (sidebarElRef.current?.getBoundingClientRect().left ?? 0), SIDEBAR_MAX_WIDTH));
      if (newWidth === sidebarWidthRef.current) return;
      sidebarWidthRef.current = newWidth;
      if (resizeRafRef.current !== null) return;
      resizeRafRef.current = requestAnimationFrame(() => {
        resizeRafRef.current = null;
        const el = sidebarElRef.current;
        if (el) {
          const w = `${sidebarWidthRef.current}px`;
          el.style.width = w;
          el.style.minWidth = w;
        }
      });
    };

    const handleMouseUp = () => {
      if (!isResizing.current) return;
      isResizing.current = false;
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      const finalWidth = sidebarWidthRef.current;
      const el = sidebarElRef.current;
      if (el) {
        const w = `${finalWidth}px`;
        el.style.width = w;
        el.style.minWidth = w;
      }
      setSidebarWidth(finalWidth);
      try {
        window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(finalWidth));
      } catch {
        // ignore storage quota errors
      }
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
      delete document.body.dataset.resizingPanel;
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const toggleNodeExpanded = (id: string) => {
    setExpanded(prev => ({ ...prev, [id]: prev[id] === undefined ? false : !prev[id] }));
  };

  const expandAllDescendants = (groupId: string, childrenMap: Map<string, ProjectGroup[]>) => {
    const toExpand: Record<string, boolean> = {};
    const collect = (id: string) => {
      toExpand[id] = true;
      activeProject?.groups.find(group => group.id === id)?.canvasFrames?.forEach(frame => {
        toExpand[`frame:${frame.id}`] = true;
      });
      const children = childrenMap.get(id) || [];
      children.forEach(child => collect(child.id));
    };
    collect(groupId);
    setExpanded(prev => ({ ...prev, ...toExpand }));
  };

  const activeIdsRef = useRef({ activeProjectId, activeGroupId });
  activeIdsRef.current = { activeProjectId, activeGroupId };
  const openBoard = (projectId: string, groupId: string) => {
    const current = activeIdsRef.current;
    if (projectId !== current.activeProjectId || groupId !== current.activeGroupId) onSelectGroup(projectId, groupId);
  };

  const selectGroup = (projectId: string, groupId: string) => {
    activateRow(groupKey(groupId));
    openBoard(projectId, groupId);
  };

  const openItem = (projectId: string, groupId: string, itemId: string) => {
    activateRow(itemKey(groupId, itemId));
    openBoard(projectId, groupId);
    window.dispatchEvent(new CustomEvent('focus-canvas-item', { detail: { groupId, itemId } }));
  };

  const openFrame = (projectId: string, groupId: string, frameId: string) => {
    activateRow(frameKey(groupId, frameId));
    openBoard(projectId, groupId);
    window.dispatchEvent(new CustomEvent('focus-canvas-frame', { detail: { groupId, frameId } }));
  };

  /** 普通点击打开；Ctrl 加选；Shift 连选 */
  const handleRowClick = (event: React.MouseEvent, key: string, open: () => void) => {
    event.stopPropagation();
    const isToggle = event.ctrlKey || event.metaKey;
    if (event.shiftKey) {
      const rows = scrollContainerRef.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? [];
      const visibleKeys = Array.from(rows, row => row.dataset.rowKey!).filter(rowKey => !rowKey.startsWith('frame:'));
      extendSelection(key, visibleKeys, isToggle);
    } else if (isToggle) {
      toggleRow(key);
    } else {
      open();
    }
  };

  const requestDeleteSelection = () => {
    if (!activeProject) return;
    const { groupIds, items } = resolveSelection(activeProject, getSelectedKeys());
    if (groupIds.length + items.length === 0) return;
    const parts = [groupIds.length > 0 && `${groupIds.length} 个文件夹`, items.length > 0 && `${items.length} 张卡片`].filter(Boolean);
    setDeleteConfirm({ type: 'bulk', projId: activeProject.id, name: parts.join('和') });
  };

  const deleteSelection = () => {
    if (!activeProject) return;
    const { groupIds, items } = resolveSelection(activeProject, getSelectedKeys());
    clearSelection();
    // 同一次操作里的多次提交会合并成一步撤销
    items.forEach(({ groupId, itemId }) => onDeleteGroupItem?.(activeProject.id, groupId, itemId));
    groupIds.forEach(groupId => onDeleteGroup(activeProject.id, groupId));
  };

  const renderBulkMenu = (key: string) => {
    if (!activeProject || getSelectedKeys().size < 2 || !getSelectedKeys().has(key)) return null;
    return (
      <BulkMenu
        project={activeProject}
        targets={resolveSelection(activeProject, getSelectedKeys())}
        onMove={moveSelection}
        onDelete={requestDeleteSelection}
      />
    );
  };

  const createSidebarChild = (project: Project, group: ProjectGroup, groupType: 'todo' | 'project') => {
    const name = groupType === 'todo' ? '新待办事项' : '新建子文件夹';
    const id = onAddGroup(project.id, name, group.id, 'canvas', { groupType, stayInCurrent: true });
    if (!id) return;
    setExpanded(prev => ({ ...prev, [group.id]: true }));
    setEditingGroupId(id);
  };

  const createCanvasNoteFromSidebar = (project: Project, group: ProjectGroup) => {
    if (!onAddGroupItem) return;
    const newId = crypto.randomUUID();
    const newItem: SecretItem = {
      id: newId,
      type: 'text',
      label: '新笔记',
      value: '',
      width: 360,
      height: 280,
    };
    onAddGroupItem(project.id, group.id, newItem);
    setExpanded(prev => ({ ...prev, [group.id]: true }));
    if (cardsVisible && !getHiddenGroupIds(project.groups).has(group.id)) {
      setEditingItemId(newId);
      return;
    }
    // 左侧不列卡片时，直接到画板里看新笔记
    selectGroup(project.id, group.id);
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('focus-canvas-item', { detail: { groupId: group.id, itemId: newId } })));
  };

  /** 右键按下时才生成对应那一行的菜单 */
  const renderContextMenu = (key: string) => {
    if (!activeProject || !activeTree) return null;
    const bulkMenu = renderBulkMenu(key);
    if (bulkMenu) return bulkMenu;
    for (const group of activeProject.groups) {
      if (key === groupKey(group.id)) {
        return renderBoardMenu({
          group, tree: activeTree, project: activeProject, setEditingGroupId, createSidebarChild, onAddGroupItem,
          createCanvasNoteFromSidebar, onToggleGroupChecked, onMoveGroup, setExpanded, setDeleteConfirm, onUpdateGroupProps,
        });
      }
      const frame = group.canvasFrames?.find(entry => key === frameKey(group.id, entry.id));
      if (frame) {
        return (
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => openFrame(activeProject.id, group.id, frame.id)}>在画板中定位</ContextMenuItem>
            <ContextMenuItem onSelect={() => setEditingFrameId(frame.id)}>重命名</ContextMenuItem>
          </ContextMenuContent>
        );
      }
      const item = group.items.find(entry => key === itemKey(group.id, entry.id));
      if (item) {
        return (
          <CardMenu
            project={activeProject}
            group={group}
            item={item}
            onOpen={() => openItem(activeProject.id, group.id, item.id)}
            onRename={() => setEditingItemId(item.id)}
            onMoveGroupItem={onMoveGroupItem}
            onDeleteGroupItem={onDeleteGroupItem}
            setExpanded={setExpanded}
          />
        );
      }
    }
    return null;
  };

  const renderIconMenu = (groupId: string) => {
    const group = activeProject?.groups.find(entry => entry.id === groupId);
    return group && <IconMenu project={activeProject} group={group} onUpdateGroupProps={onUpdateGroupProps} />;
  };

  const commitItemRename = (project: Project, group: ProjectGroup, item: SecretItem, rawName: string) => {
    const val = rawName.trim();
    if (val && onUpdateGroupItem) {
      if (item.type === 'password') {
        onUpdateGroupItem(project.id, group.id, item.id, { description: val });
      } else if (item.type === 'mindmap') {
        onUpdateGroupItem(project.id, group.id, item.id, { value: val });
      } else {
        onUpdateGroupItem(project.id, group.id, item.id, { label: val });
      }
    }
    setEditingItemId(null);
  };

  const renderCanvasItemRow = (
    project: Project,
    group: ProjectGroup,
    item: SecretItem,
    itemChildrenMap: Map<string, SecretItem[]>,
    depth: number
  ): React.ReactNode => {
    return renderCardRow({
      itemChildrenMap, item, normalizedQuery, expanded, group, project,
      depth, editingItemId, handleItemDragStart, handleDragEnd,
      openItem, onRowClick: handleRowClick, setEditingItemId, toggleNodeExpanded, commitItemRename, onDeleteGroupItem,
      renderCanvasItemRow,
    });
  };

  const renderCanvasFrameRow = (
    project: Project,
    board: ProjectGroup,
    frame: CanvasFrame,
    depth: number,
    members: React.ReactNode[],
  ): React.ReactNode => {
    return renderFrameRow({
      frame, normalizedQuery, expanded, board, editingFrameId, openFrame,
      project, setEditingFrameId, projectsRef, onUpdateGroupProps, depth, members,
      toggleNodeExpanded,
    });
  };

  const renderTaskRow = (
    project: Project,
    group: ProjectGroup,
    tree: GroupTree,
    depth: number,
    inheritedAccent?: string,
    _isLast = false,
    parentType: 'project' | 'todo' = 'project'
  ): React.ReactNode => {
    return renderBoardRow({
      group, tree, normalizedQuery, cardsVisible, expanded, depth, inheritedAccent,
      parentType, editingGroupId, handleDragStart, handleDragOver,
      handleDragEnter, handleDragLeave, handleDrop, handleDragEnd, selectGroup, onRowClick: handleRowClick, project, setEditingGroupId,
      toggleNodeExpanded, onToggleGroupChecked,
      onUpdateGroup, expandAllDescendants, onAddGroupItem, createCanvasNoteFromSidebar, createSidebarChild,
      renderTaskRow, renderCanvasFrameRow, renderCanvasItemRow,
    });
  };

  const visibleRootGroups = activeTree
    ? activeTree.rootGroups.filter(root => groupMatchesQuery(root, activeTree.childrenMap, normalizedQuery))
    : [];

  // 当前项与多选由各行自己订阅，因此切换画板不会重建这棵树
  const treeRows = useMemo(
    () => activeProject && activeTree && visibleRootGroups.map((root, index) =>
      renderTaskRow(activeProject, root, activeTree, 0, undefined, index === visibleRootGroups.length - 1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeProject, activeTree, normalizedQuery, cardsVisible, expanded, editingGroupId, editingItemId, editingFrameId]
  );

  return (
    <div
      ref={sidebarElRef}
      className="task-sidebar panel relative flex h-full flex-shrink-0 flex-col select-none"
      style={{ width: sidebarWidth, minWidth: sidebarWidth }}
    >
      {/* 一、顶层空间项目区：明确区分大空间，外露“+ 新建”，下方为空间切换卡片 */}
      <div className="shrink-0 border-b border-sidebar-border px-2.5 pb-2.5 pt-2">
        <div className="mb-1.5 flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1.5 pl-0.5 select-none">
            <AppLogo size={18} className="shrink-0" />
            <span className="truncate text-xs font-medium text-muted-foreground">空间项目</span>
            {projects.length > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground/75">{projects.length}</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                const newId = onAddProject('新建空间');
                if (newId && typeof newId === 'string') setEditingId(newId);
              }}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="新建空间项目"
            >
              <Plus size={14} />
              <span>新建</span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="chrome-action size-6!" title="空间设置与偏好"><MoreHorizontal size={15} /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {activeProject && (
                  <>
                    <DropdownMenuItem onSelect={() => setEditingId(activeProject.id)} className="text-sm">重命名当前空间</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onToggleProjectChecked(activeProject.id, !activeProject.checked)} className="text-sm">
                      {activeProject.checked ? '标记空间未完成' : '标记空间完成'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setDeleteConfirm({ type: 'project', projId: activeProject.id, name: activeProject.name })}
                      className="text-sm"
                    >
                      删除当前空间
                    </DropdownMenuItem>
                    <div className="my-1 h-px bg-border" />
                  </>
                )}
                <div className="flex items-center justify-between px-2 py-1.5 text-sm" onClick={e => e.stopPropagation()}>
                  <label htmlFor="undo-steps">撤销步数</label>
                  <input
                    id="undo-steps"
                    type="number"
                    min={1}
                    max={200}
                    className="w-16 rounded-md border border-input bg-card px-2 py-0.5 text-right text-sm tabular-nums text-foreground outline-none focus:border-primary"
                    value={undoLimit}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (val >= 1 && onUpdateUndoLimit) onUpdateUndoLimit(Math.min(val, 200));
                    }}
                    onKeyDown={e => e.stopPropagation()}
                  />
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {activeProject ? (
          editingId === activeProject.id ? (
            <input
              autoFocus
              aria-label="空间项目名称"
              className="h-10 w-full rounded-lg border border-primary/70 bg-background px-2.5 text-sm font-semibold text-foreground focus:outline-none"
              defaultValue={activeProject.name}
              onFocus={e => e.currentTarget.select()}
              onBlur={(e) => {
                const val = e.target.value.trim();
                if (val && val !== activeProject.name) onUpdateProject(activeProject.id, val);
                setEditingId(null);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  const val = e.currentTarget.value.trim();
                  if (val && val !== activeProject.name) onUpdateProject(activeProject.id, val);
                  setEditingId(null);
                }
                if (e.key === 'Escape') setEditingId(null);
              }}
            />
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-workspace-switcher
                  className="group/ws flex w-full min-w-0 items-center gap-2.5 rounded-lg border border-sidebar-border bg-muted/65 px-2.5 py-2 text-left transition-colors hover:bg-accent outline-none"
                  title="点击切换空间项目"
                >
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-card text-muted-foreground shadow-xs">
                    <Layers size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      style={{ fontSize: 14 * Math.min(zoom, 1.35) }}
                      className={`truncate font-semibold leading-tight text-sidebar-foreground ${activeProject.checked ? 'line-through opacity-60' : ''}`}
                    >
                      {activeProject.name}
                    </div>
                    <div className="mt-0.5 truncate text-xs tabular-nums text-muted-foreground">
                      {countRootFolders(activeProject.groups)} 个主文件夹
                    </div>
                  </div>
                  <ChevronsUpDown size={15} className="shrink-0 text-muted-foreground/75 transition-colors group-hover/ws:text-sidebar-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-60">
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground">切换空间项目</div>
                {projects.map(project => {
                  const isCurrent = project.id === activeProject.id;
                  const rootCount = countRootFolders(project.groups);
                  return (
                    <div key={project.id} className="group/pitem relative flex items-center">
                      <DropdownMenuItem
                        onSelect={() => onSelectProject(project.id)}
                        className={`flex-1 gap-2 cursor-pointer pr-9 text-sm ${isCurrent ? 'is-selected font-medium' : ''}`}
                      >
                        <Layers size={14} className="shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{project.name}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground group-hover/pitem:invisible">
                          {rootCount}
                        </span>
                        {isCurrent && <Check size={14} className="shrink-0 text-primary group-hover/pitem:invisible" />}
                      </DropdownMenuItem>
                      <div className="absolute right-1 flex opacity-0 group-hover/pitem:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteConfirm({ type: 'project', projId: project.id, name: project.name });
                          }}
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:text-destructive"
                          title="删除空间项目"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="my-1 h-px bg-border" />
                <DropdownMenuItem
                  onSelect={() => {
                    const newId = onAddProject('新建空间');
                    if (newId && typeof newId === 'string') setEditingId(newId);
                  }}
                  className="gap-2 cursor-pointer text-sm text-primary"
                >
                  <Plus size={14} />
                  <span>新建空间项目</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )
        ) : (
          <button
            type="button"
            onClick={() => {
              const newId = onAddProject('新建空间');
              if (newId && typeof newId === 'string') setEditingId(newId);
            }}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-input bg-muted/40 text-list font-medium text-muted-foreground transition-colors hover:border-primary/60 hover:bg-accent hover:text-foreground"
          >
            <Plus size={15} />
            <span>新建第一个空间项目</span>
          </button>
        )}
      </div>

      {/* 二、独立搜索行：纯粹负责搜索，不再夹杂目录树操作按钮 */}
      <div className="shrink-0 px-2.5 pb-1.5 pt-2">
        <label className="flex h-8 w-full min-w-0 items-center gap-2 rounded-md border border-transparent bg-muted px-2.5 text-muted-foreground focus-within:border-primary focus-within:bg-card">
          <Search size={14} className="shrink-0 opacity-75" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ fontSize: 13 * Math.min(zoom, 1.4) }}
            className="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
            type="search" aria-label="搜索文件夹或卡片"
            placeholder="搜索文件夹或卡片"
          />
        </label>
      </div>

      {/* 三、收藏与主文件夹目录（随 Ctrl+滚轮缩放） */}
      <div className="flex min-h-0 flex-1 flex-col" style={{ zoom }}>
      {!normalizedQuery && (
        <QuickAccess
          projects={projects}
          activeProjectId={activeProjectId}
          activeGroupId={activeGroupId}
          onOpen={selectGroup}
          onUnfavorite={(projectId, groupId) => onUpdateGroupProps(projectId, groupId, { favorite: false })}
        />
      )}

      {/* 四、主文件夹分区头：所有目录操作就近归位，明确与上层空间项目的从属关系 */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-1 px-2.5 pt-1">
        <div className="flex min-w-0 items-center gap-1.5 pl-0.5 select-none">
          <span className="truncate text-xs font-medium text-muted-foreground">
            {normalizedQuery ? '匹配结果' : '主文件夹'}
          </span>
          {activeProject && (
            <span className="text-xs tabular-nums text-muted-foreground/75">{visibleRootGroups.length}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {activeProject && (
            <button
              type="button"
              onClick={() => {
                const newId = onAddGroup(activeProject.id, '新建文件夹', undefined, 'canvas', { stayInCurrent: true });
                if (newId && typeof newId === 'string') setEditingGroupId(newId);
              }}
              className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="新建主文件夹 (空间画板)"
            >
              <FolderPlus size={14} />
              <span>新建</span>
            </button>
          )}
          <button
            type="button"
            onClick={toggleCards}
            className="chrome-action size-6!"
            title={showCards ? '只看文件夹' : '同时显示卡片'}
            aria-label="同时显示卡片"
            aria-pressed={showCards}
          >
            <ListTree size={14} />
          </button>
          <button
            type="button"
            onClick={toggleAll}
            className="chrome-action size-6!"
            title={hasCollapsed ? '全部展开' : '全部收起'}
            aria-label={hasCollapsed ? '全部展开' : '全部收起'}
          >
            {hasCollapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
          </button>
        </div>
      </div>

      {/* 扁平紧凑文件树列表 */}
      <SidebarMenus renderContextMenu={renderContextMenu} renderIconMenu={renderIconMenu}>
      <div
        className="flex-1 overflow-y-auto px-1.5 py-1 outline-none custom-scrollbar-mac"
        ref={scrollContainerRef}
        role="tree"
        aria-multiselectable="true"
        tabIndex={-1}
        onKeyDown={event => {
          if ((event.target as HTMLElement).closest('input') || getSelectedKeys().size < 2) return;
          if (event.key === 'Delete' || event.key === 'Backspace') {
            event.stopPropagation();
            requestDeleteSelection();
          } else if (event.key === 'Escape') {
            event.stopPropagation();
            clearSelection();
          }
        }}
        onDragOver={handleContainerDragOver}
      >
        {!activeProject || !activeTree ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-muted-foreground">
            <ListChecks size={24} className="mb-2 opacity-35" />
            <div className="mb-3">还没有空间项目，请先新建一个空间</div>
            <button
              type="button"
              onClick={() => {
                const newId = onAddProject('新建空间');
                if (newId && typeof newId === 'string') setEditingId(newId);
              }}
              className="flex h-7 items-center gap-1.5 rounded-md bg-primary/15 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-accent"
            >
              <Plus size={14} />
              新建空间项目
            </button>
          </div>
        ) : visibleRootGroups.length > 0 ? (
          <div className="space-y-0.5">
            {treeRows}
            <TailDropZone
              lastRootId={visibleRootGroups[visibleRootGroups.length - 1].id}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            />
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-muted-foreground">
            {otherResults.length > 0 ? '当前空间里没有匹配' : normalizedQuery ? '所有空间里都没有匹配' : '当前空间还没有主文件夹'}
          </div>
        )}
        {otherResults.length > 0 && (
          renderOtherResults({ otherResults, openSearchResult })
        )}
      </div>
      </SidebarMenus>
      </div>

      {isHintVisible && (
        <button
          type="button"
          onClick={resetZoom}
          className="absolute bottom-14 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-elev-3 hover:bg-accent"
        >
          左侧文字 {Math.round(zoom * 100)}%{zoom !== 1 && '，点这里恢复'}
        </button>
      )}

      <SelectionBar onClear={clearSelection} onDelete={requestDeleteSelection} />

      {/* 常用入口固定在底部，不必再翻菜单 */}
      <div className="flex h-11 shrink-0 items-center gap-0.5 border-t border-sidebar-border px-2">
        {onOpenTrash && (
          <button type="button" onClick={onOpenTrash} className="chrome-action px-2" title="回收站" aria-label="回收站">
            <Trash2 size={16} />{trashCount > 0 && <span className="text-xs tabular-nums">{trashCount}</span>}
          </button>
        )}
        {onOpenBackups && (
          <button type="button" onClick={onOpenBackups} className="chrome-action" title="备份与恢复" aria-label="备份与恢复"><History size={16} /></button>
        )}
        {onOpenShortcuts && (
          <button type="button" onClick={onOpenShortcuts} className="chrome-action" title="快捷键 (?)" aria-label="快捷键"><Keyboard size={16} /></button>
        )}
        <span className="ml-auto"><ThemeSwitcher compact /></span>
      </div>

      {renderDeleteDialog({ deleteConfirm, setDeleteConfirm, onDeleteProject, onDeleteGroup, onDeleteSelection: deleteSelection })}

      <div
        className="absolute bottom-0 right-[-3px] top-0 z-50 w-[6px] cursor-col-resize bg-transparent transition-colors hover:bg-primary/60"
        onMouseDown={(e) => {
          e.preventDefault();
          isResizing.current = true;
          document.body.style.cursor = 'col-resize';
          document.body.style.userSelect = 'none';
          document.body.dataset.resizingPanel = 'true';
        }}
        title="拖动调整任务栏宽度"
      />
    </div>
  );
};
