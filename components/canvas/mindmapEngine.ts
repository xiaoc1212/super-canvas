/**
 * mindmapEngine.ts
 * 思维导图自动布局与树形结构纯函数引擎（无 React 依赖）
 *
 * 算法特性：
 * 1. 读取每个节点的真实自适应宽高（避免宽/高多行节点互相重叠）
 * 2. O(N) 两遍子树高度包裹排版，根节点锚定不跳动，兄弟与跨层节点零重叠
 * 3. 支持左右双向分支展开（默认向右；一级分支可显式或拖至根节点左侧形成左分支）
 * 4. 始终由父节点边缘 + 间距重算 X 坐标，彻底消除拖拽残留造成的错层/倒挂
 * 5. 支持折叠子树跳过排版，不使用旧 20px 硬格量化
 */
import {
  MINDMAP_GAP_X,
  MINDMAP_NODE_GAP_Y,
  getMindmapNodeSize,
} from '../../boardLayout.ts';
import type { SecretItem as Card } from '../../types.ts';

export type MindmapSide = 'left' | 'right';

export interface MindmapLayoutOptions {
  getNodeSize?: (item: Card) => { w: number; h: number };
  gapX?: number;
  gapY?: number;
}

export interface MindmapLayoutResult {
  updates: { id: string; updates: Partial<Card> }[];
  newNode?: Card; // mutated in-place with final x/y
}

/**
 * 沿 parentId 链向上找到思维导图树的根节点 ID（内置循环引用保护）。
 */
export function findMindmapRootId(startId: string, allItems: readonly Card[]): string {
  const byId = new Map(allItems.map(i => [i.id, i]));
  let currentId = startId;
  const visited = new Set<string>();
  while (true) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const current = byId.get(currentId);
    if (!current || !current.parentId || !byId.has(current.parentId)) break;
    currentId = current.parentId;
  }
  return currentId;
}

/**
 * 获取节点在导图中的层级深度（根节点为 0，一级主题为 1，以此类推）。
 */
export function getMindmapDepth(nodeId: string, allItems: readonly Card[]): number {
  const byId = new Map(allItems.map(i => [i.id, i]));
  let depth = 0;
  let currentId: string | undefined = nodeId;
  const visited = new Set<string>();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = byId.get(currentId);
    if (!node || !node.parentId || !byId.has(node.parentId)) break;
    depth++;
    currentId = node.parentId;
  }
  return depth;
}

/**
 * 获取某节点所属一级分支的展开方向（'left' | 'right'）。
 */
export function resolveMindmapBranchSide(
  nodeId: string,
  byId: ReadonlyMap<string, Card>,
  rootNode: Card,
  getSize: (item: Card) => { w: number; h: number },
  newNodeId?: string
): MindmapSide {
  // 向上溯源到根节点的直接子节点
  let curr = byId.get(nodeId);
  const visited = new Set<string>();
  while (curr && curr.parentId && curr.parentId !== rootNode.id && !visited.has(curr.id)) {
    visited.add(curr.id);
    curr = byId.get(curr.parentId);
  }
  if (!curr || curr.id === rootNode.id) return 'right';
  if (curr.mindmapSide === 'left' || curr.mindmapSide === 'right') {
    return curr.mindmapSide;
  }
  // 兼容旧数据：若一级分支已被手动拖到根节点左侧，自动识别为左侧分支
  if (curr.id !== newNodeId && typeof curr.x === 'number') {
    const rootCenterX = (rootNode.x ?? 0) + getSize(rootNode).w / 2;
    const nodeCenterX = curr.x + getSize(curr).w / 2;
    if (nodeCenterX < rootCenterX - 20) {
      return 'left';
    }
  }
  return 'right';
}

/**
 * 收集因祖先节点折叠（mindmapCollapsed）而应隐藏的所有后代节点 ID。
 */
export function getCollapsedMindmapDescendantIds(items: readonly Card[]): Set<string> {
  const childrenMap = new Map<string, Card[]>();
  for (const item of items) {
    if (item.type === 'mindmap' && item.parentId) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    }
  }

  const hidden = new Set<string>();
  const hideSubtree = (parentId: string) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const child of children) {
      if (hidden.has(child.id)) continue;
      hidden.add(child.id);
      hideSubtree(child.id);
    }
  };

  for (const item of items) {
    if (item.type === 'mindmap' && item.mindmapCollapsed) {
      hideSubtree(item.id);
    }
  }
  return hidden;
}

/**
 * 统计每个导图节点下属的后代节点总数（用于折叠徽标显示）。
 */
export function getMindmapDescendantCounts(items: readonly Card[]): Map<string, number> {
  const childrenMap = new Map<string, string[]>();
  for (const item of items) {
    if (item.type === 'mindmap' && item.parentId) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item.id);
      childrenMap.set(item.parentId, list);
    }
  }

  const counts = new Map<string, number>();
  const visiting = new Set<string>();
  const countOf = (id: string): number => {
    const cached = counts.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const children = childrenMap.get(id) ?? [];
    let total = 0;
    for (const cid of children) {
      total += 1 + countOf(cid);
    }
    visiting.delete(id);
    counts.set(id, total);
    return total;
  };

  for (const item of items) {
    if (item.type === 'mindmap') {
      countOf(item.id);
    }
  }
  return counts;
}

