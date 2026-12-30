/**
 * ConnectionLines.tsx
 * 思维导图连线 SVG 组件
 *
 * 优化特性：
 * 1. 使用 1×1 + overflow: visible 轻量化 SVG（消除 15000×15000 全图合成层与 drop-shadow 开销）
 * 2. 支持向右、向左及垂直三向平滑三次贝塞尔连线（绝不产生穿模折返尖角）
 * 3. 同时监听 node-moved 与 group-drag-batch，即使视口外节点被裁剪卸载也能实时同步连线
 * 4. 优先读取 ResizeObserver 缓存的真实卡片高度，折叠分支自动隐藏连线
 */
import React, { useEffect, useRef, useMemo } from 'react';
import type { SecretItem as Card } from '../../types';
import { getDefaultCardSize, getMindmapNodeSize } from '../../boardLayout';
import { getCachedCardSize, subscribeGroupDragBatch } from './canvasPerfStore';
import {
  buildMindmapConnectionPath,
  buildMindmapVisualMetaMap,
  getCollapsedMindmapDescendantIds,
} from './mindmapEngine';

function getNodeRect(item: Card, pos: { x: number; y: number }): { x: number; y: number; w: number; h: number } {
  const cached = getCachedCardSize(item.id);
  if (item.type === 'mindmap') {
    const fallback = getMindmapNodeSize(item);
    return {
      x: pos.x,
      y: pos.y,
      w: cached && cached.w > 0 ? Math.max(fallback.w, Math.round(cached.w)) : fallback.w,
      h: cached && cached.h > 0 ? Math.max(fallback.h, Math.round(cached.h)) : fallback.h,
    };
  }
  const dim = getDefaultCardSize(item.type);
  return {
    x: pos.x,
    y: pos.y,
    w: item.width || dim.w,
    h: item.height || dim.h,
  };
}

export const ConnectionLines: React.FC<{ items: Card[] }> = React.memo(({ items }) => {
  const pathsRef = useRef<Record<string, SVGPathElement | null>>({});
  const posRef = useRef<Record<string, { x: number; y: number }>>({});

  const hiddenByCollapse = useMemo(() => getCollapsedMindmapDescendantIds(items), [items]);
  const visualMetaMap = useMemo(() => buildMindmapVisualMetaMap(items), [items]);

  // O(1) 查找缓存
  const itemMap = useMemo(() => {
    const map = new Map<string, Card>();
    items.forEach(i => map.set(i.id, i));
    return map;
  }, [items]);

  // 父节点 → 可见子节点索引
  const childrenOfMap = useMemo(() => {
    const map = new Map<string, string[]>();
    items.forEach(i => {
      if (i.parentId && i.type === 'mindmap' && !hiddenByCollapse.has(i.id)) {
        const arr = map.get(i.parentId) || [];
        arr.push(i.id);
        map.set(i.parentId, arr);
      }
    });
    return map;
  }, [items, hiddenByCollapse]);

  useEffect(() => {
    const nextPos: Record<string, { x: number; y: number }> = {};
    items.forEach(i => {
      nextPos[i.id] = { x: i.x || 0, y: i.y || 0 };
    });
    posRef.current = nextPos;
  }, [items]);

  useEffect(() => {
    const updateLine = (childId: string, parentId: string) => {
      const childNode = itemMap.get(childId);
      const parentNode = itemMap.get(parentId);
      if (!childNode || !parentNode) return;

      const pPos = posRef.current[parentId] ?? { x: parentNode.x || 0, y: parentNode.y || 0 };
      const cPos = posRef.current[childId] ?? { x: childNode.x || 0, y: childNode.y || 0 };
      const geom = buildMindmapConnectionPath(getNodeRect(parentNode, pPos), getNodeRect(childNode, cPos));

      const pathEl = pathsRef.current[`${parentId}-${childId}`];
      if (pathEl) {
        pathEl.setAttribute('d', geom.d);
      }
    };

    const refreshNodeEdges = (id: string) => {
      const children = childrenOfMap.get(id);
      if (children) children.forEach(cid => updateLine(cid, id));
      const node = itemMap.get(id);
      if (node?.parentId && !hiddenByCollapse.has(id)) {
        updateLine(id, node.parentId);
      }
    };

    const handleNodeMoved = (e: Event) => {
      const { id, x, y } = (e as CustomEvent).detail;
      posRef.current[id] = { x, y };
      refreshNodeEdges(id);
    };

    // 同步整组拖拽（覆盖被 useViewportCulling 裁剪掉的视口外子节点）
    const unsubGroupBatch = subscribeGroupDragBatch((trackedIds, dx, dy) => {
      const updatedIds: string[] = [];
      for (const id of trackedIds) {
        const node = itemMap.get(id);
        if (!node) continue;
        posRef.current[id] = { x: (node.x || 0) + dx, y: (node.y || 0) + dy };
        updatedIds.push(id);
      }
      for (const id of updatedIds) {
        refreshNodeEdges(id);
      }
    });

    window.addEventListener('node-moved', handleNodeMoved);
    return () => {
      window.removeEventListener('node-moved', handleNodeMoved);
      unsubGroupBatch();
    };
  }, [itemMap, childrenOfMap, hiddenByCollapse]);

  const visibleMindmapChildren = useMemo(
    () => items.filter(i => i.parentId && i.type === 'mindmap' && !hiddenByCollapse.has(i.id)),
    [items, hiddenByCollapse]
  );

  if (visibleMindmapChildren.length === 0) return null;

  return (
    <svg
      className="absolute left-0 top-0 pointer-events-none"
      style={{ width: 1, height: 1, overflow: 'visible', zIndex: 0 }}
    >
      <defs>
        <marker id="mindmap-joint" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3.5" fill="var(--folder)" />
        </marker>
      </defs>
      {visibleMindmapChildren.map(child => {
        const parent = itemMap.get(child.parentId!);
        if (!parent) return null;

        const pPos = { x: parent.x || 0, y: parent.y || 0 };
        const cPos = { x: child.x || 0, y: child.y || 0 };
        const geom = buildMindmapConnectionPath(getNodeRect(parent, pPos), getNodeRect(child, cPos));

        return (
          <path
            key={`link-${parent.id}-${child.id}`}
            data-canvas-link="true"
            ref={el => { pathsRef.current[`${parent.id}-${child.id}`] = el; }}
            d={geom.d}
            fill="none"
            stroke="color-mix(in srgb, var(--folder) 72%, var(--background))"
            strokeWidth="2"
            markerStart="url(#mindmap-joint)"
            markerEnd="url(#mindmap-joint)"
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
});
