import { type Project, type ProjectGroup } from '../../types';
import { DropdownMenuContent, DropdownMenuItem } from '../ui/dropdown-menu';
import { DEFAULT_ICONS, ICONS_MAP, PRESET_COLORS } from './sidebarTree';

interface IconMenuProps {
  project: Project;
  group: ProjectGroup;
  onUpdateGroupProps: (projectId: string, groupId: string, props: Partial<ProjectGroup>) => void;
}

/** 从自己往上找，第一个设置过的值生效 */
function inherited<K extends 'color' | 'groupType'>(project: Project, group: ProjectGroup, field: K): ProjectGroup[K] {
  const visited = new Set<string>();
  for (let current: ProjectGroup | undefined = group; current && !visited.has(current.id);) {
    if (current[field]) return current[field];
    visited.add(current.id);
    const parentId: string | undefined = current.parentId;
    current = project.groups.find(entry => entry.id === parentId);
  }
  return undefined;
}

/** 更换文件夹的颜色、图标和样式 */
export function IconMenu({ project, group, onUpdateGroupProps }: IconMenuProps) {
  const accent = inherited(project, group, 'color');
  const isTodo = inherited(project, group, 'groupType') === 'todo';
  return (
    <DropdownMenuContent align="start" className="w-56 p-2"
      onClick={e => e.stopPropagation()}
      onInteractOutside={event => {
        // 点另一个图标时由 SidebarMenus 直接切换
        if ((event.target as Element).closest('[data-icon-menu]')) event.preventDefault();
      }}
    >
      <div className="mb-2 mt-1 px-1 text-xs font-semibold text-muted-foreground">更换颜色</div>
      <div className="mb-3 grid grid-cols-6 gap-1">
        {PRESET_COLORS.map(c => {
          const isSelected = group.color === c || (!group.color && accent === c);
          return (
            <DropdownMenuItem
              key={c}
              className="flex items-center justify-center p-1.5 cursor-pointer"
              onSelect={() => onUpdateGroupProps(project.id, group.id, { color: c })}
            >
              <div
                className={`size-4 rounded-full ${isSelected ? 'ring-2 ring-sidebar-foreground ring-offset-1 ring-offset-background' : 'hover:scale-110 transition-transform'}`}
                style={{ backgroundColor: c }}
              />
            </DropdownMenuItem>
          );
        })}
      </div>
      {!isTodo && (
        <>
          <div className="mb-2 mt-2 px-1 text-xs font-semibold text-muted-foreground">更换图标</div>
          <div className="grid max-h-40 grid-cols-6 gap-1 overflow-y-auto custom-scrollbar-mac">
            {DEFAULT_ICONS.map(iconName => {
              const IconComponent = ICONS_MAP[iconName];
              return (
                <DropdownMenuItem
                  key={iconName}
                  className={`flex items-center justify-center p-2 cursor-pointer ${group.icon === iconName ? 'bg-primary/20 text-primary' : ''}`}
                  onSelect={() => onUpdateGroupProps(project.id, group.id, { icon: iconName })}
                >
                  <IconComponent size={16} />
                </DropdownMenuItem>
              );
            })}
          </div>
        </>
      )}
      <div className="mb-2 mt-3 px-1 text-xs font-semibold text-muted-foreground">更换节点样式</div>
      <div className="flex gap-1 px-1 mb-1">
        <DropdownMenuItem
          className={`flex-1 justify-center rounded-md py-1.5 text-xs font-medium cursor-pointer ${isTodo ? 'bg-primary/20 text-primary' : 'hover:bg-accent'}`}
          onSelect={() => onUpdateGroupProps(project.id, group.id, { groupType: 'todo' })}
        >
          待办样式
        </DropdownMenuItem>
        <DropdownMenuItem
          className={`flex-1 justify-center rounded-md py-1.5 text-xs font-medium cursor-pointer ${!isTodo ? 'bg-primary/20 text-primary' : 'hover:bg-accent'}`}
          onSelect={() => onUpdateGroupProps(project.id, group.id, { groupType: 'project' })}
        >
          文件夹样式
        </DropdownMenuItem>
      </div>
    </DropdownMenuContent>
  );
}
