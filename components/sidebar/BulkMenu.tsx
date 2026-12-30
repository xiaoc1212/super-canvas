import type { Project } from '../../types';
import { ContextMenuContent, ContextMenuItem, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger } from '../ui/context-menu';
import { canMoveInto, clearSelection, type SelectionTargets } from './sidebarSelection';

interface BulkMenuProps {
  project: Project;
  targets: SelectionTargets;
  onMove: (targetGroupId: string) => void;
  onDelete: () => void;
}

/** 多选后的右键菜单 */
export function BulkMenu({ project, targets, onMove, onDelete }: BulkMenuProps) {
  const count = targets.groupIds.length + targets.items.length;
  return (
    <ContextMenuContent>
      <ContextMenuSub>
        <ContextMenuSubTrigger>将 {count} 项移动到</ContextMenuSubTrigger>
        <ContextMenuSubContent className="max-h-64 w-48 overflow-y-auto custom-scrollbar-mac">
          {project.groups.filter(group => canMoveInto(project, targets, group.id)).map(group => (
            <ContextMenuItem key={group.id} onSelect={() => onMove(group.id)}>
              <span className="truncate" title={group.name}>{group.name}</span>
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuItem onSelect={clearSelection}>取消选择</ContextMenuItem>
      <ContextMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}>删除 {count} 项</ContextMenuItem>
    </ContextMenuContent>
  );
}