/**
 * 计算以 rootId 为根的思维导图整棵树的布局。
 * @param rootId    根节点 ID
 * @param allItems  所有卡片（不含新节点）
 * @param _snapMode 保留参数签名兼容旧调用（新版不再做 20px 硬格量化）
 * @param newNode   可选：正在新增的节点（会被写入最终 x/y）
 * @param options   可选：真实尺寸查询器与间距配置
 */
export function computeMindmapLayout(
  rootId: string,
  allItems: readonly Card[],
  _snapMode: boolean = false,
  newNode?: Card,
  options?: MindmapLayoutOptions
): MindmapLayoutResult {
  const nodes: Card[] = [...allItems];
  if (newNode) nodes.push(newNode);

  const byId = new Map<string, Card>();
  for (const n of nodes) byId.set(n.id, n);

  const rootNode = byId.get(rootId);
  if (!rootNode) return { updates: [], newNode };

  const getSize = options?.getNodeSize ?? getMindmapNodeSize;
  const gapX = options?.gapX ?? MINDMAP_GAP_X;
  const gapY = options?.gapY ?? MINDMAP_NODE_GAP_Y;

  const sizeMap = new Map<string, { w: number; h: number }>();
  const sizeOf = (node: Card) => {
    let s = sizeMap.get(node.id);
    if (!s) {
      s = getSize(node);
      sizeMap.set(node.id, s);
    }
    return s;
  };

  const childrenMap = new Map<string, Card[]>();
  for (const n of nodes) {
    if (n.parentId && byId.has(n.parentId)) {
      const list = childrenMap.get(n.parentId) ?? [];
      list.push(n);
      childrenMap.set(n.parentId, list);
    }
  }

  // 按 y 坐标稳定排序兄弟节点，支持插入顺序与拖拽调序
  childrenMap.forEach(list => {
    list.sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
  });

  // 1. 递归计算每棵可见子树的纵向包围高度（O(N)）
  const spanMap = new Map<string, number>();
  const visitingSpan = new Set<string>();
  const computeSpan = (nodeId: string): number => {
    const cached = spanMap.get(nodeId);
    if (cached !== undefined) return cached;
    if (visitingSpan.has(nodeId)) return 0;
    visitingSpan.add(nodeId);

    const node = byId.get(nodeId)!;
    const nodeH = sizeOf(node).h;
    const children = node.mindmapCollapsed ? [] : (childrenMap.get(nodeId) ?? []);

    if (children.length === 0) {
      spanMap.set(nodeId, nodeH);
      visitingSpan.delete(nodeId);
      return nodeH;
    }

    let childrenSpan = 0;
    for (let i = 0; i < children.length; i++) {
      if (i > 0) childrenSpan += gapY;
      childrenSpan += computeSpan(children[i].id);
    }
    const span = Math.max(nodeH, childrenSpan);
    spanMap.set(nodeId, span);
    visitingSpan.delete(nodeId);
    return span;
  };

  const positioned = new Map<string, { x: number; y: number }>();
  const rootX = Math.round(rootNode.x ?? 0);
  const rootY = Math.round(rootNode.y ?? 0);
  const rootSize = sizeOf(rootNode);
  const rootCenterY = rootY + rootSize.h / 2;
  positioned.set(rootId, { x: rootX, y: rootY });

  const layoutSubtree = (
    node: Card,
    x: number,
    centerY: number,
    side: MindmapSide,
    visited: Set<string>
  ) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);

    const nodeSize = sizeOf(node);
    const nodeX = Math.round(x);
    const nodeY = Math.round(centerY - nodeSize.h / 2);
    positioned.set(node.id, { x: nodeX, y: nodeY });

    if (node.mindmapCollapsed) return;
    const children = childrenMap.get(node.id) ?? [];
    if (children.length === 0) return;

    let totalChildrenSpan = 0;
    for (let i = 0; i < children.length; i++) {
      if (i > 0) totalChildrenSpan += gapY;
      totalChildrenSpan += computeSpan(children[i].id);
    }

    let cursorY = centerY - totalChildrenSpan / 2;
    for (const child of children) {
      const childSpan = computeSpan(child.id);
      const childSize = sizeOf(child);
      const childCenterY = cursorY + childSpan / 2;
      const childX = side === 'right' ? nodeX + nodeSize.w + gapX : nodeX - gapX - childSize.w;
      layoutSubtree(child, childX, childCenterY, side, visited);
      cursorY += childSpan + gapY;
    }
  };

  if (!rootNode.mindmapCollapsed) {
    const level1 = childrenMap.get(rootId) ?? [];
    const rightBranches: Card[] = [];
    const leftBranches: Card[] = [];

    for (const child of level1) {
      const side = resolveMindmapBranchSide(child.id, byId, rootNode, sizeOf, newNode?.id);
      if (side === 'left') leftBranches.push(child);
      else rightBranches.push(child);
    }

    const placeRootSide = (branches: Card[], side: MindmapSide) => {
      if (branches.length === 0) return;
      let totalSpan = 0;
      for (let i = 0; i < branches.length; i++) {
        if (i > 0) totalSpan += gapY;
        totalSpan += computeSpan(branches[i].id);
      }
      let cursorY = rootCenterY - totalSpan / 2;
      const visited = new Set<string>([rootId]);
      for (const branch of branches) {
        const span = computeSpan(branch.id);
        const branchSize = sizeOf(branch);
        const branchCenterY = cursorY + span / 2;
        const branchX =
          side === 'right' ? rootX + rootSize.w + gapX : rootX - gapX - branchSize.w;
        layoutSubtree(branch, branchX, branchCenterY, side, visited);
        cursorY += span + gapY;
      }
    };

    placeRootSide(rightBranches, 'right');
    placeRootSide(leftBranches, 'left');
  }

  const updates: { id: string; updates: Partial<Card> }[] = [];
  positioned.forEach((pos, id) => {
    const node = byId.get(id);
    if (!node) return;
    if (newNode && id === newNode.id) {
      newNode.x = pos.x;
      newNode.y = pos.y;
      return;
    }
    if (Math.abs((node.x ?? 0) - pos.x) > 0.1 || Math.abs((node.y ?? 0) - pos.y) > 0.1) {
      updates.push({ id, updates: { x: pos.x, y: pos.y } });
    }
  });

  return { updates, newNode };
}

