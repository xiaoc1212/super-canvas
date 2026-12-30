import React from 'react';
import { type Project, type ProjectGroup, type SecretItem } from '../../types';
import { ContextMenuContent, ContextMenuItem, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger } from '../ui/context-menu';
import { type DeleteRequest, type GroupTree, getDescendants } from './sidebarTree';

export interface RenderBoardMenuOptions {
    group: ProjectGroup;
    tree: GroupTree;
    project: Project;
    setEditingGroupId: React.Dispatch<React.SetStateAction<string>>;
    createSidebarChild: (project: Project, group: ProjectGroup, groupType: "todo" | "project") => void;
    onAddGroupItem: (projectId: string, groupId: string, item: SecretItem) => void;
    createCanvasNoteFromSidebar: (project: Project, group: ProjectGroup) => void;
    onToggleGroupChecked: (projectId: string, groupId: string, checked: boolean) => void;
    onMoveGroup: (projectId: string, groupId: string, targetGroupId: string | null, position: "before" | "after" | "child") => void;
    setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
    setDeleteConfirm: React.Dispatch<React.SetStateAction<DeleteRequest | null>>;
    onUpdateGroupProps: (projectId: string, groupId: string, props: Partial<ProjectGroup>) => void;
}

export function renderBoardMenu({
  group, tree, project, setEditingGroupId, createSidebarChild, onAddGroupItem, createCanvasNoteFromSidebar,
  onToggleGroupChecked, onMoveGroup, setExpanded, setDeleteConfirm, onUpdateGroupProps,
}: RenderBoardMenuOptions) {
    const descendants = getDescendants(group.id, tree.childrenMap);
    const descendantIds = new Set(descendants.map(d => d.id));
    const allGroups = project.groups;
    const validTargets = allGroups.filter(g => g.id !== group.id && !descendantIds.has(g.id));

    return (
      <ContextMenuContent>
        <ContextMenuItem onClick={(e) => { e.stopPropagation(); setEditingGroupId(group.id); }}>
          重命名
        </ContextMenuItem>
        <ContextMenuItem
          onClick={(e) => {
            e.stopPropagation();
            createSidebarChild(project, group, 'project');
          }}
        >
          新建子文件夹
        </ContextMenuItem>
        {onAddGroupItem && (
            <ContextMenuItem
              onClick={(e) => {
                e.stopPropagation();
                createCanvasNoteFromSidebar(project, group);
              }}
            >
              新建笔记 (Markdown)
            </ContextMenuItem>
        )}
            <ContextMenuItem
              onClick={(e) => {
                e.stopPropagation();
                createSidebarChild(project, group, 'todo');
              }}
            >
              新建待办事项
            </ContextMenuItem>
        <ContextMenuItem onClick={(e) => { e.stopPropagation(); onToggleGroupChecked(project.id, group.id, !group.checked); }}>
          {group.checked ? '标记为未完成' : '标记为已完成'}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onUpdateGroupProps(project.id, group.id, { favorite: !group.favorite })}>
          {group.favorite ? '取消收藏' : '加入收藏'}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onUpdateGroupProps(project.id, group.id, { contentHidden: !group.contentHidden })}>
          {group.contentHidden ? '在左侧显示内容' : '在左侧隐藏内容'}
        </ContextMenuItem>
        {(validTargets.length > 0 || group.parentId) && (
          <ContextMenuSub>
            <ContextMenuSubTrigger>移动至</ContextMenuSubTrigger>
            <ContextMenuSubContent className="max-h-64 overflow-y-auto w-48 custom-scrollbar-mac">
              {group.parentId && (
                <ContextMenuItem
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onMoveGroup) onMoveGroup(project.id, group.id, null, 'after');
                  }}
                  className="font-semibold text-primary"
                >
                  [移至最外层]
                </ContextMenuItem>
              )}
              {validTargets.map(t => (
                <ContextMenuItem
                  key={t.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onMoveGroup) onMoveGroup(project.id, group.id, t.id, 'child');
                    setExpanded(prev => ({ ...prev, [t.id]: true }));
                  }}
                >
                  <div className="truncate w-full" title={t.name}>{t.name}</div>
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteConfirm({ type: 'group', projId: project.id, groupId: group.id, name: group.name });
          }}
        >
          删除
        </ContextMenuItem>
      </ContextMenuContent>
    );
}
