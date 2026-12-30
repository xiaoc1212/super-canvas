/**
 * canvasPerfStore.ts — 画布高性能共享基础设施
 *
 * 对标 tldraw / React Flow 成熟画布实践，消除三大性能瓶颈：
 * 1. 全局 ResizeObserver 卡片尺寸内存缓存：拖拽/框选/对齐 O(1) 读取尺寸，零 querySelector 同步回流
 * 2. 按 ID 精准订阅的多卡跟随分发器：单卡拖拽零广播开销，多卡拖拽仅通知被选中的跟随节点
 * 3. 零重渲染的 Milanote 空间文件夹悬停探测总线：拖拽卡片经过子文件夹卡片 / 左侧目录树 / 顶部面包屑时直接高亮目标
 */

import type { DrawingShape } from '../../types';

export interface CachedSize {
  w: number;
  h: number;
}

export interface ShapeInteractionPreview {
  dx: number;
  dy: number;
  resizedShape?: DrawingShape | null;
}

type GroupDragSubscriber = (dx: number, dy: number) => void;

const cardElementMap = new Map<string, HTMLElement>();
const frameElementMap = new Map<string, HTMLElement>();
const elementToCardId = new WeakMap<Element, string>();
const cardSizeCache = new Map<string, CachedSize>();

let sharedResizeObserver: ResizeObserver | null = null;

function ensureResizeObserver(): ResizeObserver | null {
  if (typeof window === 'undefined' || typeof ResizeObserver === 'undefined') return null;
  if (!sharedResizeObserver) {
    sharedResizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const id = elementToCardId.get(entry.target);
        if (!id) continue;
        const borderBox = entry.borderBoxSize?.[0];
        const el = entry.target as HTMLElement;
        const w = borderBox ? borderBox.inlineSize : el.offsetWidth;
        const h = borderBox ? borderBox.blockSize : el.offsetHeight;
        if (w > 0 && h > 0) {
          cardSizeCache.set(id, { w, h });
        }
      }
    });
  }
  return sharedResizeObserver;
}

export function registerCardElement(id: string, el: HTMLElement | null): void {
  const prev = cardElementMap.get(id);
  const ro = ensureResizeObserver();
  if (prev && prev !== el) {
    ro?.unobserve(prev);
    cardElementMap.delete(id);
  }
  if (el) {
    cardElementMap.set(id, el);
    elementToCardId.set(el, id);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0) {
      cardSizeCache.set(id, { w, h });
    }
    ro?.observe(el);
  }
}

export function unregisterCardElement(id: string, el?: HTMLElement | null): void {
  const current = cardElementMap.get(id);
  if (current && (!el || current === el)) {
    sharedResizeObserver?.unobserve(current);
    cardElementMap.delete(id);
  }
}

export function registerFrameElement(id: string, el: HTMLElement | null): void {
  if (el) {
    frameElementMap.set(id, el);
  } else {
    frameElementMap.delete(id);
  }
}

export function unregisterFrameElement(id: string, el?: HTMLElement | null): void {
  const current = frameElementMap.get(id);
  if (current && (!el || current === el)) {
    frameElementMap.delete(id);
  }
}

export function getCachedCardSize(id: string): CachedSize | undefined {
  return cardSizeCache.get(id);
}

// ─── 框选拖拽中的零重渲染高亮（直接写 DOM data 属性，松手后一次性提交 React state）───
let boxSelectedCardIds = new Set<string>();
let boxSelectedFrameIds = new Set<string>();

export function setBoxSelectedCardIds(nextIds: Set<string>): void {
  boxSelectedCardIds.forEach((id) => {
    if (!nextIds.has(id)) {
      cardElementMap.get(id)?.removeAttribute('data-box-selected');
    }
  });
  nextIds.forEach((id) => {
    if (!boxSelectedCardIds.has(id)) {
      cardElementMap.get(id)?.setAttribute('data-box-selected', 'true');
    }
  });
  boxSelectedCardIds = new Set(nextIds);
}

export function clearBoxSelectedCardIds(): void {
  if (boxSelectedCardIds.size === 0) return;
  boxSelectedCardIds.forEach((id) => {
    cardElementMap.get(id)?.removeAttribute('data-box-selected');
  });
  boxSelectedCardIds = new Set();
}

