/**
 * drafts.ts — 编辑中草稿登记处
 *
 * 编辑框里的内容要到失焦才写入 projects。这里登记尚未提交的内容，
 * 存盘时叠加到待写数据上，避免关窗或崩溃丢字，同时不影响撤销栈与 Esc 取消。
 */
import type { Project, SecretItem } from '../types.ts';

export type DraftPatch = Partial<Pick<SecretItem, 'value' | 'label' | 'description' | 'width' | 'height'>>;

const drafts = new Map<string, DraftPatch>();
const listeners = new Set<() => void>();
const orphanListeners = new Set<(itemId: string, patch: DraftPatch) => void>();

function isSamePatch(a: DraftPatch | undefined, b: DraftPatch): boolean {
  if (!a) return false;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])] as (keyof DraftPatch)[];
  return keys.every(key => a[key] === b[key]);
}

/** 登记或更新草稿；传 null 表示编辑已提交或取消 */
export function setDraft(itemId: string, patch: DraftPatch | null): void {
  if (!patch || Object.keys(patch).length === 0) {
    if (!drafts.delete(itemId)) return;
  } else {
    if (isSamePatch(drafts.get(itemId), patch)) return;
    drafts.set(itemId, patch);
  }
  listeners.forEach(listener => listener());
}

/** 编辑中的卡片被卸载：把草稿转交给工作区正式提交，而不是丢弃 */
export function releaseDraft(itemId: string): void {
  const patch = drafts.get(itemId);
  if (!patch) return;
  drafts.delete(itemId);
  orphanListeners.forEach(listener => listener(itemId, patch));
}

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function subscribeOrphanDrafts(listener: (itemId: string, patch: DraftPatch) => void): () => void {
  orphanListeners.add(listener);
  return () => { orphanListeners.delete(listener); };
}

/** 返回叠加了草稿的新数据；没有命中时返回原引用 */
export function applyDrafts(projects: Project[], source: ReadonlyMap<string, DraftPatch> = drafts): Project[] {
  if (source.size === 0) return projects;
  let anyChanged = false;
  const next = projects.map(project => {
    // 文件夹卡片的名称以关联画板为准，读取时会被画板名覆盖，因此要同步改名
    const renamedGroups = new Map<string, string>();
    let projectChanged = false;
    const groups = project.groups.map(group => {
      if (!group.items.some(item => source.has(item.id))) return group;
      return {
        ...group,
        items: group.items.map(item => {
          const patch = source.get(item.id);
          if (!patch || (Object.keys(patch) as (keyof DraftPatch)[]).every(key => item[key] === patch[key])) return item;
          projectChanged = true;
          if (item.type === 'board' && item.linkedGroupId && patch.label?.trim()) {
            renamedGroups.set(item.linkedGroupId, patch.label.trim());
          }
          return { ...item, ...patch };
        }),
      };
    });
    if (!projectChanged) return project;
    anyChanged = true;
    return {
      ...project,
      groups: renamedGroups.size === 0
        ? groups
        : groups.map(group => renamedGroups.has(group.id) ? { ...group, name: renamedGroups.get(group.id)! } : group),
    };
  });
  return anyChanged ? next : projects;
}