export interface ItemBatchMutation {
  add?: Card[];
  updates?: { id: string; updates: Partial<Card> }[];
  removeIds?: string[];
}

export function applyItemBatchMutation(
  items: readonly Card[],
  mutation: ItemBatchMutation
): Card[] {
  const removeSet = mutation.removeIds?.length ? new Set(mutation.removeIds) : null;
  const updateMap = mutation.updates?.length
    ? new Map(mutation.updates.map(u => [u.id, u.updates]))
    : null;

  const result: Card[] = [];
  for (const item of items) {
    if (removeSet?.has(item.id)) continue;
    const patch = updateMap?.get(item.id);
    result.push(patch ? { ...item, ...patch } : item);
  }

  if (mutation.add?.length) {
    for (const added of mutation.add) {
      result.push(added);
    }
  }
  return result;
}

export function collectMindmapSubtreeIds(
  items: readonly Card[],
  seedIds: readonly string[]
): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const item of items) {
    if (item.parentId) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item.id);
      childrenMap.set(item.parentId, list);
    }
  }
  const collected = new Set<string>();
  const stack = [...seedIds];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (collected.has(id)) continue;
    collected.add(id);
    const children = childrenMap.get(id);
    if (children) {
      for (const cid of children) {
        if (!collected.has(cid)) stack.push(cid);
      }
    }
  }
  return collected;
}

export function planAddMindmapNode(
  allItems: readonly Card[],
  anchorItem: Card,
  relation: 'child' | 'sibling',
  options: {
    newId: string;
    autoLayout: boolean;
    initialValue?: string;
    anchorValueUpdate?: string;
    getNodeSize?: (item: Card) => { w: number; h: number };
  }
): ItemBatchMutation & { newNode: Card } {
  const effectiveRelation: 'child' | 'sibling' =
    relation === 'sibling' && !anchorItem.parentId ? 'child' : relation;

  const preUpdates: { id: string; updates: Partial<Card> }[] = [];
  let workingItems: Card[] = [...allItems];
  let effectiveAnchor = anchorItem;
  if (
    options.anchorValueUpdate !== undefined &&
    options.anchorValueUpdate !== anchorItem.value
  ) {
    preUpdates.push({ id: anchorItem.id, updates: { value: options.anchorValueUpdate } });
    effectiveAnchor = { ...anchorItem, value: options.anchorValueUpdate };
    workingItems = workingItems.map(i => (i.id === anchorItem.id ? effectiveAnchor : i));
  }

  const byId = new Map(workingItems.map(i => [i.id, i]));
  const targetParentId =
    effectiveRelation === 'child' ? effectiveAnchor.id : effectiveAnchor.parentId!;
  const targetParent = byId.get(targetParentId) ?? effectiveAnchor;
  const rootId = findMindmapRootId(targetParentId, workingItems);
  const rootNode = byId.get(rootId) ?? targetParent;
  const getSize = options.getNodeSize ?? getMindmapNodeSize;

  // 若给左侧一级分支加同级节点，继承 mindmapSide: 'left'
  let inheritedSide: MindmapSide | undefined;
  if (effectiveRelation === 'sibling' && targetParentId === rootId) {
    const anchorSide = resolveMindmapBranchSide(effectiveAnchor.id, byId, rootNode, getSize);
    if (anchorSide === 'left') inheritedSide = 'left';
  }

  const parentSize = getSize(targetParent);
  const newNode: Card = {
    id: options.newId,
    label: '',
    value: options.initialValue ?? '新节点',
    type: effectiveAnchor.type === 'mindmap' ? 'mindmap' : 'todo',
    parentId: targetParentId,
    x: (targetParent.x ?? 0) + parentSize.w + MINDMAP_GAP_X,
    y: effectiveRelation === 'child' ? 999999 : (effectiveAnchor.y ?? 0) + 1,
    isNew: true,
    ...(inheritedSide ? { mindmapSide: inheritedSide } : {}),
  };

  if (targetParent.mindmapCollapsed) {
    preUpdates.push({ id: targetParent.id, updates: { mindmapCollapsed: false } });
    workingItems = workingItems.map(i =>
      i.id === targetParent.id ? { ...i, mindmapCollapsed: false } : i
    );
  }

  if (effectiveAnchor.type === 'mindmap' && options.autoLayout) {
    const layoutRes = computeMindmapLayout(rootId, workingItems, false, newNode, {
      getNodeSize: options.getNodeSize,
    });
    const mergedMap = new Map<string, Partial<Card>>();
    for (const u of preUpdates) {
      mergedMap.set(u.id, { ...(mergedMap.get(u.id) ?? {}), ...u.updates });
    }
    for (const u of layoutRes.updates) {
      mergedMap.set(u.id, { ...(mergedMap.get(u.id) ?? {}), ...u.updates });
    }
    const updates = Array.from(mergedMap.entries()).map(([id, patch]) => ({ id, updates: patch }));
    return {
      newNode,
      add: [newNode],
      updates,
    };
  }

  const existingSiblings = workingItems.filter(i => i.parentId === targetParentId);
  newNode.y = Math.round((effectiveAnchor.y ?? 0) + (effectiveRelation === 'child' ? existingSiblings.length * 64 : 64));
  const mergedMap = new Map<string, Partial<Card>>();
  for (const u of preUpdates) {
    mergedMap.set(u.id, { ...(mergedMap.get(u.id) ?? {}), ...u.updates });
  }
  return {
    newNode,
    add: [newNode],
    updates: Array.from(mergedMap.entries()).map(([id, patch]) => ({ id, updates: patch })),
  };
}