export function setBoxSelectedFrameIds(nextIds: Set<string>): void {
  boxSelectedFrameIds.forEach((id) => {
    if (!nextIds.has(id)) {
      frameElementMap.get(id)?.removeAttribute('data-box-selected');
    }
  });
  nextIds.forEach((id) => {
    if (!boxSelectedFrameIds.has(id)) {
      frameElementMap.get(id)?.setAttribute('data-box-selected', 'true');
    }
  });
  boxSelectedFrameIds = new Set(nextIds);
}

export function clearBoxSelectedFrameIds(): void {
  if (boxSelectedFrameIds.size === 0) return;
  boxSelectedFrameIds.forEach((id) => {
    frameElementMap.get(id)?.removeAttribute('data-box-selected');
  });
  boxSelectedFrameIds = new Set();
}

// ─── 按需多卡跟随拖拽订阅池 ───
const dragSubscribers = new Map<string, GroupDragSubscriber>();
const frameDragSubscribers = new Map<string, GroupDragSubscriber>();
const dragBatchSubscribers = new Set<(trackedIds: Iterable<string>, dx: number, dy: number) => void>();
const dragToolbarSubscribers = new Set<(dx: number, dy: number) => void>();
const shapePreviewSubscribers = new Set<(preview: ShapeInteractionPreview | null) => void>();
const spacePanningSubscribers = new Set<(active: boolean) => void>();
let spacePanningActive = false;

export function isSpacePanningActive(): boolean {
  return spacePanningActive;
}

export function setSpacePanningActive(active: boolean): void {
  if (typeof document !== 'undefined') {
    if (active) document.body.dataset.spacePanning = 'true';
    else delete document.body.dataset.spacePanning;
  }
  if (spacePanningActive === active) return;
  spacePanningActive = active;
  spacePanningSubscribers.forEach(cb => cb(active));
}

export function subscribeSpacePanning(cb: (active: boolean) => void): () => void {
  spacePanningSubscribers.add(cb);
  return () => {
    spacePanningSubscribers.delete(cb);
  };
}

export function subscribeCardDragFollower(id: string, cb: GroupDragSubscriber): () => void {
  dragSubscribers.set(id, cb);
  return () => {
    if (dragSubscribers.get(id) === cb) {
      dragSubscribers.delete(id);
    }
  };
}

export function subscribeFrameDragFollower(id: string, cb: GroupDragSubscriber): () => void {
  frameDragSubscribers.set(id, cb);
  return () => {
    if (frameDragSubscribers.get(id) === cb) {
      frameDragSubscribers.delete(id);
    }
  };
}

export function subscribeSelectionToolbarDrag(cb: (dx: number, dy: number) => void): () => void {
  dragToolbarSubscribers.add(cb);
  return () => {
    dragToolbarSubscribers.delete(cb);
  };
}

export function subscribeGroupDragBatch(
  cb: (trackedIds: Iterable<string>, dx: number, dy: number) => void
): () => void {
  dragBatchSubscribers.add(cb);
  return () => {
    dragBatchSubscribers.delete(cb);
  };
}

export function subscribeShapeInteractionPreview(
  cb: (preview: ShapeInteractionPreview | null) => void
): () => void {
  shapePreviewSubscribers.add(cb);
  return () => {
    shapePreviewSubscribers.delete(cb);
  };
}

export function publishShapeInteractionPreview(preview: ShapeInteractionPreview | null): void {
  shapePreviewSubscribers.forEach(cb => cb(preview));
}

export function publishGroupDragDelta(
  sourceId: string,
  trackedIds: Iterable<string>,
  dx: number,
  dy: number,
  trackedFrameIds?: Iterable<string>
): void {
  for (const id of trackedIds) {
    if (id === sourceId) continue;
    dragSubscribers.get(id)?.(dx, dy);
  }
  if (trackedFrameIds) {
    for (const id of trackedFrameIds) {
      if (id === sourceId) continue;
      frameDragSubscribers.get(id)?.(dx, dy);
    }
  }
  dragBatchSubscribers.forEach(cb => cb(trackedIds, dx, dy));
  dragToolbarSubscribers.forEach(cb => cb(dx, dy));
}

