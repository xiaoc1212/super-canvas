import { Calendar, CheckSquare, ChevronDown, ChevronRight, EyeOff, FilePlus2, FolderPlus, ListTodo, Square } from 'lucide-react';
import React from 'react';
import { itemMatchesQuery } from '../../store/workspaceSearch';
import { type CanvasFrame, type Project, type ProjectGroup, type SecretItem } from '../../types';
import { ObjectIcon, TileIcon } from '../ObjectIcon';
import { groupKey } from './sidebarSelection';
import { DropLine, TreeRow } from './TreeRow';
import { type GroupTree, childShouldRender, getSectionMeta, ICONS_MAP, TREE_BASE_OFFSET, TREE_GUIDE_OFFSET, TREE_INDENT } from './sidebarTree';

export interface RenderBoardRowOptions {
    group: ProjectGroup;
    tree: GroupTree;
    normalizedQuery: string;
    cardsVisible: boolean;
    expanded: Record<string, boolean>;
    depth: number;
    inheritedAccent: string;
    parentType: "todo" | "project";
    editingGroupId: string;
    handleDragStart: (e: React.DragEvent, groupId: string) => void;
    handleDragOver: (e: React.DragEvent, targetId: string) => void;
    handleDragEnter: (e: React.DragEvent) => void;
    handleDragLeave: () => void;
    handleDrop: (e: React.DragEvent, targetId: string) => void;
    handleDragEnd: () => void;
    selectGroup: (projectId: string, groupId: string) => void;
    onRowClick: (event: React.MouseEvent, key: string, open: () => void) => void;
    project: Project;
    setEditingGroupId: React.Dispatch<React.SetStateAction<string>>;
    toggleNodeExpanded: (id: string) => void;
    onToggleGroupChecked: (projectId: string, groupId: string, checked: boolean) => void;
    onUpdateGroup: (projectId: string, groupId: string, name: string) => void;
    expandAllDescendants: (groupId: string, childrenMap: Map<string, ProjectGroup[]>) => void;
    onAddGroupItem: (projectId: string, groupId: string, item: SecretItem) => void;
    createCanvasNoteFromSidebar: (project: Project, group: ProjectGroup) => void;
    createSidebarChild: (project: Project, group: ProjectGroup, groupType: "todo" | "project") => void;
    renderTaskRow: (project: Project, group: ProjectGroup, tree: GroupTree, depth: number, inheritedAccent?: string, _isLast?: boolean, parentType?: "project" | "todo") => React.ReactNode;
    renderCanvasFrameRow: (project: Project, board: ProjectGroup, frame: CanvasFrame, depth: number, members: React.ReactNode[]) => React.ReactNode;
    renderCanvasItemRow: (project: Project, group: ProjectGroup, item: SecretItem, itemChildrenMap: Map<string, SecretItem[]>, depth: number) => React.ReactNode;
}

