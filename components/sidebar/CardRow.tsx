import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import React from 'react';
import { getCardDisplayTitle, getCardShortTitle, itemMatchesQuery } from '../../store/workspaceSearch';
import { type Project, type ProjectGroup, type SecretItem } from '../../types';
import { CARD_OBJECT, ObjectIcon } from '../ObjectIcon';
import { itemKey } from './sidebarSelection';
import { TreeRow } from './TreeRow';
import { TREE_BASE_OFFSET, TREE_GUIDE_OFFSET, TREE_INDENT } from './sidebarTree';

export interface RenderCardRowOptions {
    itemChildrenMap: Map<string, SecretItem[]>;
    item: SecretItem;
    normalizedQuery: string;
    expanded: Record<string, boolean>;
    group: ProjectGroup;
    project: Project;
    depth: number;
    editingItemId: string;
    handleItemDragStart: (e: React.DragEvent, sourceGroupId: string, itemId: string) => void;
    handleDragEnd: () => void;
    openItem: (projectId: string, groupId: string, itemId: string) => void;
    onRowClick: (event: React.MouseEvent, key: string, open: () => void) => void;
    setEditingItemId: React.Dispatch<React.SetStateAction<string>>;
    toggleNodeExpanded: (id: string) => void;
    commitItemRename: (project: Project, group: ProjectGroup, item: SecretItem, rawName: string) => void;
    onDeleteGroupItem: (projectId: string, groupId: string, itemId: string) => void;
    renderCanvasItemRow: (project: Project, group: ProjectGroup, item: SecretItem, itemChildrenMap: Map<string, SecretItem[]>, depth: number) => React.ReactNode;
}

export function renderCardRow({
  itemChildrenMap, item, normalizedQuery, expanded, group, project,
  depth, editingItemId, handleItemDragStart, handleDragEnd,
  openItem, onRowClick, setEditingItemId,
  toggleNodeExpanded, commitItemRename, onDeleteGroupItem, renderCanvasItemRow,
}: RenderCardRowOptions) {
    const childItems = (itemChildrenMap.get(item.id) || []).filter(c => itemMatchesQuery(c, normalizedQuery));
    const hasChildItems = childItems.length > 0;
    const itemExpandKey = `item:${item.id}`;
    const isItemExpanded = normalizedQuery ? true : expanded[itemExpandKey] !== false;
    const rowKey = itemKey(group.id, item.id);
    const displayTitle = getCardDisplayTitle(item);

    return (
      <div key={item.id} className="relative">
            <TreeRow
              rowKey={rowKey}
              dragId={item.id}
              tone="card"
              className={`group/itemRow relative grid cursor-pointer select-none items-center rounded-md pr-2 transition-colors duration-75 grid-cols-[18px_20px_minmax(0,1fr)_auto] gap-1.5 h-8`}
              style={{ paddingLeft: TREE_BASE_OFFSET + depth * TREE_INDENT }}
              draggable={!editingItemId}
              onDragStart={(e) => handleItemDragStart(e, group.id, item.id)}
              onDragEnd={handleDragEnd}
              onClick={(e) => {
                onRowClick(e, rowKey, () => openItem(project.id, group.id, item.id));
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingItemId(item.id);
              }}
            >
              {/* 纵向缩进引导线 */}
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

              {/* 展开箭头（用于思维导图子节点等） */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasChildItems) toggleNodeExpanded(itemExpandKey);
                }}
                className={`flex size-[18px] items-center justify-center rounded-md transition-colors ${
                  hasChildItems
                    ? 'text-muted-foreground/75 hover:bg-accent hover:text-sidebar-foreground'
                    : 'pointer-events-none opacity-0'
                }`}
              >
                {hasChildItems ? (
                  isItemExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
                ) : null}
              </button>

              {/* 笔记 / 待办 / 链接等类型图标 */}
              <span className="flex size-5 items-center justify-center">
                <ObjectIcon kind={CARD_OBJECT[item.type] ?? 'note'} />
              </span>

              {/* 笔记/卡片标题或内联重命名 */}
              <div className="min-w-0 flex items-center">
                {editingItemId === item.id ? (
                  <input
                    autoFocus
                    className="h-5.5 w-full rounded-md border border-primary/70 bg-background px-1.5 text-list text-foreground focus:outline-none"
                    defaultValue={displayTitle}
                    onBlur={(e) => commitItemRename(project, group, item, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitItemRename(project, group, item, e.currentTarget.value);
                      }
                      if (e.key === 'Escape') setEditingItemId(null);
                    }}
                    onClick={e => e.stopPropagation()}
                  />
                ) : (
                  <span className="truncate text-list leading-snug" title={`${displayTitle}（点击在画板中定位，双击重命名）`}>
                    {getCardShortTitle(item)}
                  </span>
                )}
              </div>

              {/* 右侧：悬停删除按钮 */}
              <div className="flex items-center justify-end">
                {onDeleteGroupItem && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteGroupItem(project.id, group.id, item.id);
                    }}
                    className="hidden size-5 items-center justify-center rounded-md text-muted-foreground/65 transition-colors hover:bg-destructive/10 hover:text-destructive group-hover/itemRow:flex"
                    title="从画板中删除"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </TreeRow>

        {isItemExpanded && hasChildItems && (
          <div className="space-y-px">
            {childItems.map(childItem =>
              renderCanvasItemRow(project, group, childItem, itemChildrenMap, depth + 1)
            )}
          </div>
        )}
      </div>
    );
}
