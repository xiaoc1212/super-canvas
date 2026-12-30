/** workspaceSearch.ts — 卡片标题、匹配规则与跨项目搜索 */
import type { Project, SecretItem } from '../types.ts';

export const MAX_SEARCH_RESULTS = 50;

export interface SearchResult {
  key: string;
  kind: 'board' | 'frame' | 'card';
  projectId: string;
  groupId: string;
  targetId?: string;
  item?: SecretItem;
  title: string;
  path: string;
}

const LONG_TITLE = 24;

/** 列表里的短标题：长网页标题只留开头的正文，去掉后面的网站介绍；完整标题在悬停提示里 */
export function getCardShortTitle(item: SecretItem): string {
  const title = getCardDisplayTitle(item);
  if (item.type !== 'link' || title.length <= LONG_TITLE) return title;
  const cleaned = title.replace(/^\(\d+\)\s*/, '');
  const [first] = cleaned.split(/\s+[-–—|·•]\s+/);
  // 开头只是网站名时，后面才是正文，保留原样
  const isSiteName = item.value.toLowerCase().includes(first.toLowerCase().replace(/\s+/g, ''));
  return first.length >= 4 && !isSiteName ? first : cleaned;
}

export function getCardDisplayTitle(item: SecretItem): string {
  if (item.type === 'password') return (item.description || item.label || '').trim() || '账号密码';
  if (item.type === 'mindmap') return (item.value || item.label || '').trim() || '思维导图';
  if (item.label?.trim()) return item.label.trim();
  if (item.type === 'image') return '图片';
  if (item.type === 'link') {
    const url = item.value?.trim();
    if (!url) return '网页链接';
    try {
      return new URL(url).hostname || '网页链接';
    } catch {
      return url.slice(0, 40);
    }
  }
  if (item.value?.trim() && !item.value.startsWith('data:') && !item.value.startsWith('super-asset://')) {
    const firstLine = item.value
      .split('\n')
      .map(line => line
        .replace(/^[-*]\s*\[[ xX]\]\s*/, '')
        .replace(/^#+\s*/, '')
        .replace(/^```.*$/, '')
        .replace(/<[^>]+>/g, '')
        .trim())
      .find(Boolean);
    if (firstLine) return firstLine.slice(0, 40);
  }
  if (item.type === 'caption') return '未命名文字';
  if (item.type === 'text') return '未命名笔记';
  if (item.type === 'todo') return '待办清单';
  return '未命名内容';
}

/** 去掉 Markdown 标记后的正文摘要；密码与图片地址不外露 */
export function getCardSummary(item: SecretItem): string {
  if (item.type === 'password') return '密钥卡片';
  if (item.type === 'image') return '图片';
  if (item.type === 'link') return item.description || item.value;
  if (item.type === 'todo') {
    const lines = item.value.split('\n').filter(line => line.trim());
    const next = lines.find(line => !/\[[xX]\]/.test(line))?.replace(/^[-*]?\s*\[ \]\s*/, '').trim();
    const done = lines.filter(line => /\[[xX]\]/.test(line)).length;
    return `已完成 ${done}/${lines.length}${next ? `，下一项：${next}` : ''}`;
  }
  return item.value
    .replace(/```[^\n]*\n?/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function itemMatchesQuery(item: SecretItem, query: string): boolean {
  if (!query) return true;
  const normalized = query.toLowerCase();
  const fields = [getCardDisplayTitle(item), item.label, item.description];
  // 密码不参与搜索，避免通过结果猜出内容；图片的值是文件地址，没有意义
  if (item.type !== 'password' && item.type !== 'image' && !/^(data:|super-asset:)/.test(item.value || '')) {
    fields.push(item.value);
  }
  return fields.some(field => field?.toLowerCase().includes(normalized));
}

/** 搜索指定项目以外的全部项目；当前项目由左侧树直接筛选 */
export function searchOtherProjects(projects: Project[], query: string, currentProjectId: string | null): SearchResult[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];
  const results: SearchResult[] = [];
  for (const project of projects) {
    if (project.id === currentProjectId) continue;
    for (const group of project.groups) {
      const base = { projectId: project.id, groupId: group.id };
      const boardPath = `${project.name} / ${group.name}`;
      if (group.name.toLowerCase().includes(normalized)) {
        results.push({ ...base, key: group.id, kind: 'board', title: group.name, path: project.name });
      }
      for (const frame of group.canvasFrames ?? []) {
        if (frame.title.toLowerCase().includes(normalized)) {
          results.push({ ...base, key: frame.id, kind: 'frame', targetId: frame.id, title: frame.title, path: boardPath });
        }
      }
      for (const item of group.items) {
        if (item.type === 'board' || item.sidebarTodoList || !itemMatchesQuery(item, normalized)) continue;
        results.push({ ...base, key: item.id, kind: 'card', targetId: item.id, item, title: getCardDisplayTitle(item), path: boardPath });
      }
      if (results.length >= MAX_SEARCH_RESULTS) return results.slice(0, MAX_SEARCH_RESULTS);
    }
  }
  return results;
}