// ─── Milanote 文件夹拖放高亮与浮动指示器（纯 DOM 驱动，零 React 重渲染）───
export interface CachedHitRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function isPointInAnyRect(x: number, y: number, rects: readonly CachedHitRect[]): boolean {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}

let activeDropGroupId: string | null = null;
let floatingIndicatorEl: HTMLDivElement | null = null;
let folderDropRectsCache: CachedHitRect[] | null = null;
let mindmapDropRectsCache: CachedHitRect[] | null = null;
let dropScrollListenerAttached = false;

function handleDropTargetScrollInvalidation(): void {
  folderDropRectsCache = null;
  mindmapDropRectsCache = null;
}

function ensureDropScrollListener(): void {
  if (dropScrollListenerAttached || typeof window === 'undefined') return;
  dropScrollListenerAttached = true;
  window.addEventListener('scroll', handleDropTargetScrollInvalidation, { capture: true, passive: true });
}

export function invalidateDropTargetHitCache(): void {
  folderDropRectsCache = null;
  mindmapDropRectsCache = null;
}

export function clearDropTargetHitCache(): void {
  folderDropRectsCache = null;
  mindmapDropRectsCache = null;
  if (dropScrollListenerAttached && typeof window !== 'undefined') {
    dropScrollListenerAttached = false;
    window.removeEventListener('scroll', handleDropTargetScrollInvalidation, { capture: true });
  }
}

function collectHitRects(
  selector: string,
  attrName: string,
  isAllowed: (id: string) => boolean
): CachedHitRect[] {
  const rects: CachedHitRect[] = [];
  document.querySelectorAll(selector).forEach((node) => {
    const id = node.getAttribute(attrName);
    if (!id || !isAllowed(id)) return;
    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    rects.push({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });
  });
  return rects;
}

function ensureFloatingIndicator(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  if (!floatingIndicatorEl) {
    const el = document.createElement('div');
    el.id = 'supercanvas-folder-drop-pill';
    el.style.cssText = [
      'position: fixed',
      'left: 0',
      'top: 0',
      'z-index: 10050',
      'pointer-events: none',
      'display: none',
      'padding: 6px 12px',
      'border-radius: 9999px',
      'font-size: 12px',
      'font-weight: 600',
      'background: #4F46E5',
      'color: #FFFFFF',
      'box-shadow: 0 8px 24px -4px rgba(79, 70, 229, 0.45)',
      'white-space: nowrap',
      'transform: translate(14px, 14px)',
    ].join(';');
    document.body.appendChild(el);
    floatingIndicatorEl = el;
  }
  return floatingIndicatorEl;
}

export function getActiveDropTargetGroupId(): string | null {
  return activeDropGroupId;
}

export function updateFolderDropHover(
  clientX: number,
  clientY: number,
  currentGroupId: string | null | undefined,
  forbiddenGroupIds: Set<string>,
  cardCount: number
): string | null {
  if (typeof document === 'undefined') return null;
  if (!folderDropRectsCache) {
    ensureDropScrollListener();
    folderDropRectsCache = collectHitRects(
      '[data-board-drop-target]',
      'data-board-drop-target',
      (id) => id !== currentGroupId && !forbiddenGroupIds.has(id)
    );
  }

  let targetEl: HTMLElement | null = null;
  if (isPointInAnyRect(clientX, clientY, folderDropRectsCache)) {
    const hit = document.elementFromPoint(clientX, clientY);
    targetEl = hit?.closest?.('[data-board-drop-target]') as HTMLElement | null;
  }
  const candidateId = targetEl?.getAttribute('data-board-drop-target') || null;
  const candidateName = targetEl?.getAttribute('data-board-drop-name') || '此文件夹';

  const validId =
    candidateId &&
    candidateId !== currentGroupId &&
    !forbiddenGroupIds.has(candidateId)
      ? candidateId
      : null;

  if (validId !== activeDropGroupId) {
    document.querySelectorAll('[data-board-drop-active="true"]').forEach((node) => {
      node.removeAttribute('data-board-drop-active');
    });
    activeDropGroupId = validId;
    window.dispatchEvent(new CustomEvent('sidebar-drop-hover', { detail: targetEl?.closest('.task-sidebar') ? validId : null }));
    if (validId) {
      const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(validId) : validId;
      document.querySelectorAll(`[data-board-drop-target="${escaped}"]`).forEach((node) => {
        node.setAttribute('data-board-drop-active', 'true');
      });
    }
  }

  const pill = ensureFloatingIndicator();
  if (pill) {
    if (validId) {
      pill.textContent = `松手移入「${candidateName}」${cardCount > 1 ? ` (${cardCount} 项)` : ''}`;
      if (pill.style.display !== 'block') pill.style.display = 'block';
      pill.style.left = `${clientX}px`;
      pill.style.top = `${clientY}px`;
    } else if (pill.style.display !== 'none') {
      pill.style.display = 'none';
    }
  }

  return validId;
}

