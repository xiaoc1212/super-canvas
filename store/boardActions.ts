/**
 * boardActions.ts — 超级画板 Action Layer
 *
 * 将画板操作抽象为统一的 Action + Executor 模式。
 * 所有画板操作（UI 事件、AI 返回的 JSON、未来的 MCP 调用）
 * 都通过 executeAction() 执行，确保逻辑唯一且可测试。
 */

import {
  type SecretItem,
  type ItemType,
  type ActionResult,
  type CanvasFrame,
  type DrawingStroke,
  type DrawingShape,
  type Project,
  type ProjectGroup,
  normalizeItemType,
  migrateLegacyCodeValue,
} from '../types.ts';
import { arrangeItemsAsGrid, findVisibleCanvasPosition, getCanvasItemRect, getDefaultCardSize, snapToGrid, type CanvasPlacementOptions, type GridSortMode, type Rect } from '../boardLayout.ts';
import {
  buildMindmapFromTreeSpec,
  collectMindmapSubtreeIds,
  parseMarkdownOutlineToMindmap,
  type MindmapTreeSpec,
} from '../components/canvas/mindmapEngine.ts';

// ─── Action 类型定义 ───

export type BoardAction =
  | { type: 'create_card'; cardType: ItemType; title?: string; content?: string; position?: { x: number; y: number }; width?: number; height?: number; autoEdit?: boolean }
  | { type: 'create_cards'; cards: Array<{ cardType: ItemType; title?: string; content?: string; position?: { x: number; y: number } }> }
  | { type: 'create_todo'; items: string[]; title?: string; position?: { x: number; y: number } }
  | { type: 'create_mindmap'; title?: string; children?: MindmapTreeSpec[]; markdown?: string; position?: { x: number; y: number } }
  | { type: 'delete_cards'; cardIds: string[] }
  | { type: 'update_card'; cardId: string; updates: Partial<SecretItem> }
  | { type: 'align_cards'; cardIds: string[]; direction: 'left' | 'right' | 'top' | 'bottom' }
  | { type: 'arrange_cards'; cardIds: string[]; direction: 'horizontal' | 'vertical'; gap?: number }
  | { type: 'arrange_grid'; cardIds: string[]; sortBy?: GridSortMode; columns?: number; countsById?: Record<string, number> }
  | { type: 'create_link_summary'; url: string; summary: string; title?: string; position?: { x: number; y: number } }
  | { type: 'create_image_analysis'; imageUrl: string; analysis: string; title?: string; position?: { x: number; y: number } }
  | { type: 'update_cards'; cardIds: string[]; updates: Partial<SecretItem> }
  // ── 空间文件夹（画板层级）与无头 Harness 操作 ──
  | { type: 'create_board'; title: string; parentBoardId?: string; position?: { x: number; y: number }; openAfterCreate?: boolean; description?: string }
  | { type: 'move_cards_to_board'; cardIds: string[]; targetBoardId: string }
  | { type: 'open_board'; boardId: string }
  | { type: 'create_task'; title: string; parentTaskId?: string; startDate?: string; dueDate?: string; description?: string }
  | { type: 'create_subtasks'; parentTaskId: string; subtasks: Array<{ title: string; description?: string }> }
  | { type: 'complete_task'; taskId: string }
  | { type: 'update_task'; taskId: string; updates: { title?: string; checked?: boolean; startDate?: string; dueDate?: string; description?: string } }
  | { type: 'delete_task'; taskId: string }
  // ── 项目级导入与画布分组框 / 绘图层操作 ──
  | { type: 'import_project'; project: Project; openAfterImport?: boolean }
  | { type: 'append_boards'; projectId?: string; groups: ProjectGroup[]; openAfterAppend?: boolean }
  | { type: 'set_board_frames'; boardId?: string; frames: CanvasFrame[] }
  | { type: 'set_board_drawings'; boardId?: string; strokes?: DrawingStroke[]; shapes?: DrawingShape[] };

// ─── 执行器上下文接口 ───
// 连接到实际的数据操作（App.tsx 提供的回调）

