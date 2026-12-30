import { CANVAS_CENTER, FOLDER_ICON_SIZE, getCanvasInsertionAnchor, placeNewCanvasItems, snapToGrid } from './boardLayout.ts';

export type ItemType = 'caption' | 'text' | 'password' | 'image' | 'todo' | 'mindmap' | 'link' | 'board';
export type LegacyItemType = ItemType | 'code';
export type WorkspaceNodeType = 'folder' | 'canvas';

export type DrawingLayer = 'front' | 'back';
export type StrokeTool = 'pen' | 'highlighter';

export interface DrawingPoint {
  x: number;
  y: number;
  pressure: number;
}

export interface DrawingStroke {
  id: string;
  points: DrawingPoint[];
  color: string;
  size: number;
  tool?: StrokeTool;
  opacity?: number;
  simulatePressure?: boolean;
  layer?: DrawingLayer;
  createdAt?: number;
}

export type ShapeType = 'rectangle' | 'circle' | 'line' | 'dashed-line' | 'arrow';

export interface DrawingShape {
  id: string;
  type: ShapeType;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: string;
  strokeWidth: number;
  filled?: boolean;
  layer?: DrawingLayer;
  createdAt?: number;
}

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
  fontSize?: number;
  textBold?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  textTone?: 'ink' | 'blue' | 'teal' | 'orange' | 'red';
  description?: string;
  thumbnailUrl?: string;
  compactLink?: boolean;
  checked?: boolean;
  dueDate?: string;
  quadrant?: 1 | 2 | 3 | 4;
  todoStatus?: 'todo' | 'doing' | 'done';
  linkedGroupId?: string; // 当 type === 'board' 时关联的左侧树节点 ID
  sidebarTodoList?: boolean;
  mindmapManualWidth?: boolean; // 导图节点是否被用户手动拖拽调整过换行宽度
  mindmapSide?: 'left' | 'right'; // 导图一级分支展开方向（支持左右双向布局）
  mindmapCollapsed?: boolean; // 导图分支是否折叠
}

export interface CanvasFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cardIds: string[];
  collapsed?: boolean;
}

export interface ProjectGroup {
  id: string;
  name: string;
  parentId?: string;
  checked?: boolean;
  items: SecretItem[];
  strokes?: DrawingStroke[];
  shapes?: DrawingShape[];
  canvasFrames?: CanvasFrame[];
  icon?: string;
  color?: string;
  startDate?: string;   // ISO date string, e.g. '2026-06-17'
  dueDate?: string;     // ISO date string
  description?: string; // 任务描述
  groupType?: 'todo' | 'project'; // 节点类型：项目或待办
  favorite?: boolean;       // 显示在左侧顶部的收藏里
  contentHidden?: boolean;  // 左侧、搜索和文件夹图标上不显示里面的内容，对下级同样生效
  keepInTodoList?: boolean; // 待办转为文件夹后，继续显示在原清单中
  nodeType?: WorkspaceNodeType;   // 视图形态：folder(文件夹目录视图) | canvas(无限画板视图)
}

export interface Project {
  id: string;
  name: string;
  icon: string; // Lucide icon name or emoji
  checked?: boolean;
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

const ITEM_TYPE_SET = new Set<ItemType>(['caption', 'text', 'password', 'image', 'todo', 'mindmap', 'link', 'board']);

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
  if (item.type === 'caption') {
    return {
      ...item,
      type: 'caption',
      fontSize: [14, 16, 20, 24, 32, 40, 52, 64, 80].includes(item.fontSize ?? 0) ? item.fontSize : 32,
      textTone: ['ink', 'blue', 'teal', 'orange', 'red'].includes(item.textTone ?? '') ? item.textTone : 'ink',
      textAlign: item.textAlign === 'right' || item.textAlign === 'center' ? item.textAlign : 'left',
      textBold: item.textBold !== false,
    };
  }
  if (item.type === 'code') {
    return {
      ...item,
      type: 'text',
      value: migrateLegacyCodeValue(item.value || '', item.label || ''),
    };
  }
  if (item.type === 'board') {
    const offsetX = Math.max(0, ((item.width ?? FOLDER_ICON_SIZE.w) - FOLDER_ICON_SIZE.w) / 2);
    const offsetY = Math.max(0, ((item.height ?? FOLDER_ICON_SIZE.h) - FOLDER_ICON_SIZE.h) / 2);
    return {
      ...item,
      type: 'board',
      x: item.x !== undefined && offsetX > 0 ? snapToGrid(item.x + offsetX) : item.x,
      y: item.y !== undefined && offsetY > 0 ? snapToGrid(item.y + offsetY) : item.y,
      width: FOLDER_ICON_SIZE.w,
      height: FOLDER_ICON_SIZE.h,
    };
  }

  return {
    ...item,
    type: normalizeItemType(item.type),
  };
}

export function getWorkspaceGroupTypes(groups: ProjectGroup[]): Map<string, 'todo' | 'project'> {
  const byId = new Map(groups.map(group => [group.id, group]));
  const types = new Map<string, 'todo' | 'project'>();
  const visiting = new Set<string>();
  const resolve = (id: string): 'todo' | 'project' => {
    const cached = types.get(id);
    if (cached) return cached;
    const group = byId.get(id);
    if (!group || visiting.has(id)) return 'project';
    visiting.add(id);
    const type = group.groupType ?? (group.parentId ? resolve(group.parentId) : 'project');
    visiting.delete(id);
    types.set(id, type);
    return type;
  };
  groups.forEach(group => resolve(group.id));
  return types;
}

export function isSidebarTodo(group: ProjectGroup, effectiveType = group.groupType): boolean {
  return effectiveType === 'todo' || group.keepInTodoList === true;
}

