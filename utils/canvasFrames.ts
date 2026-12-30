import { CANVAS_SIZE, getCanvasItemRect, type Rect } from '../boardLayout.ts';
import type { CanvasFrame, ProjectGroup, SecretItem } from '../types.ts';

export const FRAME_HEADER_HEIGHT = 36;

export interface FrameRectEntry {
  frame: CanvasFrame;
  bounds: Rect;
}

export interface FrameBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function getCanvasFrameBounds(items: Rect[]): Rect | undefined {
  if (!items.length) return;
  const minX = Math.min(...items.map(item => item.x));
  const minY = Math.min(...items.map(item => item.y));
  const maxX = Math.max(...items.map(item => item.x + item.w));
  const maxY = Math.max(...items.map(item => item.y + item.h));
  const x = Math.max(0, minX - 18);
  const y = Math.max(0, minY - 50);
  return { x, y, w: Math.max(176, maxX + 18 - x), h: Math.max(84, maxY + 18 - y) };
}

export function getDisplayedFrameBounds(bounds: Rect, collapsed?: boolean): Rect {
  return collapsed ? { ...bounds, w: Math.min(300, bounds.w), h: 38 } : bounds;
}

export function getFrameHitRect(frame: CanvasFrame, bounds: Rect): Rect {
  if (frame.collapsed) return getDisplayedFrameBounds(bounds, true);
  return { x: bounds.x, y: bounds.y, w: bounds.w, h: FRAME_HEADER_HEIGHT };
}

function rectsIntersectBox(rect: Rect, box: FrameBox): boolean {
  return rect.x < box.maxX && rect.x + rect.w > box.minX && rect.y < box.maxY && rect.y + rect.h > box.minY;
}

export function getBoxSelectedFramesAndCards(
  frameRects: readonly FrameRectEntry[],
  box: FrameBox,
  hitCardIds: ReadonlySet<string>,
  hiddenCardIds?: ReadonlySet<string>
): { frameIds: Set<string>; cardIds: Set<string> } {
  const cardIds = new Set<string>(hitCardIds);
  const frameIds = new Set<string>();

  for (const { frame, bounds } of frameRects) {
    const hitsBar = rectsIntersectBox(getFrameHitRect(frame, bounds), box);
    if (frame.collapsed) {
      if (hitsBar) frameIds.add(frame.id);
      continue;
    }

    const visibleMembers = frame.cardIds.filter(id => !hiddenCardIds?.has(id));
    const allVisibleSelected = visibleMembers.length > 0 && visibleMembers.every(id => cardIds.has(id));
    if (hitsBar || allVisibleSelected) {
      frameIds.add(frame.id);
      for (const id of visibleMembers) cardIds.add(id);
    }
  }

  return { frameIds, cardIds };
}

export function collectMovedCardIds(
  items: readonly SecretItem[],
  seedCardIds: Iterable<string>,
  frames: readonly CanvasFrame[] = [],
  selectedFrameIds?: ReadonlySet<string>
): Set<string> {
  const itemIds = new Set(items.map(item => item.id));
  const childrenMap = new Map<string, string[]>();
  for (const item of items) {
    if (!item.parentId) continue;
    const list = childrenMap.get(item.parentId);
    if (list) list.push(item.id);
    else childrenMap.set(item.parentId, [item.id]);
  }

  const result = new Set<string>();
  const queue: string[] = [];
  const enqueue = (id: string) => {
    if (!itemIds.has(id) || result.has(id)) return;
    result.add(id);
    queue.push(id);
  };

  for (const id of seedCardIds) enqueue(id);
  if (selectedFrameIds && selectedFrameIds.size > 0) {
    for (const frame of frames) {
      if (!selectedFrameIds.has(frame.id)) continue;
      for (const id of frame.cardIds) enqueue(id);
    }
  }

  while (queue.length > 0) {
    const parentId = queue.shift()!;
    const children = childrenMap.get(parentId);
    if (!children) continue;
    for (const childId of children) enqueue(childId);
  }

  return result;
}

export function collectFullyMovedFrameIds(
  frames: readonly CanvasFrame[],
  movedCardIds: ReadonlySet<string>,
  selectedFrameIds?: ReadonlySet<string>,
  hiddenCardIds?: ReadonlySet<string>
): Set<string> {
  const result = new Set<string>();
  for (const frame of frames) {
    if (selectedFrameIds?.has(frame.id)) {
      result.add(frame.id);
      continue;
    }
    if (frame.collapsed) continue;
    const visibleMembers = frame.cardIds.filter(id => !hiddenCardIds?.has(id));
    if (visibleMembers.length > 0 && visibleMembers.every(id => movedCardIds.has(id))) {
      result.add(frame.id);
    }
  }
  return result;
}

export function syncCanvasFramesAfterItemMove(
  frames: CanvasFrame[] | undefined,
  items: readonly SecretItem[],
  movedIds: ReadonlySet<string>
): CanvasFrame[] | undefined {
  if (!frames?.length || movedIds.size === 0) return frames;
  const byId = new Map(items.map(item => [item.id, item]));
  let changed = false;
  const next = frames.map(frame => {
    if (!frame.cardIds.some(id => movedIds.has(id))) return frame;
    const bounds = getCanvasFrameBounds(frame.cardIds.flatMap(id => {
      const item = byId.get(id);
      return item ? [getCanvasItemRect(item)] : [];
    }));
    if (!bounds) return frame;
    if (frame.x === bounds.x && frame.y === bounds.y && frame.width === bounds.w && frame.height === bounds.h) {
      return frame;
    }
    changed = true;
    return { ...frame, x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h };
  });
  return changed ? next : frames;
}

export function groupCanvasCards(frames: CanvasFrame[], frame: CanvasFrame): CanvasFrame[] {
  const assigned = new Set(frame.cardIds);
  return [...frames.map(previous => ({ ...previous, cardIds: previous.cardIds.filter(id => !assigned.has(id)) }))
    .filter(previous => previous.cardIds.length > 0), frame];
}

export function moveCanvasFrame(group: ProjectGroup, frameId: string, dx: number, dy: number): ProjectGroup {
  const frame = group.canvasFrames?.find(entry => entry.id === frameId);
  if (!frame || !Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return group;
  const cardIds = collectMovedCardIds(group.items, frame.cardIds);
  const bounds = getCanvasFrameBounds(group.items.filter(item => cardIds.has(item.id)).map(getCanvasItemRect));
  if (!bounds) return group;
  const x = Math.max(-bounds.x, Math.min(dx, Math.max(0, CANVAS_SIZE - bounds.x - bounds.w)));
  const y = Math.max(-bounds.y, Math.min(dy, Math.max(0, CANVAS_SIZE - bounds.y - bounds.h)));
  return {
    ...group,
    canvasFrames: group.canvasFrames?.map(entry => entry.id === frameId ? { ...entry, x: bounds.x + x, y: bounds.y + y } : entry),
    items: group.items.map(item => cardIds.has(item.id) ? {
      ...item, x: getCanvasItemRect(item).x + x, y: getCanvasItemRect(item).y + y,
    } : item),
  };
}