export function planDeleteMindmapNodes(
  allItems: readonly Card[],
  seedIds: readonly string[],
  options: {
    autoLayout: boolean;
    getNodeSize?: (item: Card) => { w: number; h: number };
  }
): ItemBatchMutation & { nextFocusId: string | null } {
  const validSeeds = seedIds.filter(id => allItems.some(i => i.id === id && !i.sidebarTodoList));
  if (validSeeds.length === 0) {
    return { removeIds: [], updates: [], nextFocusId: null };
  }

  const removeSet = collectMindmapSubtreeIds(allItems, validSeeds);
  const byId = new Map(allItems.map(i => [i.id, i]));

  // 单删导图子节点时，优先聚焦前一个兄弟，其次父节点
  let nextFocusId: string | null = null;
  if (validSeeds.length === 1) {
    const target = byId.get(validSeeds[0]);
    if (target?.type === 'mindmap' && target.parentId && !removeSet.has(target.parentId)) {
      const siblings = allItems
        .filter(i => i.parentId === target.parentId && i.type === 'mindmap')
        .sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
      const idx = siblings.findIndex(s => s.id === target.id);
      const fallbackSibling = siblings[idx - 1] ?? siblings[idx + 1];
      nextFocusId =
        fallbackSibling && !removeSet.has(fallbackSibling.id)
          ? fallbackSibling.id
          : target.parentId;
    }
  }

  const affectedRoots = new Set<string>();
  for (const id of validSeeds) {
    const item = byId.get(id);
    if (item?.type === 'mindmap') {
      const rootId = findMindmapRootId(id, allItems);
      if (!removeSet.has(rootId)) {
        affectedRoots.add(rootId);
      }
    }
  }

  const remaining = allItems.filter(i => !removeSet.has(i.id));
  const mergedUpdates = new Map<string, Partial<Card>>();

  if (options.autoLayout && affectedRoots.size > 0) {
    for (const rootId of affectedRoots) {
      const res = computeMindmapLayout(rootId, remaining, false, undefined, {
        getNodeSize: options.getNodeSize,
      });
      for (const u of res.updates) {
        mergedUpdates.set(u.id, { ...(mergedUpdates.get(u.id) ?? {}), ...u.updates });
      }
    }
  }

  return {
    removeIds: Array.from(removeSet),
    updates: Array.from(mergedUpdates.entries()).map(([id, updates]) => ({ id, updates })),
    nextFocusId,
  };
}