export function sidebarTodoListId(groupId: string): string {
  return `sidebar-todos-${groupId}`;
}

export function normalizeCanvasFrames(frames: CanvasFrame[] | undefined, items: SecretItem[]): CanvasFrame[] | undefined {
  if (!Array.isArray(frames)) return undefined;
  const available = new Set(items.map(item => item.id));
  const seen = new Set<string>();
  const result: CanvasFrame[] = [];
  for (const frame of frames) {
    if (!frame || typeof frame.id !== 'string' || seen.has(frame.id) || !Array.isArray(frame.cardIds)) continue;
    if (![frame.x, frame.y, frame.width, frame.height].every(Number.isFinite) || frame.width <= 0 || frame.height <= 0) continue;
    seen.add(frame.id);
    const cardIds = frame.cardIds.filter(id => available.delete(id));
    if (!cardIds.length) continue;
    result.push({ ...frame, title: typeof frame.title === 'string' && frame.title.trim() ? frame.title.trim() : '分组', cardIds });
  }
  return result.length ? result : undefined;
}

export function normalizeProjectData(projects: Project[]): Project[] {
  return projects.map(project => {
    const groupTypes = getWorkspaceGroupTypes(project.groups);
    const groupIdMap = new Map<string, ProjectGroup>();
    const childrenByParent = new Map<string, ProjectGroup[]>();
    project.groups.forEach(g => {
      groupIdMap.set(g.id, g);
      if (g.parentId) {
        const siblings = childrenByParent.get(g.parentId) ?? [];
        siblings.push(g);
        childrenByParent.set(g.parentId, siblings);
      }
    });

    return {
      ...project,
      groups: project.groups.map(group => {
        const wideFolderIds = new Set((group.items || []).filter(item => item.type === 'board' && (item.width ?? 0) > FOLDER_ICON_SIZE.w).map(item => item.id));
        const rawItems = (group.items || []).map(normalizeSecretItem);
        const childGroups = childrenByParent.get(group.id) ?? [];
        const todoIds = new Set(childGroups.filter(g => isSidebarTodo(g, groupTypes.get(g.id))).map(g => g.id));
        const previousTodoCard = rawItems.find(item => item.sidebarTodoList);
        const previousTaskFolder = rawItems.find(item => item.type === 'board' && item.linkedGroupId && todoIds.has(item.linkedGroupId));
        // 过滤掉指向已不存在子分组的孤立 board 卡片，并同步已有 board 卡片标题
        const validItems = rawItems
          .filter(item => {
            if (item.sidebarTodoList) return false;
            if (item.type === 'board' && item.linkedGroupId) {
              return groupIdMap.has(item.linkedGroupId) && !todoIds.has(item.linkedGroupId);
            }
            return true;
          })
          .map(item => {
            if (item.type === 'board' && item.linkedGroupId) {
              const linked = groupIdMap.get(item.linkedGroupId);
              if (linked && item.label !== linked.name) {
                return { ...item, label: linked.name };
              }
            }
            return item;
          });

        // 直接创建的文件夹保有独立画布入口，待办文件夹从清单行进入。
        const existingLinkedIds = new Set(
          validItems
            .filter(i => i.type === 'board' && i.linkedGroupId)
            .map(i => i.linkedGroupId as string)
        );
        for (const child of childGroups) {
          if (!todoIds.has(child.id) && !existingLinkedIds.has(child.id)) {
            validItems.push({
              id: `board-card-${child.id}`,
              type: 'board',
              label: child.name,
              value: '',
              linkedGroupId: child.id,
              width: FOLDER_ICON_SIZE.w,
              height: FOLDER_ICON_SIZE.h,
            });
          }
        }

        if (todoIds.size > 0) {
          const anchor = getCanvasInsertionAnchor(validItems);
          validItems.push({
            id: sidebarTodoListId(group.id),
            type: 'todo',
            label: '待办事项',
            value: '',
            sidebarTodoList: true,
            x: previousTodoCard?.x ?? previousTaskFolder?.x ?? anchor.x,
            y: previousTodoCard?.y ?? previousTaskFolder?.y ?? anchor.y,
            width: previousTodoCard?.width ?? 320,
            height: Math.max(previousTodoCard?.height ?? 0, Math.min(380, Math.ceil((49 + todoIds.size * 35) / 20) * 20)),
          });
        }

        const independent = validItems.filter(item => item.type !== 'board' && !item.sidebarTodoList);
        const todoLists = placeNewCanvasItems(validItems.filter(item => item.sidebarTodoList), independent);
        const list = todoLists[0];
        const folders = validItems.filter(item => item.type === 'board').map(item => {
          const legacyDefault = wideFolderIds.has(item.id) &&
            Math.abs((item.x ?? CANVAS_CENTER) - CANVAS_CENTER) < 1000 &&
            Math.abs((item.y ?? CANVAS_CENTER) - CANVAS_CENTER) < 1000;
          const isFarFromList = list && (Math.abs((item.x ?? list.x!) - list.x!) > 1200 || Math.abs((item.y ?? list.y!) - list.y!) > 900);
          return legacyDefault && isFarFromList ? { ...item, x: undefined, y: undefined } : item;
        });
        const positionedFolders = placeNewCanvasItems(folders, [...independent, ...todoLists]);
        const positions = new Map([...todoLists, ...positionedFolders].map(item => [item.id, item]));
        const items = validItems.map(item => positions.get(item.id) ?? item);

        return {
          ...group,
          groupType: groupTypes.get(group.id),
          nodeType: 'canvas',
          items,
          canvasFrames: normalizeCanvasFrames(group.canvasFrames, items),
          strokes: Array.isArray(group.strokes) ? group.strokes : undefined,
          shapes: Array.isArray(group.shapes) ? group.shapes : undefined,
        };
      }),
    };
  });
}