export interface BoardActionContext {
  // 数据操作
  addItem: (item: SecretItem, options?: CanvasPlacementOptions) => void;
  addItems?: (items: SecretItem[]) => void;
  deleteItem: (id: string) => void;
  updateItem: (id: string, updates: Partial<SecretItem>) => void;
  updateItems?: (updates: { id: string; updates: Partial<SecretItem> }[]) => void;
  // 状态查询
  getItems: () => SecretItem[];
  getViewportCenter: () => { x: number; y: number };
  getSnapMode: () => boolean;
  /** 当前可见的画布范围；用于让新卡片出现在眼前 */
  getVisibleRect?: () => Rect | null;
  /** 卡片不在可见范围内时把画面移过去 */
  revealItem?: (id: string) => void;
  // 卡片尺寸查询（需要 DOM 信息）
  getCardSize: (item: SecretItem) => { w: number; h: number };
  // ── 空间文件夹（画板目录树）操作 ──
  addGroup?: (name: string, parentId?: string, props?: { startDate?: string; dueDate?: string; description?: string; position?: { x: number; y: number }; stayInCurrent?: boolean }) => string;
  deleteGroup?: (groupId: string) => void;
  updateGroupProps?: (groupId: string, props: Record<string, any>) => void;
  getGroups?: () => import('../types').ProjectGroup[];
  setActiveGroup?: (groupId: string) => void;
  moveCardsToGroup?: (cardIds: string[], targetGroupId: string) => number;
  activeBoardId?: string;
  importProject?: (project: Project, options?: { open?: boolean }) => { projectId: string; boardId: string | null };
  appendBoards?: (groups: ProjectGroup[], options?: { projectId?: string; open?: boolean }) => { projectId: string; boardId: string | null; addedCount: number } | null;
}

// ─── 辅助函数 ───

function computePosition(
  ctx: BoardActionContext,
  explicitPos?: { x: number; y: number },
  offsetIndex: number = 0
): { x: number; y: number } {
  const center = ctx.getViewportCenter();
  let x = explicitPos?.x ?? (center.x - 128);
  let y = explicitPos?.y ?? (center.y - 50);

  // 级联偏移（批量创建时避免重叠）
  x += offsetIndex * 20;
  y += offsetIndex * 20;

  if (ctx.getSnapMode()) {
    x = snapToGrid(x);
    y = snapToGrid(y);
  } else {
    x = Math.round(x);
    y = Math.round(y);
  }

  return { x, y };
}

function createCardItem(
  cardType: string,
  title: string | undefined,
  content: string | undefined,
  position: { x: number; y: number },
  widthOverride?: number,
  heightOverride?: number
): SecretItem {
  const normalizedType = normalizeItemType(cardType);
  const dim = getDefaultCardSize(normalizedType);
  let initialValue = content ?? '';
  if (cardType === 'code') {
    initialValue = migrateLegacyCodeValue(initialValue, title);
  }
  if (normalizedType === 'todo' && !initialValue) initialValue = '- [ ] ';

  return {
    id: crypto.randomUUID(),
    label: title ?? (normalizedType === 'mindmap' ? '中心主题' : ''),
    value: initialValue,
    type: normalizedType,
    x: position.x,
    y: position.y,
    isNew: true,
    width: widthOverride ?? (normalizedType === 'mindmap' ? undefined : dim.w),
    // link / mindmap 卡片不存固定高度，让内容自适应撑开
    height: heightOverride ?? (normalizedType === 'link' || normalizedType === 'mindmap' ? undefined : dim.h),
  };
}

/** 没有指定位置时放在眼前的空位；放不下则按默认规则摆放并移动画面 */
function addNewCard(ctx: BoardActionContext, item: SecretItem, hasPosition: boolean): void {
  if (hasPosition) {
    ctx.addItem(item, { preservePosition: true });
    return;
  }
  const visible = ctx.getVisibleRect?.();
  const { w, h } = getCanvasItemRect(item);
  const spot = visible && findVisibleCanvasPosition({ w, h }, ctx.getItems().map(getCanvasItemRect), visible);
  ctx.addItem(spot ? { ...item, ...spot } : item, { preservePosition: Boolean(spot) });
  ctx.revealItem?.(item.id);
}

// ─── 批量更新辅助 ───

function batchUpdate(
  ctx: BoardActionContext,
  updates: { id: string; updates: Partial<SecretItem> }[]
): void {
  if (updates.length === 0) return;
  if (ctx.updateItems) {
    ctx.updateItems(updates);
  } else {
    updates.forEach(u => ctx.updateItem(u.id, u.updates));
  }
}

function batchAdd(ctx: BoardActionContext, items: SecretItem[]): void {
  if (items.length === 0) return;
  if (ctx.addItems) {
    ctx.addItems(items);
  } else {
    items.forEach(item => ctx.addItem(item));
  }
}

// ─── Action 执行器 ───

