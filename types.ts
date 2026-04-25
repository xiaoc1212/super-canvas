export type ItemType = 'text' | 'password' | 'image' | 'todo' | 'mindmap' | 'link';
export type LegacyItemType = ItemType | 'code';

export interface SecretItem {
  id: string;
  label: string;
  value: string;
  type: ItemType;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  isNew?: boolean;
  parentId?: string;
  noteColor?: number;
  description?: string;
  thumbnailUrl?: string;
  checked?: boolean;
  dueDate?: string;
  quadrant?: 1 | 2 | 3 | 4;
  todoStatus?: 'todo' | 'doing' | 'done';
}

export interface ProjectGroup {
  id: string;
  name: string;
  items: SecretItem[];
}

export interface Project {
  id: string;
  name: string;
  icon: string; // Lucide icon name or emoji
  groups: ProjectGroup[];
}

// Just for props and state management
export type ViewMode = 'desktop' | 'mobile_nav';

// Action Layer — 操作执行结果
export interface ActionResult {
  success: boolean;
  message: string;
  createdIds?: string[];
  error?: string;
}

type LegacySecretItem = Omit<SecretItem, 'type'> & {
  type: LegacyItemType | string;
};

const ITEM_TYPE_SET = new Set<ItemType>(['text', 'password', 'image', 'todo', 'mindmap', 'link']);

function normalizeCodeFenceLanguage(label: string): string {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return '';
  return /^[a-z0-9_+-]+$/.test(normalized) ? normalized : '';
}

export function migrateLegacyCodeValue(value: string, label: string = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('```')) return trimmed;

  const lang = normalizeCodeFenceLanguage(label);
  return `\`\`\`${lang}\n${trimmed}\n\`\`\``;
}

export function normalizeItemType(type: string | null | undefined): ItemType {
  if (type === 'code') return 'text';
  if (type && ITEM_TYPE_SET.has(type as ItemType)) return type as ItemType;
  return 'text';
}

export function normalizeSecretItem(item: LegacySecretItem): SecretItem {
  if (item.type === 'code') {
    return {
      ...item,
      type: 'text',
      value: migrateLegacyCodeValue(item.value || '', item.label || ''),
    };
  }

  return {
    ...item,
    type: normalizeItemType(item.type),
  };
}

export function normalizeProjectData(projects: Project[]): Project[] {
  return projects.map(project => ({
    ...project,
    groups: project.groups.map(group => ({
      ...group,
      items: group.items.map(normalizeSecretItem),
    })),
  }));
}