export function planUpdateMindmapNode(
  allItems: readonly Card[],
  nodeId: string,
  patch: Partial<Card>,
  options: {
    autoLayout: boolean;
    getNodeSize?: (item: Card) => { w: number; h: number };
  }
): ItemBatchMutation {
  const target = allItems.find(i => i.id === nodeId);
  if (!target) return { updates: [] };

  const affectsLayout =
    target.type === 'mindmap' &&
    options.autoLayout &&
    ('value' in patch ||
      'label' in patch ||
      'width' in patch ||
      'mindmapManualWidth' in patch ||
      'mindmapSide' in patch ||
      'mindmapCollapsed' in patch ||
      'parentId' in patch);

  if (!affectsLayout) {
    return { updates: [{ id: nodeId, updates: patch }] };
  }

  const simulated = allItems.map(i => (i.id === nodeId ? { ...i, ...patch } : i));
  const rootId = findMindmapRootId(nodeId, simulated);
  const layoutRes = computeMindmapLayout(rootId, simulated, false, undefined, {
    getNodeSize: options.getNodeSize,
  });

  const merged = new Map<string, Partial<Card>>();
  merged.set(nodeId, { ...patch });
  for (const u of layoutRes.updates) {
    merged.set(u.id, { ...(merged.get(u.id) ?? {}), ...u.updates });
  }

  // 若换父节点后旧树也仍存活，连带收拢旧树
  if ('parentId' in patch && target.parentId && target.parentId !== patch.parentId) {
    const oldRootId = findMindmapRootId(target.parentId, simulated);
    if (oldRootId !== rootId && simulated.some(i => i.id === oldRootId)) {
      const oldRes = computeMindmapLayout(oldRootId, simulated, false, undefined, {
        getNodeSize: options.getNodeSize,
      });
      for (const u of oldRes.updates) {
        merged.set(u.id, { ...(merged.get(u.id) ?? {}), ...u.updates });
      }
    }
  }

  return {
    updates: Array.from(merged.entries()).map(([id, updates]) => ({ id, updates })),
  };
}

export interface MindmapConnectionGeom {
  direction: 'right' | 'left' | 'down' | 'up';
  start: { x: number; y: number };
  end: { x: number; y: number };
  d: string;
}

/**
 * 计算父子节点之间的平滑三次贝塞尔连线路径（支持向右、向左及垂直拖拽态，绝不产生反向尖角穿模）。
 */
export function buildMindmapConnectionPath(
  parent: { x: number; y: number; w: number; h: number },
  child: { x: number; y: number; w: number; h: number }
): MindmapConnectionGeom {
  const pCenterX = parent.x + parent.w / 2;
  const pCenterY = parent.y + parent.h / 2;
  const cCenterX = child.x + child.w / 2;
  const cCenterY = child.y + child.h / 2;

  const isRight = child.x >= parent.x + parent.w - 8;
  const isLeft = child.x + child.w <= parent.x + 8;

  if (isRight || (!isLeft && Math.abs(cCenterX - pCenterX) > Math.abs(cCenterY - pCenterY) && cCenterX >= pCenterX)) {
    const start = { x: Math.round(parent.x + parent.w), y: Math.round(pCenterY) };
    const end = { x: Math.round(child.x), y: Math.round(cCenterY) };
    const ctrl = Math.max(24, Math.round(Math.abs(end.x - start.x) * 0.45));
    const d = `M ${start.x} ${start.y} C ${start.x + ctrl} ${start.y}, ${end.x - ctrl} ${end.y}, ${end.x} ${end.y}`;
    return { direction: 'right', start, end, d };
  }

  if (isLeft || (Math.abs(cCenterX - pCenterX) > Math.abs(cCenterY - pCenterY) && cCenterX < pCenterX)) {
    const start = { x: Math.round(parent.x), y: Math.round(pCenterY) };
    const end = { x: Math.round(child.x + child.w), y: Math.round(cCenterY) };
    const ctrl = Math.max(24, Math.round(Math.abs(end.x - start.x) * 0.45));
    const d = `M ${start.x} ${start.y} C ${start.x - ctrl} ${start.y}, ${end.x + ctrl} ${end.y}, ${end.x} ${end.y}`;
    return { direction: 'left', start, end, d };
  }

  if (cCenterY >= pCenterY) {
    const start = { x: Math.round(pCenterX), y: Math.round(parent.y + parent.h) };
    const end = { x: Math.round(cCenterX), y: Math.round(child.y) };
    const ctrl = Math.max(20, Math.round(Math.abs(end.y - start.y) * 0.45));
    const d = `M ${start.x} ${start.y} C ${start.x} ${start.y + ctrl}, ${end.x} ${end.y - ctrl}, ${end.x} ${end.y}`;
    return { direction: 'down', start, end, d };
  }

  const start = { x: Math.round(pCenterX), y: Math.round(parent.y) };
  const end = { x: Math.round(cCenterX), y: Math.round(child.y + child.h) };
  const ctrl = Math.max(20, Math.round(Math.abs(end.y - start.y) * 0.45));
  const d = `M ${start.x} ${start.y} C ${start.x} ${start.y - ctrl}, ${end.x} ${end.y + ctrl}, ${end.x} ${end.y}`;
  return { direction: 'up', start, end, d };
}

/**
 * 方向键树导航：支持双向思维导图的 ↑ ↓ ← → 跳转（自动跳过折叠隐藏节点）。
 */