export function clearFolderDropHover(): void {
  clearDropTargetHitCache();
  if (typeof document !== 'undefined') {
    if (activeDropGroupId) window.dispatchEvent(new CustomEvent('sidebar-drop-hover', { detail: null }));
    document.querySelectorAll('[data-board-drop-active="true"]').forEach((node) => {
      node.removeAttribute('data-board-drop-active');
    });
  }
  activeDropGroupId = null;
  if (floatingIndicatorEl && floatingIndicatorEl.style.display !== 'none') {
    floatingIndicatorEl.style.display = 'none';
  }
}

// ─── 思维导图拖拽换父节点（Reparent）悬停探测（纯 DOM 驱动，零 React 重渲染）───
let activeMindmapDropId: string | null = null;

export function getActiveMindmapDropTargetId(): string | null {
  return activeMindmapDropId;
}

export function updateMindmapReparentHover(
  clientX: number,
  clientY: number,
  forbiddenNodeIds: ReadonlySet<string>
): string | null {
  if (typeof document === 'undefined') return null;
  if (!mindmapDropRectsCache) {
    ensureDropScrollListener();
    mindmapDropRectsCache = collectHitRects(
      '[data-mindmap-drop-target]',
      'data-mindmap-drop-target',
      (id) => !forbiddenNodeIds.has(id)
    );
  }

  let validId: string | null = null;
  let validName = '导图节点';
  if (isPointInAnyRect(clientX, clientY, mindmapDropRectsCache)) {
    const elements = document.elementsFromPoint
      ? document.elementsFromPoint(clientX, clientY)
      : (() => {
          const hit = document.elementFromPoint(clientX, clientY);
          return hit ? [hit] : [];
        })();

    for (const el of elements) {
      const targetEl = el.closest?.('[data-mindmap-drop-target]') as HTMLElement | null;
      if (!targetEl) continue;
      const candidateId = targetEl.getAttribute('data-mindmap-drop-target');
      if (candidateId && !forbiddenNodeIds.has(candidateId)) {
        validId = candidateId;
        validName = (targetEl.getAttribute('data-mindmap-drop-name') || '导图节点').slice(0, 18);
        break;
      }
    }
  }

  if (validId !== activeMindmapDropId) {
    document.querySelectorAll('[data-mindmap-drop-active="true"]').forEach((node) => {
      node.removeAttribute('data-mindmap-drop-active');
    });
    activeMindmapDropId = validId;
    if (validId) {
      const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(validId) : validId;
      document.querySelectorAll(`[data-mindmap-drop-target="${escaped}"]`).forEach((node) => {
        node.setAttribute('data-mindmap-drop-active', 'true');
      });
    }
  }

  const pill = ensureFloatingIndicator();
  if (pill && !activeDropGroupId) {
    if (validId) {
      pill.textContent = `松手挂靠为「${validName}」的子节点`;
      if (pill.style.display !== 'block') pill.style.display = 'block';
      pill.style.left = `${clientX}px`;
      pill.style.top = `${clientY}px`;
    } else if (pill.style.display !== 'none') {
      pill.style.display = 'none';
    }
  }

  return validId;
}

export function clearMindmapReparentHover(): void {
  mindmapDropRectsCache = null;
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-mindmap-drop-active="true"]').forEach((node) => {
      node.removeAttribute('data-mindmap-drop-active');
    });
  }
  activeMindmapDropId = null;
  if (floatingIndicatorEl && !activeDropGroupId && floatingIndicatorEl.style.display !== 'none') {
    floatingIndicatorEl.style.display = 'none';
  }
}
