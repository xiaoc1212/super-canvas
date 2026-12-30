import React from 'react';
import { type Project, type ProjectGroup, type SecretItem } from '../../types';
import { ContextMenuContent, ContextMenuItem, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger } from '../ui/context-menu';

interface CardMenuProps {
  project: Project;
  group: ProjectGroup;
  item: SecretItem;
  onOpen: () => void;
  onRename: () => void;
  onMoveGroupItem: (projectId: string, sourceGroupId: string, itemId: string, targetGroupId: string) => void;
  onDeleteGroupItem: (projectId: string, groupId: string, itemId: string) => void;
  setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
}

/** 左侧树里卡片的右键菜单 */
export function CardMenu({ project, group, item, onOpen, onRename, onMoveGroupItem, onDeleteGroupItem, setExpanded }: CardMenuProps) {
  const otherGroups = project.groups.filter(entry => entry.id !== group.id);
  return (
    <ContextMenuContent>
      <ContextMenuItem
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
      >
        在画板中定位
      </ContextMenuItem>
      <ContextMenuItem
        onClick={(e) => {
          e.stopPropagation();
          onRename();
        }}
      >
        重命名
      </ContextMenuItem>
      {otherGroups.length > 0 && onMoveGroupItem && (
        <ContextMenuSub>
          <ContextMenuSubTrigger>移动至文件夹</ContextMenuSubTrigger>
          <ContextMenuSubContent className="max-h-64 w-48 overflow-y-auto custom-scrollbar-mac">
            {otherGroups.map(targetGroup => (
              <ContextMenuItem
                key={targetGroup.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveGroupItem(project.id, group.id, item.id, targetGroup.id);
                  setExpanded(prev => ({ ...prev, [targetGroup.id]: true }));
                }}
              >
                <div className="w-full truncate" title={targetGroup.name}>
                  {targetGroup.name}
                </div>
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}
      {onDeleteGroupItem && (
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onClick={(e) => {
            e.stopPropagation();
            onDeleteGroupItem(project.id, group.id, item.id);
          }}
        >
          删除
        </ContextMenuItem>
      )}
    </ContextMenuContent>
  );
}