export function findMindmapNavigationTarget(
  allItems: readonly Card[],
  currentId: string,
  direction: 'up' | 'down' | 'left' | 'right'
): string | null {
  const hidden = getCollapsedMindmapDescendantIds(allItems);
  const visible = allItems.filter(i => i.type === 'mindmap' && !hidden.has(i.id));
  const byId = new Map(visible.map(i => [i.id, i]));
  const current = byId.get(currentId);
  if (!current) return null;

  const rootId = findMindmapRootId(currentId, visible);
  const rootNode = byId.get(rootId) ?? current;
  const isRoot = current.id === rootId;
  const currentSide: MindmapSide = isRoot
    ? 'right'
    : resolveMindmapBranchSide(current.id, byId, rootNode, getMindmapNodeSize);

  const visibleChildrenOf = (parentId: string, filterSide?: MindmapSide) => {
    const parent = byId.get(parentId);
    if (!parent || parent.mindmapCollapsed) return [];
    return visible
      .filter(i => {
        if (i.parentId !== parentId) return false;
        if (filterSide && parentId === rootId) {
          return resolveMindmapBranchSide(i.id, byId, rootNode, getMindmapNodeSize) === filterSide;
        }
        return true;
      })
      .sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
  };

  if (direction === 'up' || direction === 'down') {
    if (!current.parentId) return null;
    const siblings = visibleChildrenOf(
      current.parentId,
      current.parentId === rootId ? currentSide : undefined
    );
    const idx = siblings.findIndex(s => s.id === current.id);
    if (idx === -1) return null;
    const nextIdx = direction === 'up' ? idx - 1 : idx + 1;
    return siblings[nextIdx]?.id ?? null;
  }

  if (isRoot) {
    const targetSide: MindmapSide = direction === 'left' ? 'left' : 'right';
    const branches = visibleChildrenOf(rootId, targetSide);
    if (branches.length === 0) return null;
    return branches[Math.floor((branches.length - 1) / 2)].id;
  }

  const goingDeeper =
    (currentSide === 'right' && direction === 'right') ||
    (currentSide === 'left' && direction === 'left');

  if (goingDeeper) {
    const children = visibleChildrenOf(current.id);
    if (children.length === 0) return null;
    return children[Math.floor((children.length - 1) / 2)].id;
  }

  return current.parentId && byId.has(current.parentId) ? current.parentId : null;
}

/**
 * 过滤可参与通用网格整理（Fences 阵列）的卡片 ID：
 * 自动排除待办聚合卡以及带 parentId 的思维导图子节点，防止整棵导图被打散。
 */
export function filterArrangeableCardIds(
  items: readonly Card[],
  candidateIds?: readonly string[]
): string[] {
  const candidateSet = candidateIds ? new Set(candidateIds) : null;
  return items
    .filter(item => {
      if (candidateSet && !candidateSet.has(item.id)) return false;
      if (item.sidebarTodoList) return false;
      if (item.type === 'mindmap' && item.parentId) return false;
      return true;
    })
    .map(item => item.id);
}

/**
 * 重新整理指定根节点（或画板中所有思维导图）的树形排版。
 */
export function planRelayoutMindmaps(
  allItems: readonly Card[],
  targetNodeId?: string,
  options?: MindmapLayoutOptions
): ItemBatchMutation {
  const roots = new Set<string>();
  if (targetNodeId) {
    roots.add(findMindmapRootId(targetNodeId, allItems));
  } else {
    for (const item of allItems) {
      if (item.type === 'mindmap' && !item.parentId) {
        roots.add(item.id);
      }
    }
  }
  const merged = new Map<string, Partial<Card>>();
  for (const rootId of roots) {
    const res = computeMindmapLayout(rootId, allItems, false, undefined, options);
    for (const u of res.updates) {
      merged.set(u.id, { ...(merged.get(u.id) ?? {}), ...u.updates });
    }
  }
  return {
    updates: Array.from(merged.entries()).map(([id, updates]) => ({ id, updates })),
  };
}

export const MINDMAP_ROOT_ACCENT = '#4F55F1';
export const MINDMAP_BRANCH_PALETTE = [
  '#0D9488', // teal
  '#6366F1', // indigo
  '#EA580C', // amber-orange
  '#0284C7', // sky
  '#9333EA', // violet
  '#16A34A', // emerald
] as const;

export interface MindmapNodeVisualMeta {
  depth: number;
  descendantCount: number;
  branchSide: MindmapSide;
  accentColor: string;
}

/**
 * 一次性预计算所有导图节点的层级深度、后代总数、所属左右侧与一级分支主题色，
 * 供 ItemCard 层级样式与 ConnectionLines 彩色分支连线共享。
 */
export function buildMindmapVisualMetaMap(
  items: readonly Card[]
): Map<string, MindmapNodeVisualMeta> {
  const mindmaps = items.filter(i => i.type === 'mindmap');
  const result = new Map<string, MindmapNodeVisualMeta>();
  if (mindmaps.length === 0) return result;

  const byId = new Map(mindmaps.map(i => [i.id, i]));
  const childrenMap = new Map<string, Card[]>();
  const roots: Card[] = [];

  for (const item of mindmaps) {
    if (item.parentId && byId.has(item.parentId)) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    } else {
      roots.push(item);
    }
  }
  childrenMap.forEach(list => list.sort((a, b) => (a.y ?? 0) - (b.y ?? 0)));

  const descendantCounts = getMindmapDescendantCounts(mindmaps);

  for (const root of roots) {
    result.set(root.id, {
      depth: 0,
      descendantCount: descendantCounts.get(root.id) ?? 0,
      branchSide: 'right',
      accentColor: MINDMAP_ROOT_ACCENT,
    });

    const level1 = childrenMap.get(root.id) ?? [];
    level1.forEach((branch, idx) => {
      const side = resolveMindmapBranchSide(branch.id, byId, root, getMindmapNodeSize);
      const color = MINDMAP_BRANCH_PALETTE[idx % MINDMAP_BRANCH_PALETTE.length];

      const visit = (node: Card, depth: number, visited: Set<string>) => {
        if (visited.has(node.id)) return;
        visited.add(node.id);
        result.set(node.id, {
          depth,
          descendantCount: descendantCounts.get(node.id) ?? 0,
          branchSide: side,
          accentColor: color,
        });
        for (const child of childrenMap.get(node.id) ?? []) {
          visit(child, depth + 1, visited);
        }
      };

      visit(branch, 1, new Set([root.id]));
    });
  }

  return result;
}

