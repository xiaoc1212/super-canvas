/**
 * boardActions.ts — 超级画板 Action Layer
 *
 * 将画板操作抽象为统一的 Action + Executor 模式。
 * 所有画板操作（UI 事件、AI 返回的 JSON、未来的 MCP 调用）
 * 都通过 executeAction() 执行，确保逻辑唯一且可测试。
 */

import { SecretItem, ItemType, ActionResult, normalizeItemType, migrateLegacyCodeValue } from '../types';
import { MINDMAP_NODE_SPACING_X, getDefaultCardSize, snapToGrid } from '../boardLayout';

// ─── Action 类型定义 ───

export type BoardAction =
  | { type: 'create_card'; cardType: ItemType; title?: string; content?: string; position?: { x: number; y: number }; width?: number; height?: number }
  | { type: 'create_cards'; cards: Array<{ cardType: ItemType; title?: string; content?: string; position?: { x: number; y: number } }> }
  | { type: 'create_todo'; items: string[]; title?: string; position?: { x: number; y: number } }
  | { type: 'delete_cards'; cardIds: string[] }
  | { type: 'update_card'; cardId: string; updates: Partial<SecretItem> }
  | { type: 'align_cards'; cardIds: string[]; direction: 'left' | 'right' | 'top' | 'bottom' }
  | { type: 'arrange_cards'; cardIds: string[]; direction: 'horizontal' | 'vertical'; gap?: number }
  | { type: 'generate_demo' }
  | { type: 'create_link_summary'; url: string; summary: string; title?: string; position?: { x: number; y: number } }
  | { type: 'create_image_analysis'; imageUrl: string; analysis: string; title?: string; position?: { x: number; y: number } }
  | { type: 'update_cards'; cardIds: string[]; updates: Partial<SecretItem> };

// ─── 执行器上下文接口 ───
// 连接到实际的数据操作（App.tsx 提供的回调）

export interface BoardActionContext {
  // 数据操作
  addItem: (item: SecretItem) => void;
  addItems?: (items: SecretItem[]) => void;
  deleteItem: (id: string) => void;
  updateItem: (id: string, updates: Partial<SecretItem>) => void;
  updateItems?: (updates: { id: string; updates: Partial<SecretItem> }[]) => void;
  // 状态查询
  getItems: () => SecretItem[];
  getViewportCenter: () => { x: number; y: number };
  getSnapMode: () => boolean;
  // 卡片尺寸查询（需要 DOM 信息）
  getCardSize: (item: SecretItem) => { w: number; h: number };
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
    width: widthOverride ?? dim.w,
    height: heightOverride ?? dim.h,
  };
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
      if (action.content?.trim()) {
        item.isNew = false;
      }
      ctx.addItem(item);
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
      ctx.addItem(item);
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

    // ── 生成演示页面 ──
    case 'generate_demo': {
      const center = ctx.getViewportCenter();
      const startX = snapToGrid(center.x - 500);
      const startY = snapToGrid(center.y - 300);

      const tText = getDefaultCardSize('text');
      const tTodo = getDefaultCardSize('todo');
      const tPwd = getDefaultCardSize('password');
      const tImg = getDefaultCardSize('image');
      const tMm = getDefaultCardSize('mindmap');

      const gap = 40;
      const r1Y = startY;
      const r2Y = startY + Math.max(tText.h || 180, tTodo.h || 200) + gap;
      const r3Y = r2Y + Math.max(tPwd.h || 140, tText.h || 240) + gap;

      const rootId = crypto.randomUUID();
      const child1Id = crypto.randomUUID();
      const child2Id = crypto.randomUUID();

      const demoItems: SecretItem[] = [
        // 第一排：文本, 待办
        { id: crypto.randomUUID(), label: '', value: '这是一段普通的文本记录，\n可以调整大小，自动适应内容。', type: 'text', x: startX, y: r1Y, width: tText.w, height: tText.h, isNew: false } as SecretItem,
        { id: crypto.randomUUID(), label: '', value: '- [ ] 购买服务器\n- [x] 部署环境\n- [ ] 编写接口文档', type: 'todo', x: startX + tText.w + gap, y: r1Y, width: tTodo.w, height: tTodo.h, isNew: false } as SecretItem,
        // 第二排：密码, Markdown 代码块
        { id: crypto.randomUUID(), label: '数据库', value: 'root\n123456', type: 'password', x: startX, y: r2Y, width: tPwd.w, height: tPwd.h, isNew: false } as SecretItem,
        { id: crypto.randomUUID(), label: 'Python 示例', value: '```python\ndef hello_world():\n    print(\"Hello, Canvas!\")\n```', type: 'text', x: startX + tPwd.w + gap, y: r2Y, width: tText.w, height: tText.h, isNew: false } as SecretItem,
        // 第三排：图片
        { id: crypto.randomUUID(), label: '', value: 'https://images.unsplash.com/photo-1707343843437-caacff5cfa74', type: 'image', x: startX, y: r3Y, width: tImg.w, height: tImg.h, isNew: false } as SecretItem,
        // 思维导图
        { id: rootId, label: '', value: '核心需求', type: 'mindmap', x: startX + tText.w + tTodo.w + gap * 2, y: r1Y, width: tMm.w, height: tMm.h, isNew: false } as SecretItem,
        { id: child1Id, label: '', value: '模块A', type: 'mindmap', x: startX + tText.w + tTodo.w + gap * 2 + MINDMAP_NODE_SPACING_X, y: r1Y - 40, width: tMm.w, height: tMm.h, isNew: false, parentId: rootId } as SecretItem,
        { id: child2Id, label: '', value: '模块B', type: 'mindmap', x: startX + tText.w + tTodo.w + gap * 2 + MINDMAP_NODE_SPACING_X, y: r1Y + 40, width: tMm.w, height: tMm.h, isNew: false, parentId: rootId } as SecretItem,
      ];

      // 逐个添加以保持与原代码一致的行为（思维导图需要顺序添加才能正确建立 parentId 引用）
      demoItems.forEach(item => ctx.addItem(item));

      return {
        success: true,
        message: `已生成演示页面（${demoItems.length} 张卡片）`,
        createdIds: demoItems.map(i => i.id),
      };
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

    default:
      return { success: false, message: '未知的操作类型', error: 'UNKNOWN_ACTION' };
  }
}
