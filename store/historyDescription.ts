/** historyDescription.ts — 根据前后数据差异，说明撤销或重做影响了哪个画板 */
import type { Project, ProjectGroup } from '../types.ts';

export interface HistoryChange {
  projectId: string;
  groupId: string;
  boardName: string;
}

function findChangedGroup(from: Project, to: Project): ProjectGroup | undefined {
  const previous = new Map(from.groups.map(group => [group.id, group]));
  const changed = to.groups.filter(group => previous.get(group.id) !== group);
  // 文件夹增减会同时改动上级入口卡片，优先指向仍然存在的画板
  return changed.find(group => previous.has(group.id)) ?? changed[0];
}

/** 找出改动所在且现在仍能打开的画板；没有可跳转的位置时返回 null */
export function describeHistoryChange(from: Project[], to: Project[]): HistoryChange | null {
  const previous = new Map(from.map(project => [project.id, project]));
  for (const project of to) {
    const before = previous.get(project.id);
    if (before === project) continue;
    const group = before ? findChangedGroup(before, project) : project.groups[0];
    if (group) return { projectId: project.id, groupId: group.id, boardName: group.name };
  }
  return null;
}