/**
 * 处理导图非根节点拖拽松手：
 * 1. 若落在另一导图节点上（且非自身/后代）→ 换父节点（Reparent）并双向重排；
 * 2. 否则在原父节点下按松手 Y 调整同级顺序；若为一级分支且跨过根节点中心线则翻转左右侧。
 */
export function planDropMindmapNode(
  allItems: readonly Card[],
  draggedId: string,
  dropCenter: { x: number; y: number },
  options: {
    targetParentId?: string | null;
    autoLayout: boolean;
    getNodeSize?: (item: Card) => { w: number; h: number };
  }
): ItemBatchMutation {
  const byId = new Map(allItems.map(i => [i.id, i]));
  const dragged = byId.get(draggedId);
  if (!dragged || dragged.type !== 'mindmap' || !dragged.parentId) {
    return { updates: [] };
  }

  const getSize = options.getNodeSize ?? getMindmapNodeSize;
  const subtreeIds = collectMindmapSubtreeIds(allItems, [draggedId]);
  const oldParentId = dragged.parentId;
  const oldRootId = findMindmapRootId(draggedId, allItems);

  // 1. 判定是否命中有效目标父节点（自动拒绝自身及后代防循环）
  let nextParentId: string | null = null;
  if (options.targetParentId) {
    const candidate = byId.get(options.targetParentId);
    if (candidate && candidate.type === 'mindmap' && !subtreeIds.has(candidate.id)) {
      nextParentId = candidate.id;
    }
  }

  const draggedSize = getSize(dragged);
  const dropTopY = Math.round(dropCenter.y - draggedSize.h / 2);

  if (nextParentId) {
    const targetParent = byId.get(nextParentId)!;
    const targetIsRoot = !targetParent.parentId;
    const targetSize = getSize(targetParent);
    const targetCenterX = (targetParent.x ?? 0) + targetSize.w / 2;
    const nextSide: MindmapSide | undefined = targetIsRoot
      ? (dropCenter.x < targetCenterX ? 'left' : 'right')
      : undefined;

    const patch: Partial<Card> = {
      parentId: nextParentId,
      mindmapSide: nextSide,
      y: dropTopY,
    };

    const simulated = allItems.map(item => {
      if (item.id === draggedId) return { ...item, ...patch };
      if (item.id === nextParentId && item.mindmapCollapsed) {
        return { ...item, mindmapCollapsed: false };
      }
      return item;
    });

    const merged = new Map<string, Partial<Card>>();
    merged.set(draggedId, patch);
    if (targetParent.mindmapCollapsed) {
      merged.set(nextParentId, { mindmapCollapsed: false });
    }

    const newRootId = findMindmapRootId(nextParentId, simulated);
    const rootsToLayout = new Set<string>([newRootId]);
    if (oldRootId !== newRootId && simulated.some(i => i.id === oldRootId)) {
      rootsToLayout.add(oldRootId);
    }

    if (options.autoLayout) {
      for (const rid of rootsToLayout) {
        const res = computeMindmapLayout(rid, simulated, false, undefined, { getNodeSize: options.getNodeSize });
        for (const u of res.updates) {
          merged.set(u.id, { ...(merged.get(u.id) ?? {}), ...u.updates });
        }
      }
    }

    return {
      updates: Array.from(merged.entries()).map(([id, updates]) => ({ id, updates })),
    };
  }

  // 2. 未命中其他节点：调整同级顺序，一级分支支持跨过根节点左右翻转
  const parent = byId.get(oldParentId);
  if (!parent || !options.autoLayout) {
    return { updates: [] };
  }

  const patch: Partial<Card> = { y: dropTopY };
  if (!parent.parentId) {
    const rootSize = getSize(parent);
    const rootCenterX = (parent.x ?? 0) + rootSize.w / 2;
    patch.mindmapSide = dropCenter.x < rootCenterX - 20 ? 'left' : 'right';
  }

  const simulated = allItems.map(item => (item.id === draggedId ? { ...item, ...patch } : item));
  const res = computeMindmapLayout(oldRootId, simulated, false, undefined, {
    getNodeSize: options.getNodeSize,
  });

  const merged = new Map<string, Partial<Card>>();
  merged.set(draggedId, patch);
  for (const u of res.updates) {
    merged.set(u.id, { ...(merged.get(u.id) ?? {}), ...u.updates });
  }

  return {
    updates: Array.from(merged.entries()).map(([id, updates]) => ({ id, updates })),
  };
}

export interface MindmapTreeSpec {
  title: string;
  side?: MindmapSide;
  children?: MindmapTreeSpec[];
}