export function executeAction(action: BoardAction, ctx: BoardActionContext): ActionResult {
  switch (action.type) {
    // ── 创建单张卡片 ──
    case 'create_card': {
      const pos = computePosition(ctx, action.position);
      const item = createCardItem(action.cardType, action.title, action.content, pos, action.width, action.height);
      if (action.content?.trim() || action.autoEdit === false) {
        item.isNew = false;
      }
      addNewCard(ctx, item, action.position !== undefined);
      return { success: true, message: `已创建 ${action.cardType} 卡片`, createdIds: [item.id] };
    }

    // ── 批量创建卡片 ──
    case 'create_cards': {
      const items = action.cards.map((card, idx) => {
        const pos = computePosition(ctx, card.position, idx);
        const item = createCardItem(card.cardType, card.title, card.content, pos);
        item.isNew = false;
        return item;
      });
      batchAdd(ctx, items);
      return {
        success: true,
        message: `已创建 ${items.length} 张卡片`,
        createdIds: items.map(i => i.id),
      };
    }

    // ── 树形批量创建思维导图（支持结构化 children 或 Markdown 大纲） ──
    case 'create_mindmap': {
      const anchor = computePosition(ctx, action.position);
      const idFactory = () => crypto.randomUUID();
      const nodes = action.markdown?.trim()
        ? parseMarkdownOutlineToMindmap(action.markdown, anchor, idFactory, action.title || '中心主题')
        : buildMindmapFromTreeSpec(
            { title: action.title || '中心主题', children: action.children },
            anchor,
            idFactory
          );
      if (nodes.length === 0) {
        return { success: false, message: '无法生成思维导图节点', error: 'EMPTY_MINDMAP' };
      }
      if (ctx.addItems) {
        ctx.addItems(nodes);
      } else {
        nodes.forEach(node => ctx.addItem(node, { preservePosition: true }));
      }
      return {
        success: true,
        message: `已创建思维导图（共 ${nodes.length} 个节点）`,
        createdIds: nodes.map(n => n.id),
      };
    }

    // ── 创建待办清单 ──
    case 'create_todo': {
      const pos = computePosition(ctx, action.position);
      const todoValue = action.items.map(item => `- [ ] ${item}`).join('\n');
      const dim = getDefaultCardSize('todo');
      const item: SecretItem = {
        id: crypto.randomUUID(),
        label: action.title ?? '',
        value: todoValue,
        type: 'todo',
        x: pos.x,
        y: pos.y,
        width: dim.w,
        height: dim.h,
      };
      addNewCard(ctx, item, action.position !== undefined);
      return {
        success: true,
        message: `已创建待办清单（${action.items.length} 项）`,
        createdIds: [item.id],
      };
    }

    // ── 删除卡片 ──
    case 'delete_cards': {
      action.cardIds.forEach(id => ctx.deleteItem(id));
      return { success: true, message: `已删除 ${action.cardIds.length} 张卡片` };
    }

    // ── 更新卡片 ──
    case 'update_card': {
      ctx.updateItem(action.cardId, action.updates);
      return { success: true, message: '已更新卡片' };
    }

    // ── 批量更新卡片 ──
    case 'update_cards': {
      const updates = action.cardIds.map(id => ({ id, updates: action.updates }));
      batchUpdate(ctx, updates);
      return { success: true, message: `已更新 ${action.cardIds.length} 张卡片` };
    }

    // ── 对齐卡片 ──
    case 'align_cards': {
      const items = ctx.getItems().filter(i => action.cardIds.includes(i.id));
      if (items.length < 2) {
        return { success: false, message: '至少需要 2 个卡片才能对齐', error: 'INSUFFICIENT_SELECTION' };
      }

      let updates: { id: string; updates: Partial<SecretItem> }[] = [];

      switch (action.direction) {
        case 'left': {
          const minX = Math.min(...items.map(i => i.x || 0));
          updates = items.map(i => ({ id: i.id, updates: { x: minX } }));
          break;
        }
        case 'right': {
          const maxR = Math.max(...items.map(i => (i.x || 0) + ctx.getCardSize(i).w));
          updates = items.map(i => ({ id: i.id, updates: { x: maxR - ctx.getCardSize(i).w } }));
          break;
        }
        case 'top': {
          const minY = Math.min(...items.map(i => i.y || 0));
          updates = items.map(i => ({ id: i.id, updates: { y: minY } }));
          break;
        }
        case 'bottom': {
          const maxB = Math.max(...items.map(i => (i.y || 0) + ctx.getCardSize(i).h));
          updates = items.map(i => ({ id: i.id, updates: { y: maxB - ctx.getCardSize(i).h } }));
          break;
        }
      }

      batchUpdate(ctx, updates);
      return { success: true, message: `已${action.direction}对齐 ${items.length} 张卡片` };
    }

    // ── 排列卡片 ──
    case 'arrange_cards': {
      const items = ctx.getItems().filter(i => action.cardIds.includes(i.id));
      if (items.length < 2) {
        return { success: false, message: '至少需要 2 个卡片才能排列', error: 'INSUFFICIENT_SELECTION' };
      }

      const gap = action.gap ?? 0;

      if (action.direction === 'horizontal') {
        items.sort((a, b) => (a.x || 0) - (b.x || 0));
        const baseY = Math.min(...items.map(i => i.y || 0));
        let cx = items[0].x || 0;
        const updates = items.map(item => {
          const u = { id: item.id, updates: { x: cx, y: baseY } };
          cx += ctx.getCardSize(item).w + gap;
          return u;
        });
        batchUpdate(ctx, updates);
      } else {
        items.sort((a, b) => (a.y || 0) - (b.y || 0));
        const baseX = Math.min(...items.map(i => i.x || 0));
        let cy = items[0].y || 0;
        const updates = items.map(item => {
          const u = { id: item.id, updates: { x: baseX, y: cy } };
          cy += ctx.getCardSize(item).h + gap;
          return u;
        });
        batchUpdate(ctx, updates);
      }

      return { success: true, message: `已${action.direction === 'horizontal' ? '横' : '竖'}排排列 ${items.length} 张卡片` };
    }

    // ── Fences 风格网格整理 / 排序（自动跳过思维导图子节点防打散；若移动导图根节点则整棵子树随动） ──
    case 'arrange_grid': {
      const allItems = ctx.getItems();
      const items = allItems.filter(
        i => action.cardIds.includes(i.id) && !(i.type === 'mindmap' && i.parentId)
      );
      if (items.length < 2) {
        return { success: false, message: '至少需要 2 个独立卡片才能整理为网格', error: 'INSUFFICIENT_SELECTION' };
      }

      const positions = arrangeItemsAsGrid(items, {
        sortBy: action.sortBy ?? 'position',
        columns: action.columns,
        countsById: action.countsById,
        getSize: item => {
          const full = items.find(candidate => candidate.id === item.id);
          return full ? ctx.getCardSize(full) : getDefaultCardSize(item.type);
        },
      });
      const itemMap = new Map(allItems.map(i => [i.id, i]));
      const updatesMap = new Map<string, { x: number; y: number }>();
      for (const pos of positions) {
        updatesMap.set(pos.id, { x: pos.x, y: pos.y });
        const root = itemMap.get(pos.id);
        if (root && root.type === 'mindmap' && !root.parentId) {
          const dx = pos.x - (root.x ?? 0);
          const dy = pos.y - (root.y ?? 0);
          if (dx !== 0 || dy !== 0) {
            const subtreeIds = collectMindmapSubtreeIds(allItems, [root.id]);
            subtreeIds.forEach(descId => {
              if (descId === root.id) return;
              const desc = itemMap.get(descId);
              if (desc) {
                updatesMap.set(descId, {
                  x: Math.round((desc.x ?? 0) + dx),
                  y: Math.round((desc.y ?? 0) + dy),
                });
              }
            });
          }
        }
      }
      batchUpdate(
        ctx,
        Array.from(updatesMap.entries()).map(([id, pos]) => ({ id, updates: pos }))
      );
      return { success: true, message: `已将 ${items.length} 项整理为整齐网格` };
    }



    // ── 链接 + 总结卡片（组合） ──
    case 'create_link_summary': {
      const linkDim = getDefaultCardSize('link');
      const textDim = getDefaultCardSize('text');
      const PAIR_GAP = 40;

      const linkPos = computePosition(ctx, action.position);
      const linkItem = createCardItem('link', action.title || '', action.url, linkPos, linkDim.w, linkDim.h);
      linkItem.isNew = false; // 已有URL，跳过编辑模式

      // 文本卡片放在链接卡片右侧
      const textX = linkPos.x + linkDim.w + PAIR_GAP;
      const textY = linkPos.y;
      const snappedTextX = ctx.getSnapMode() ? snapToGrid(textX) : Math.round(textX);
      const textItem = createCardItem('text', '📝 AI 总结', action.summary, { x: snappedTextX, y: textY }, textDim.w, textDim.h);
      textItem.isNew = false; // 已有内容，跳过编辑模式

      batchAdd(ctx, [linkItem, textItem]);
      return {
        success: true,
        message: `已创建链接卡片 + 总结卡片`,
        createdIds: [linkItem.id, textItem.id],
      };
    }

    // ── 图片 + 分析卡片（组合） ──
    case 'create_image_analysis': {
      const imgDim = getDefaultCardSize('image');
      const txtDim = getDefaultCardSize('text');
      const IMG_PAIR_GAP = 40;

      const imgPos = computePosition(ctx, action.position);
      const imgItem = createCardItem('image', action.title || '', action.imageUrl, imgPos, imgDim.w, imgDim.h);
      imgItem.isNew = false; // 已有URL，跳过编辑模式

      // 文本卡片放在图片卡片右侧
      const txtX = imgPos.x + imgDim.w + IMG_PAIR_GAP;
      const txtY = imgPos.y;
      const snappedTxtX = ctx.getSnapMode() ? snapToGrid(txtX) : Math.round(txtX);
      const txtItem = createCardItem('text', '🔍 AI 分析', action.analysis, { x: snappedTxtX, y: txtY }, txtDim.w, txtDim.h);
      txtItem.isNew = false; // 已有内容，跳过编辑模式

      batchAdd(ctx, [imgItem, txtItem]);
      return {
        success: true,
        message: `已创建图片卡片 + 分析卡片`,
        createdIds: [imgItem.id, txtItem.id],
      };
    }

    // ── 创建画板文件夹（空间文件夹）──
    case 'create_board': {
      if (!ctx.addGroup) {
        return { success: false, message: '当前环境不支持创建文件夹', error: 'NO_BOARD_CONTEXT' };
      }
      const pos = action.position ? computePosition(ctx, action.position) : undefined;
      const newBoardId = ctx.addGroup(action.title, action.parentBoardId, {
        description: action.description,
        position: pos,
        stayInCurrent: !action.openAfterCreate,
      });
      if (action.openAfterCreate) {
        ctx.setActiveGroup?.(newBoardId);
      }
      return {
        success: true,
        message: `已创建画板文件夹「${action.title}」`,
        createdIds: [newBoardId],
      };
    }

    // ── 将卡片移入目标画板文件夹 ──
    case 'move_cards_to_board': {
      if (!ctx.moveCardsToGroup) {
        return { success: false, message: '当前环境不支持跨画板移动卡片', error: 'NO_MOVE_CONTEXT' };
      }
      const movedCount = ctx.moveCardsToGroup(action.cardIds, action.targetBoardId);
      return {
        success: movedCount > 0,
        message: movedCount > 0 ? `已将 ${movedCount} 张卡片移入目标文件夹` : '没有可移动的卡片',
      };
    }

    // ── 切换打开指定画板文件夹 ──
    case 'open_board': {
      if (!ctx.setActiveGroup) {
        return { success: false, message: '当前环境不支持切换画板', error: 'NO_NAV_CONTEXT' };
      }
      ctx.setActiveGroup(action.boardId);
      return { success: true, message: `已打开画板 ${action.boardId}` };
    }

    // ── 创建任务（在任务树中创建新 Group）──
    case 'create_task': {
      if (!ctx.addGroup) {
        return { success: false, message: '当前环境不支持任务操作', error: 'NO_TASK_CONTEXT' };
      }
      const newGroupId = ctx.addGroup(action.title, action.parentTaskId, {
        startDate: action.startDate,
        dueDate: action.dueDate,
        description: action.description,
      });
      const dateInfo = action.startDate ? `，开始日期: ${action.startDate}` : '';
      const parentInfo = action.parentTaskId ? '（子任务）' : '';
      return { success: true, message: `已创建任务「${action.title}」${parentInfo}${dateInfo}`, createdIds: [newGroupId] };
    }

    // ── 批量创建子任务 ──
    case 'create_subtasks': {
      if (!ctx.addGroup) {
        return { success: false, message: '当前环境不支持任务操作', error: 'NO_TASK_CONTEXT' };
      }
      const createdIds: string[] = [];
      for (const sub of action.subtasks) {
        const subId = ctx.addGroup(sub.title, action.parentTaskId, {
          description: sub.description,
        });
        createdIds.push(subId);
      }
      return {
        success: true,
        message: `已在任务下创建 ${action.subtasks.length} 个子任务`,
        createdIds,
      };
    }

    // ── 完成任务 ──
    case 'complete_task': {
      if (!ctx.updateGroupProps) {
        return { success: false, message: '当前环境不支持任务操作', error: 'NO_TASK_CONTEXT' };
      }
      ctx.updateGroupProps(action.taskId, { checked: true });
      return { success: true, message: '已标记任务为完成' };
    }

    // ── 更新任务 ──
    case 'update_task': {
      if (!ctx.updateGroupProps) {
        return { success: false, message: '当前环境不支持任务操作', error: 'NO_TASK_CONTEXT' };
      }
      const props: Record<string, any> = {};
      if (action.updates.title !== undefined) props.name = action.updates.title;
      if (action.updates.checked !== undefined) props.checked = action.updates.checked;
      if (action.updates.startDate !== undefined) props.startDate = action.updates.startDate;
      if (action.updates.dueDate !== undefined) props.dueDate = action.updates.dueDate;
      if (action.updates.description !== undefined) props.description = action.updates.description;
      ctx.updateGroupProps(action.taskId, props);
      return { success: true, message: '已更新任务' };
    }

    // ── 删除任务 ──
    case 'delete_task': {
      if (!ctx.deleteGroup) {
        return { success: false, message: '当前环境不支持任务操作', error: 'NO_TASK_CONTEXT' };
      }
      // 查找任务名称用于反馈
      const groups = ctx.getGroups?.() || [];
      const targetGroup = groups.find(g => g.id === action.taskId);
      const taskName = targetGroup?.name || action.taskId;
      ctx.deleteGroup(action.taskId);
      return { success: true, message: `已删除任务「${taskName}」` };
    }

    // ── 导入全新独立项目（自动避开既有 ID，不覆盖任何现有项目） ──
    case 'import_project': {
      if (!ctx.importProject) {
        return { success: false, message: '当前环境不支持导入项目', error: 'NO_PROJECT_IMPORT_CONTEXT' };
      }
      const created = ctx.importProject(action.project, { open: action.openAfterImport !== false });
      return {
        success: true,
        message: `已导入新项目「${action.project.name || '新建演示项目'}」`,
        createdIds: created.boardId ? [created.projectId, created.boardId] : [created.projectId],
      };
    }

    // ── 向既有空间项目安全追加一组新画板（含主文件夹及子文件夹，绝不覆盖已有画板） ──
    case 'append_boards': {
      if (!ctx.appendBoards) {
        return { success: false, message: '当前环境不支持追加画板树', error: 'NO_BOARD_APPEND_CONTEXT' };
      }
      const result = ctx.appendBoards(action.groups, {
        projectId: action.projectId,
        open: action.openAfterAppend !== false,
      });
      if (!result) {
        return { success: false, message: '找不到目标空间项目', error: 'PROJECT_NOT_FOUND' };
      }
      return {
        success: true,
        message: `已向空间项目追加 ${result.addedCount} 个画板`,
        createdIds: result.boardId ? [result.boardId] : [],
      };
    }

    // ── 设置指定画板的分组框 ──
    case 'set_board_frames': {
      const targetBoardId = action.boardId || ctx.activeBoardId;
      if (!ctx.updateGroupProps || !targetBoardId) {
        return { success: false, message: '当前没有可更新分组框的目标画板', error: 'NO_BOARD_CONTEXT' };
      }
      ctx.updateGroupProps(targetBoardId, { canvasFrames: action.frames });
      return { success: true, message: `已更新画板分组框（${action.frames.length} 个）` };
    }

    // ── 设置指定画板的笔迹与矢量图形 ──
    case 'set_board_drawings': {
      const targetBoardId = action.boardId || ctx.activeBoardId;
      if (!ctx.updateGroupProps || !targetBoardId) {
        return { success: false, message: '当前没有可更新绘图的目标画板', error: 'NO_BOARD_CONTEXT' };
      }
      const patch: Record<string, unknown> = {};
      if (action.strokes !== undefined) patch.strokes = action.strokes;
      if (action.shapes !== undefined) patch.shapes = action.shapes;
      ctx.updateGroupProps(targetBoardId, patch);
      return {
        success: true,
        message: `已更新画板绘图层（${action.strokes?.length ?? 0} 笔画 / ${action.shapes?.length ?? 0} 形状）`,
      };
    }

    default:
      return { success: false, message: `未知的操作类型: ${(action as any).type}`, error: 'UNKNOWN_ACTION' };
  }
}
