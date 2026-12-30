import type { Project, ProjectGroup } from '../types.ts';

/** 设置了“隐藏内容”的文件夹，以及它们的全部下级 */
export function getHiddenGroupIds(groups: ProjectGroup[]): Set<string> {
  const byId = new Map(groups.map(group => [group.id, group]));
  const isHidden = (group: ProjectGroup): boolean => {
    const visited = new Set<string>();
    for (let current: ProjectGroup | undefined = group; current && !visited.has(current.id); current = byId.get(current.parentId ?? '')) {
      if (current.contentHidden) return true;
      visited.add(current.id);
    }
    return false;
  };
  return new Set(groups.filter(isHidden).map(group => group.id));
}

/** 供左侧和搜索使用的项目：隐藏内容的文件夹只保留子文件夹，原数据不变 */
export function withoutHiddenContent(project: Project): Project {
  const hidden = getHiddenGroupIds(project.groups);
  if (hidden.size === 0) return project;
  return {
    ...project,
    groups: project.groups.map(group => hidden.has(group.id)
      ? { ...group, canvasFrames: undefined, items: group.items.filter(item => item.type === 'board') }
      : group),
  };
}
