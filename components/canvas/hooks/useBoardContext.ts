import { useMemo } from 'react';
import { ProjectGroup, getWorkspaceGroupTypes, isSidebarTodo } from '../../../types';

export interface UseBoardContextOptions {
    group: ProjectGroup;
    taskTreeGroups: ProjectGroup[];
}

export function useBoardContext({ group, taskTreeGroups }: UseBoardContextOptions) {
    const sidebarTasks = useMemo(() => {
      if (!group || !taskTreeGroups) return [];
      const types = getWorkspaceGroupTypes(taskTreeGroups);
      const hasChildren = new Set(taskTreeGroups.map(task => task.parentId));
      return taskTreeGroups
        .filter(task => task.parentId === group.id && isSidebarTodo(task, types.get(task.id)))
        .map(task => {
          const hasContent = hasChildren.has(task.id) || task.items.some(item => !item.sidebarTodoList) || task.strokes?.length || task.shapes?.length;
          return hasContent && task.groupType !== 'project' ? { ...task, groupType: 'project' as const } : task;
        });
    }, [taskTreeGroups, group?.id]);

    // 构建顶部面包屑路径，方便从子画板/子文件夹快速返回或拖放归档到上级
    const breadcrumbTrail = useMemo(() => {
      if (!group) return [];
      const groups = taskTreeGroups || [];
      const map = new Map<string, ProjectGroup>();
      groups.forEach(g => map.set(g.id, g));
      const trail: ProjectGroup[] = [];
      let curr: ProjectGroup | undefined = group;
      const visited = new Set<string>();
      while (curr && !visited.has(curr.id)) {
        visited.add(curr.id);
        trail.unshift(curr);
        curr = curr.parentId ? map.get(curr.parentId) : undefined;
      }
      return trail;
    }, [group, taskTreeGroups]);

    return {
        breadcrumbTrail,
        sidebarTasks,
    };
}