export function renderBoardRow({
  group, tree, normalizedQuery, cardsVisible, expanded, depth, inheritedAccent,
  parentType, editingGroupId, handleDragStart, handleDragOver,
  handleDragEnter, handleDragLeave, handleDrop, handleDragEnd, selectGroup, onRowClick, project, setEditingGroupId,
  toggleNodeExpanded, onToggleGroupChecked,
  onUpdateGroup, expandAllDescendants, onAddGroupItem, createCanvasNoteFromSidebar, createSidebarChild,
  renderTaskRow, renderCanvasFrameRow, renderCanvasItemRow,
}: RenderBoardRowOptions) {
    if (!childShouldRender(group, tree.childrenMap, normalizedQuery)) return null;

    // 只看文件夹时，不列出卡片和画板里的分组框
    const frames = cardsVisible ? group.canvasFrames ?? [] : [];
    const frameByCard = new Map<string, string>();
    frames.forEach(frame => frame.cardIds.forEach(id => frameByCard.set(id, frame.id)));
    const frameByFolder = new Map<string, string>();
    for (const item of group.items || []) {
      const frameId = frameByCard.get(item.id);
      if (item.type === 'board' && item.linkedGroupId && frameId) frameByFolder.set(item.linkedGroupId, frameId);
    }
    const children = (tree.childrenMap.get(group.id) || []).filter(child => childShouldRender(child, tree.childrenMap, normalizedQuery));
    const visibleChildren = children.filter(child => !frameByFolder.has(child.id));

    // 画布上的非文件夹卡片（笔记、待办、链接、图片、思维导图、密码）同步作为该节点的子项显示在左侧树中
    const nonBoardItems = !cardsVisible ? [] : (group.items || []).filter(i => i.type !== 'board' && !i.sidebarTodoList);
    const itemIdSet = new Set(nonBoardItems.map(i => i.id));
    const itemChildrenMap = new Map<string, SecretItem[]>();
    const nestedItemIds = new Set<string>();
    nonBoardItems.forEach(i => {
      if (i.parentId && itemIdSet.has(i.parentId) && frameByCard.get(i.parentId) === frameByCard.get(i.id)) {
        const arr = itemChildrenMap.get(i.parentId) || [];
        arr.push(i);
        itemChildrenMap.set(i.parentId, arr);
        nestedItemIds.add(i.id);
      }
    });
    const rootCanvasItems = nonBoardItems.filter(i => !nestedItemIds.has(i.id));
    const matchingRootItems = rootCanvasItems.filter(
      i =>
        itemMatchesQuery(i, normalizedQuery) ||
        (itemChildrenMap.get(i.id) || []).some(c => itemMatchesQuery(c, normalizedQuery))
    );

    const visibleCanvasItems = matchingRootItems.filter(item => !frameByCard.has(item.id));
    const visibleFrames = frames.map(frame => ({
      frame,
      folders: children.filter(child => frameByFolder.get(child.id) === frame.id),
      items: matchingRootItems.filter(item => frameByCard.get(item.id) === frame.id),
    })).filter(({ frame, folders, items }) =>
      frame.title.toLowerCase().includes(normalizedQuery) || folders.length > 0 || items.length > 0
    );

    const hasChildren = visibleChildren.length > 0 || visibleFrames.length > 0 || visibleCanvasItems.length > 0;
    const isExpanded = normalizedQuery ? true : expanded[group.id] !== false;
    const meta = depth === 0 ? getSectionMeta(group.name) : null;
    const accent = group.color || meta?.accent || inheritedAccent || 'var(--folder)';
    const childCount = tree.descendantCountMap.get(group.id) ?? (visibleChildren.length + visibleFrames.length + visibleCanvasItems.length);

    const effectiveType = group.groupType || parentType;
    const isRenderIcon = true;
    const isTodo = effectiveType === 'todo';

    const CustomIcon = !isTodo && group.icon ? ICONS_MAP[group.icon] : undefined;

    return (
      <div key={group.id} className={depth === 0 ? 'relative pt-2 first:pt-0' : 'relative'}>
        <DropLine dragId={group.id} />
            <TreeRow
              rowKey={groupKey(group.id)}
              dragId={group.id}
              tone={depth === 0 ? 'root' : 'folder'}
              data-board-drop-target={group.id}
              data-board-drop-name={group.name}
              className={`group/treeRow relative grid cursor-pointer select-none items-center rounded-md pr-2 transition-colors duration-75 grid-cols-[18px_20px_minmax(0,1fr)_auto] gap-1.5 ${
                'h-8'
              }`}
              style={{ paddingLeft: TREE_BASE_OFFSET + depth * TREE_INDENT }}
              draggable={!editingGroupId}
              onDragStart={(e) => handleDragStart(e, group.id)}
              onDragOver={(e) => handleDragOver(e, group.id)}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, group.id)}
              onDragEnd={handleDragEnd}
              onClick={(e) => {
                onRowClick(e, groupKey(group.id), () => selectGroup(project.id, group.id));
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingGroupId(group.id);
              }}
            >
              {/* Obsidian / Notion 极简纵向缩进参考线 */}
              {depth > 0 && (
                <div className="pointer-events-none absolute inset-y-0 left-0">
                  {Array.from({ length: depth }).map((_, level) => (
                    <span
                      key={level}
                      className="absolute bottom-0 top-0 w-px bg-border/60 dark:bg-border/45"
                      style={{
                        left: TREE_BASE_OFFSET + level * TREE_INDENT + TREE_GUIDE_OFFSET,
                      }}
                      aria-hidden="true"
                    />
                  ))}
                </div>
              )}


              {/* 展开/折叠箭头 */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasChildren) toggleNodeExpanded(group.id);
                }}
                className={`flex size-[18px] items-center justify-center rounded-md transition-colors ${
                  hasChildren
                    ? 'text-muted-foreground/80 hover:bg-accent hover:text-sidebar-foreground'
                    : 'pointer-events-none opacity-0'
                }`}
                title={hasChildren ? (isExpanded ? '收起' : '展开') : undefined}
              >
                {hasChildren ? (
                  isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
                ) : null}
              </button>

              {/* 扁平无框图标 / 复选框 */}
              {isRenderIcon ? (
                <button
                  type="button"
                  data-icon-menu={group.id}
                  aria-haspopup="menu"
                  className="flex size-5 items-center justify-center rounded-md transition-colors hover:bg-accent"
                  onClick={e => e.stopPropagation()}
                  title="点击更换图标与颜色"
                >
                    {CustomIcon ? <TileIcon icon={CustomIcon} tint={group.color} /> : <ObjectIcon kind={isTodo ? 'todo' : 'folder'} tint={group.color} />}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleGroupChecked(project.id, group.id, !group.checked);
                  }}
                  className={`flex size-5 items-center justify-center rounded-md transition-colors ${
                    group.checked ? 'text-emerald-500 dark:text-emerald-400' : 'text-muted-foreground/75 hover:text-sidebar-foreground'
                  }`}
                  title={group.checked ? '标记为未完成' : '标记为已完成'}
                >
                  {group.checked ? <CheckSquare size={16} /> : <Square size={16} />}
                </button>
              )}

              {/* 任务名称 */}
              <div className="min-w-0 flex items-center">
                {editingGroupId === group.id ? (
                  <input
                    autoFocus
                    className="h-6 w-full rounded-md border border-primary/70 bg-background px-1.5 text-sm text-foreground focus:outline-none"
                    defaultValue={group.name}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && val !== group.name) onUpdateGroup(project.id, group.id, val);
                      setEditingGroupId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = e.currentTarget.value.trim();
                        if (val && val !== group.name) onUpdateGroup(project.id, group.id, val);
                        setEditingGroupId(null);
                      }
                      if (e.key === 'Escape') setEditingGroupId(null);
                    }}
                    onClick={e => e.stopPropagation()}
                  />
                ) : (
                  <div
                    className={`truncate leading-snug ${
                      depth === 0
                        ? 'text-sm font-semibold text-sidebar-foreground'
                        : 'text-sm font-normal'
                    } ${group.checked ? 'line-through opacity-45' : ''}`}
                    title={group.name}
                  >
                    {group.name}
                  </div>
                )}
              </div>

              {/* 右侧：截止日期/子项计数 + 悬停新建笔记/新建子文件夹按钮 */}
              <div className="flex items-center justify-end gap-0.5">
                {group.dueDate && (
                  <span
                    className="hidden sm:inline-flex items-center gap-0.5 rounded-md bg-muted px-1 py-0.5 text-xs tabular-nums text-muted-foreground group-hover/treeRow:hidden"
                    title={`截止日期: ${group.dueDate}`}
                  >
                    <Calendar size={14} />
                    {group.dueDate.slice(5)}
                  </span>
                )}
                {group.contentHidden && (
                  <span title="里面的内容不在左侧和搜索中显示" className="text-muted-foreground/70 group-hover/treeRow:hidden">
                    <EyeOff size={14} aria-label="内容已隐藏" />
                  </span>
                )}
                {childCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      expandAllDescendants(group.id, tree.childrenMap);
                    }}
                    className="px-1 text-xs tabular-nums text-muted-foreground transition-colors hover:text-sidebar-foreground group-hover/treeRow:hidden"
                    title="点击展开全部子级"
                  >
                    {childCount}
                  </button>
                )}
                {onAddGroupItem && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      createCanvasNoteFromSidebar(project, group);
                    }}
                    className="hidden size-5 items-center justify-center rounded-md text-muted-foreground/80 transition-colors hover:bg-accent hover:text-primary group-hover/treeRow:flex group-focus-within/treeRow:flex"
                    title="在此画板新建笔记"
                  >
                    <FilePlus2 size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); createSidebarChild(project, group, 'todo'); }}
                  className="hidden size-5 items-center justify-center rounded-md text-muted-foreground/80 transition-colors hover:bg-accent hover:text-primary group-hover/treeRow:flex group-focus-within/treeRow:flex"
                  title="新建待办事项"
                >
                  <ListTodo size={14} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    createSidebarChild(project, group, 'project');
                  }}
                  className="hidden size-5 items-center justify-center rounded-md text-muted-foreground/80 transition-colors hover:bg-accent hover:text-primary group-hover/treeRow:flex group-focus-within/treeRow:flex"
                  title="新建子文件夹 (同步在画板上生成文件夹卡片)"
                >
                  <FolderPlus size={14} />
                </button>
              </div>
            </TreeRow>

        {isExpanded && hasChildren && (
          <div className="space-y-px">
            {visibleChildren.map((child, index) => renderTaskRow(
              project,
              child,
              tree,
              depth + 1,
              accent,
              index === visibleChildren.length - 1 && visibleFrames.length === 0 && visibleCanvasItems.length === 0,
              effectiveType
            ))}
            {visibleFrames.map(({ frame, folders, items }) => renderCanvasFrameRow(project, group, frame, depth + 1, [
              ...folders.map(folder => renderTaskRow(project, folder, tree, depth + 2, accent, false, effectiveType)),
              ...items.map(item => renderCanvasItemRow(project, group, item, itemChildrenMap, depth + 2)),
            ]))}
            {visibleCanvasItems.map(item =>
              renderCanvasItemRow(project, group, item, itemChildrenMap, depth + 1)
            )}
          </div>
        )}
      </div>
    );
}