/**
 * 根据树形 JSON 规格生成并自动排版一整棵思维导图节点数组。
 */
export function buildMindmapFromTreeSpec(
  spec: MindmapTreeSpec,
  anchor: { x: number; y: number },
  idFactory: () => string
): Card[] {
  const nodes: Card[] = [];
  const rootId = idFactory();
  const rootNode: Card = {
    id: rootId,
    type: 'mindmap',
    label: '',
    value: spec.title.trim() || '中心主题',
    x: Math.round(anchor.x),
    y: Math.round(anchor.y),
    isNew: false,
  };
  nodes.push(rootNode);

  let orderCounter = 0;
  const appendChildren = (parentId: string, children: MindmapTreeSpec[] | undefined, depth: number) => {
    if (!children || children.length === 0) return;
    for (const child of children) {
      const id = idFactory();
      orderCounter += 1;
      const node: Card = {
        id,
        type: 'mindmap',
        label: '',
        value: child.title.trim() || '新节点',
        parentId,
        x: Math.round(anchor.x + depth * 220),
        y: Math.round(anchor.y + orderCounter * 60),
        isNew: false,
        ...(depth === 1 && child.side ? { mindmapSide: child.side } : {}),
      };
      nodes.push(node);
      appendChildren(id, child.children, depth + 1);
    }
  };

  appendChildren(rootId, spec.children, 1);

  const layoutRes = computeMindmapLayout(rootId, nodes, false);
  return applyItemBatchMutation(nodes, layoutRes);
}

/**
 * 将思维导图树导出为标准缩进 Markdown 大纲（`# 中心主题` + `- ` 缩进列表）。
 */
export function exportMindmapToMarkdown(allItems: readonly Card[], targetNodeId: string): string {
  const mindmaps = allItems.filter(i => i.type === 'mindmap');
  const rootId = findMindmapRootId(targetNodeId, mindmaps);
  const byId = new Map(mindmaps.map(i => [i.id, i]));
  const root = byId.get(rootId);
  if (!root) return '';

  const childrenMap = new Map<string, Card[]>();
  for (const item of mindmaps) {
    if (item.parentId && byId.has(item.parentId)) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    }
  }
  childrenMap.forEach(list => list.sort((a, b) => (a.y ?? 0) - (b.y ?? 0)));

  const lines: string[] = [];
  const rootText = (root.value || root.label || '中心主题').replace(/\r?\n/g, ' ').trim();
  lines.push(`# ${rootText}`);

  const visited = new Set<string>([root.id]);
  const walk = (parentId: string, indentLevel: number) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      const text = (child.value || child.label || '新节点').replace(/\r?\n/g, ' ').trim();
      lines.push(`${'  '.repeat(indentLevel)}- ${text}`);
      walk(child.id, indentLevel + 1);
    }
  };

  walk(root.id, 0);
  return lines.join('\n');
}

/**
 * 将 Markdown 标题 / 缩进列表文本解析为一整棵排版完毕的思维导图节点数组。
 */
export function parseMarkdownOutlineToMindmap(
  markdown: string,
  anchor: { x: number; y: number },
  idFactory: () => string,
  fallbackTitle = '中心主题'
): Card[] {
  const rawLines = markdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(line => line.replace(/\t/g, '  '))
    .filter(line => line.trim().length > 0);

  if (rawLines.length === 0) {
    return buildMindmapFromTreeSpec({ title: fallbackTitle }, anchor, idFactory);
  }

  let rootTitle = fallbackTitle;
  let startIndex = 0;

  const firstHeading = rawLines[0].match(/^#\s+(.+)$/);
  if (firstHeading) {
    rootTitle = firstHeading[1].trim();
    startIndex = 1;
  } else if (!/^\s*(?:[-*+]|\d+\.)\s+/.test(rawLines[0]) && rawLines.length > 1) {
    rootTitle = rawLines[0].trim();
    startIndex = 1;
  }

  const rootSpec: MindmapTreeSpec = { title: rootTitle, children: [] };
  // stack 元素：{ level, node }，root 层级记为 -1
  const stack: Array<{ level: number; node: MindmapTreeSpec }> = [{ level: -1, node: rootSpec }];

  for (let i = startIndex; i < rawLines.length; i++) {
    const line = rawLines[i];
    let level = 0;
    let text = line.trim();

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    const bulletMatch = line.match(/^(\s*)(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/);

    if (headingMatch) {
      level = Math.max(0, headingMatch[1].length - 2);
      text = headingMatch[2].trim();
    } else if (bulletMatch) {
      level = Math.floor(bulletMatch[1].length / 2);
      text = bulletMatch[2].trim();
    } else {
      const indentMatch = line.match(/^(\s*)/);
      level = indentMatch ? Math.floor(indentMatch[1].length / 2) : 0;
    }

    if (!text) continue;
    const newNode: MindmapTreeSpec = { title: text, children: [] };

    while (stack.length > 1 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].node;
    if (!parent.children) parent.children = [];
    parent.children.push(newNode);
    stack.push({ level, node: newNode });
  }

  return buildMindmapFromTreeSpec(rootSpec, anchor, idFactory);
}
