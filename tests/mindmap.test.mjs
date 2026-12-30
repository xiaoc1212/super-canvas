import assert from 'node:assert/strict';
import test from 'node:test';

const layout = await import('../boardLayout.ts');
const mindmap = await import('../components/canvas/mindmapEngine.ts');
const boardActions = await import('../store/boardActions.ts');

function boxesOverlap(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

test('getMindmapNodeSize auto-expands width and height for long text instead of locking at 160x60', () => {
  const shortNode = { id: 'n1', type: 'mindmap', parentId: 'root', value: '短节点' };
  const shortSize = layout.getMindmapNodeSize(shortNode);
  assert.ok(shortSize.w >= 120 && shortSize.w <= 180, `unexpected short width: ${shortSize.w}`);
  assert.ok(shortSize.h >= 48 && shortSize.h <= 64, `unexpected short height: ${shortSize.h}`);

  const longText = '这是一段很长的思维导图节点说明文字，用来验证节点会自动撑宽并在超过上限后自然换行增高，绝不会被 160x60 截断隐藏。';
  const legacyLockedNode = { id: 'n2', type: 'mindmap', parentId: 'root', value: longText, width: 160, height: 60 };
  const longSize = layout.getMindmapNodeSize(legacyLockedNode);
  assert.ok(longSize.w >= 280 && longSize.w <= 340, `long text should widen up to max auto width, got ${longSize.w}`);
  assert.ok(longSize.h >= 95, `multi-line text should grow vertically beyond 60px, got ${longSize.h}`);

  const manualWide = { id: 'n3', type: 'mindmap', parentId: 'root', value: '手调宽度', width: 420, mindmapManualWidth: true };
  assert.equal(layout.getMindmapNodeSize(manualWide).w, 420);
});

test('computeMindmapLayout uses real node widths and heights with zero overlap', () => {
  const root = {
    id: 'root',
    type: 'mindmap',
    label: '中心主题',
    value: '这是一个较宽的中心主题标题用来验证父节点宽度避让',
    x: 7000,
    y: 7000,
  };
  const c1 = {
    id: 'c1',
    type: 'mindmap',
    parentId: 'root',
    value: '第一条非常长的分支内容，包含多行文字描述，需要很高的卡片高度，绝不能与下方兄弟重叠，继续补充更多细节信息确保折行。',
    x: 7220,
    y: 7000,
  };
  const c2 = {
    id: 'c2',
    type: 'mindmap',
    parentId: 'root',
    value: '第二条分支',
    x: 7220,
    y: 7060,
  };
  const gc1 = {
    id: 'gc1',
    type: 'mindmap',
    parentId: 'c1',
    value: '孙子节点',
    x: 7440,
    y: 7000,
  };

  const items = [root, c1, c2, gc1];
  const res = mindmap.computeMindmapLayout('root', items, false);
  const posMap = new Map(items.map(n => [n.id, { ...n }]));
  for (const u of res.updates) {
    posMap.set(u.id, { ...posMap.get(u.id), ...u.updates });
  }

  const rects = Array.from(posMap.values()).map(n => {
    const s = layout.getMindmapNodeSize(n);
    return { id: n.id, x: n.x, y: n.y, w: s.w, h: s.h };
  });

  // 根节点坐标保持锚定不跳动
  assert.equal(posMap.get('root').x, 7000);
  assert.equal(posMap.get('root').y, 7000);

  // 所有节点两两不重叠
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.equal(
        boxesOverlap(rects[i], rects[j]),
        false,
        `nodes ${rects[i].id} and ${rects[j].id} overlap: ${JSON.stringify(rects[i])} vs ${JSON.stringify(rects[j])}`
      );
    }
  }

  // 子节点 X 严格位于父节点右边缘之外
  const rootRect = rects.find(r => r.id === 'root');
  const c1Rect = rects.find(r => r.id === 'c1');
  const gc1Rect = rects.find(r => r.id === 'gc1');
  assert.ok(c1Rect.x >= rootRect.x + rootRect.w + 40, 'child must clear wide root right edge');
  assert.ok(gc1Rect.x >= c1Rect.x + c1Rect.w + 40, 'grandchild must clear wide child right edge');
});

test('computeMindmapLayout supports bidirectional left/right branches and fixes drifted X coordinates', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心主题', x: 7500, y: 7500 };
  const leftBranch = { id: 'l1', type: 'mindmap', parentId: 'root', mindmapSide: 'left', value: '左侧一级分支', x: 7200, y: 7500 };
  const leftChild = { id: 'l1-1', type: 'mindmap', parentId: 'l1', value: '左侧二级子节点', x: 7490, y: 7500 }; // 故意给错位的 X
  const rightBranch = { id: 'r1', type: 'mindmap', parentId: 'root', value: '右侧一级分支', x: 7517, y: 7500 }; // 故意给微偏的 X

  const items = [root, leftBranch, leftChild, rightBranch];
  const res = mindmap.computeMindmapLayout('root', items, true);
  const posMap = new Map(items.map(n => [n.id, { ...n }]));
  for (const u of res.updates) {
    posMap.set(u.id, { ...posMap.get(u.id), ...u.updates });
  }

  const rootW = layout.getMindmapNodeSize(root).w;
  const l1W = layout.getMindmapNodeSize(leftBranch).w;
  const l11W = layout.getMindmapNodeSize(leftChild).w;

  // 左侧分支及其子节点严格向左侧展开，修正错位 X
  assert.ok(posMap.get('l1').x + l1W <= root.x - 40, 'left branch must sit cleanly to the left of root');
  assert.ok(posMap.get('l1-1').x + l11W <= posMap.get('l1').x - 40, 'left child must expand further left');

  // 右侧分支修正微偏 X，且不被旧 20px 硬格拉歪
  assert.ok(posMap.get('r1').x >= root.x + rootW + 40, 'right branch drifted X must be realigned');
});

test('planAddMindmapNode degrades root sibling into a level-1 child instead of stacking at y+1', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心主题', x: 7500, y: 7500 };
  const plan = mindmap.planAddMindmapNode([root], root, 'sibling', {
    newId: 'child-1',
    autoLayout: true,
  });

  assert.equal(plan.newNode.parentId, 'root', 'root Enter/sibling must attach as a child of root');
  assert.ok(plan.newNode.x > root.x + 150, 'new level-1 branch must sit cleanly to the right of root');
});

test('planAddMindmapNode preserves left side when adding sibling to a left level-1 branch', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心主题', x: 7500, y: 7500 };
  const l1 = { id: 'l1', type: 'mindmap', parentId: 'root', mindmapSide: 'left', value: '左分支 1', x: 7200, y: 7500 };

  const plan = mindmap.planAddMindmapNode([root, l1], l1, 'sibling', {
    newId: 'l2',
    autoLayout: true,
  });

  assert.equal(plan.newNode.parentId, 'root');
  assert.equal(plan.newNode.mindmapSide, 'left');
  assert.ok(plan.newNode.x + layout.getMindmapNodeSize(plan.newNode).w < root.x);
});

test('planDeleteMindmapNodes deletes subtree and closes sibling gap in one atomic batch', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心', x: 7500, y: 7500 };
  const c1 = { id: 'c1', type: 'mindmap', parentId: 'root', value: '分支1', x: 7724, y: 7420 };
  const c2 = { id: 'c2', type: 'mindmap', parentId: 'root', value: '分支2', x: 7724, y: 7500 };
  const gc2 = { id: 'gc2', type: 'mindmap', parentId: 'c2', value: '孙节点', x: 7948, y: 7500 };
  const c3 = { id: 'c3', type: 'mindmap', parentId: 'root', value: '分支3', x: 7724, y: 7580 };

  const items = [root, c1, c2, gc2, c3];
  const mutation = mindmap.planDeleteMindmapNodes(items, ['c2'], { autoLayout: true });

  assert.deepEqual(new Set(mutation.removeIds), new Set(['c2', 'gc2']));
  const nextItems = mindmap.applyItemBatchMutation(items, mutation);
  assert.deepEqual(nextItems.map(i => i.id), ['root', 'c1', 'c3']);

  const nextC1 = nextItems.find(i => i.id === 'c1');
  const nextC3 = nextItems.find(i => i.id === 'c3');
  const c1H = layout.getMindmapNodeSize(nextC1).h;
  const gap = nextC3.y - (nextC1.y + c1H);
  assert.equal(gap, layout.MINDMAP_NODE_GAP_Y, 'surviving siblings should collapse cleanly to standard gap');
});

test('buildMindmapConnectionPath connects right, left, and vertical child positions cleanly', () => {
  const parent = { x: 1000, y: 1000, w: 200, h: 60 };

  // 1. 子节点在右侧：从父右边缘 (1200, 1030) 连向子左边缘 (1264, 1130)
  const right = mindmap.buildMindmapConnectionPath(parent, { x: 1264, y: 1100, w: 160, h: 60 });
  assert.equal(right.direction, 'right');
  assert.deepEqual(right.start, { x: 1200, y: 1030 });
  assert.deepEqual(right.end, { x: 1264, y: 1130 });
  assert.ok(right.d.startsWith('M 1200 1030 C '), `expected smooth cubic bezier, got ${right.d}`);

  // 2. 子节点在左侧：从父左边缘 (1000, 1030) 连向子右边缘 (936, 930)
  const left = mindmap.buildMindmapConnectionPath(parent, { x: 776, y: 900, w: 160, h: 60 });
  assert.equal(left.direction, 'left');
  assert.deepEqual(left.start, { x: 1000, y: 1030 });
  assert.deepEqual(left.end, { x: 936, y: 930 });
  assert.ok(left.d.startsWith('M 1000 1030 C '), `expected smooth leftward cubic bezier, got ${left.d}`);

  // 3. 子节点正下方（水平投影重叠）：从父底中心 (1100, 1060) 连向子顶中心 (1100, 1140)
  const down = mindmap.buildMindmapConnectionPath(parent, { x: 1020, y: 1140, w: 160, h: 60 });
  assert.equal(down.direction, 'down');
  assert.deepEqual(down.start, { x: 1100, y: 1060 });
  assert.deepEqual(down.end, { x: 1100, y: 1140 });
});

test('findMindmapNavigationTarget navigates bidirectionally across root, siblings, parents, and children', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心', x: 7500, y: 7500 };
  const r1 = { id: 'r1', type: 'mindmap', parentId: 'root', mindmapSide: 'right', value: '右1', x: 7750, y: 7440 };
  const r2 = { id: 'r2', type: 'mindmap', parentId: 'root', mindmapSide: 'right', value: '右2', x: 7750, y: 7520 };
  const r1c = { id: 'r1c', type: 'mindmap', parentId: 'r1', value: '右1子', x: 7980, y: 7440 };
  const l1 = { id: 'l1', type: 'mindmap', parentId: 'root', mindmapSide: 'left', value: '左1', x: 7250, y: 7500 };
  const l1c = { id: 'l1c', type: 'mindmap', parentId: 'l1', value: '左1子', x: 7020, y: 7500 };

  const items = [root, r1, r2, r1c, l1, l1c];

  assert.equal(mindmap.findMindmapNavigationTarget(items, 'root', 'right'), 'r1');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'root', 'left'), 'l1');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'r1', 'down'), 'r2');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'r2', 'up'), 'r1');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'r1', 'right'), 'r1c');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'r1c', 'left'), 'r1');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'l1', 'left'), 'l1c');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'l1c', 'right'), 'l1');
  assert.equal(mindmap.findMindmapNavigationTarget(items, 'l1', 'right'), 'root');

  // 折叠后不应再导航进入隐藏子节点
  const collapsedItems = items.map(i => (i.id === 'r1' ? { ...i, mindmapCollapsed: true } : i));
  assert.equal(mindmap.findMindmapNavigationTarget(collapsedItems, 'r1', 'right'), null);
});

test('planAddMindmapNode commits inline text edit and new child atomically', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心主题', x: 7500, y: 7500 };
  const plan = mindmap.planAddMindmapNode([root], root, 'child', {
    newId: 'c1',
    autoLayout: true,
    anchorValueUpdate: '更新后的非常长的中心主题名称用来验证排版即时读取新宽度',
  });

  const rootUpdate = plan.updates.find(u => u.id === 'root');
  assert.equal(rootUpdate?.updates.value, '更新后的非常长的中心主题名称用来验证排版即时读取新宽度');
  const updatedRootW = layout.getMindmapNodeSize({ ...root, value: rootUpdate.updates.value }).w;
  assert.ok(plan.newNode.x >= root.x + updatedRootW + 40, 'child X must reflect the newly edited root width');
});

test('filterArrangeableCardIds excludes mindmap child nodes from generic grid arrange', () => {
  const items = [
    { id: 'note-1', type: 'text', value: 'A', x: 7000, y: 7000 },
    { id: 'mm-root', type: 'mindmap', value: '中心', x: 7400, y: 7000 },
    { id: 'mm-c1', type: 'mindmap', parentId: 'mm-root', value: '分支1', x: 7620, y: 7000 },
    { id: 'mm-c2', type: 'mindmap', parentId: 'mm-root', value: '分支2', x: 7620, y: 7080 },
  ];
  assert.deepEqual(
    mindmap.filterArrangeableCardIds(items),
    ['note-1', 'mm-root']
  );
});

test('planDropMindmapNode reparents cleanly, blocks cycles, flips root side, and reorders siblings', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心', x: 7500, y: 7500 };
  const c1 = { id: 'c1', type: 'mindmap', parentId: 'root', value: '分支A', x: 7724, y: 7450 };
  const c2 = { id: 'c2', type: 'mindmap', parentId: 'root', value: '分支B', x: 7724, y: 7550 };
  const gc1 = { id: 'gc1', type: 'mindmap', parentId: 'c1', value: '子A1', x: 7948, y: 7450 };
  const items = [root, c1, c2, gc1];

  // 1. 拖到另一节点上 -> 换父节点（将 c2 挂到 c1 下）
  const reparented = mindmap.planDropMindmapNode(items, 'c2', { x: 7800, y: 7470 }, {
    targetParentId: 'c1',
    autoLayout: true,
  });
  const afterReparent = mindmap.applyItemBatchMutation(items, reparented);
  assert.equal(afterReparent.find(i => i.id === 'c2').parentId, 'c1');

  // 2. 防循环：将 c1 拖到自身后代 gc1 上必须被拒绝（parentId 不变）
  const blocked = mindmap.planDropMindmapNode(items, 'c1', { x: 8000, y: 7450 }, {
    targetParentId: 'gc1',
    autoLayout: true,
  });
  const afterBlocked = mindmap.applyItemBatchMutation(items, blocked);
  assert.equal(afterBlocked.find(i => i.id === 'c1').parentId, 'root');

  // 3. 将一级右分支 c1 拖到根节点左侧 -> 翻转 mindmapSide: 'left' 并排到左侧
  const flipped = mindmap.planDropMindmapNode(items, 'c1', { x: 7200, y: 7500 }, {
    autoLayout: true,
  });
  const afterFlip = mindmap.applyItemBatchMutation(items, flipped);
  assert.equal(afterFlip.find(i => i.id === 'c1').mindmapSide, 'left');
  assert.ok(afterFlip.find(i => i.id === 'c1').x < root.x);

  // 4. 同侧拖拽调序：将 c1 拖到 c2 下方 -> c1 排到 c2 下面
  const reordered = mindmap.planDropMindmapNode(items, 'c1', { x: 7780, y: 7660 }, {
    autoLayout: true,
  });
  const afterReorder = mindmap.applyItemBatchMutation(items, reordered);
  assert.ok(afterReorder.find(i => i.id === 'c1').y > afterReorder.find(i => i.id === 'c2').y);
});

test('collapsed mindmap hides descendants, reports accurate counts, and compacts layout', () => {
  const root = { id: 'root', type: 'mindmap', value: '中心', x: 7500, y: 7500 };
  const c1 = { id: 'c1', type: 'mindmap', parentId: 'root', value: '分支1', mindmapCollapsed: true, x: 7724, y: 7450 };
  const gc1 = { id: 'gc1', type: 'mindmap', parentId: 'c1', value: '子1', x: 7948, y: 7380 };
  const gc2 = { id: 'gc2', type: 'mindmap', parentId: 'c1', value: '子2', x: 7948, y: 7460 };
  const ggc = { id: 'ggc', type: 'mindmap', parentId: 'gc1', value: '曾孙', x: 8172, y: 7380 };
  const c2 = { id: 'c2', type: 'mindmap', parentId: 'root', value: '分支2', x: 7724, y: 7600 };

  const items = [root, c1, gc1, gc2, ggc, c2];
  const hidden = mindmap.getCollapsedMindmapDescendantIds(items);
  assert.deepEqual(hidden, new Set(['gc1', 'gc2', 'ggc']));

  const counts = mindmap.getMindmapDescendantCounts(items);
  assert.equal(counts.get('c1'), 3);
  assert.equal(counts.get('root'), 5);

  const res = mindmap.computeMindmapLayout('root', items, false);
  const next = mindmap.applyItemBatchMutation(items, res);
  const nextC1 = next.find(i => i.id === 'c1');
  const nextC2 = next.find(i => i.id === 'c2');
  const gap = nextC2.y - (nextC1.y + layout.getMindmapNodeSize(nextC1).h);
  assert.equal(gap, layout.MINDMAP_NODE_GAP_Y, 'collapsed branch should compact vertical span to single node height');
});

test('Markdown outline round-trips cleanly with mindmap tree and create_mindmap action', () => {
  const md = [
    '# 超级画板路线图',
    '- 手写模式',
    '  - 统一撤销栈',
    '  - 线段橡皮擦',
    '- 思维导图',
    '  - 自适应节点尺寸',
    '  - 双向平滑连线',
  ].join('\n');

  let seq = 0;
  const parsed = mindmap.parseMarkdownOutlineToMindmap(md, { x: 7500, y: 7500 }, () => `mm-${++seq}`);
  assert.equal(parsed.length, 7);
  const root = parsed.find(n => !n.parentId);
  assert.equal(root.value, '超级画板路线图');

  const exported = mindmap.exportMindmapToMarkdown(parsed, root.id);
  assert.equal(exported, md);

  // 通过 boardActions.executeAction('create_mindmap') 一次创建整棵树
  const added = [];
  const res = boardActions.executeAction(
    {
      type: 'create_mindmap',
      title: '产品规划',
      children: [
        { title: '需求阶段', children: [{ title: '访谈' }] },
        { title: '研发阶段', side: 'left' },
      ],
      position: { x: 7400, y: 7400 },
    },
    {
      addItem: item => added.push(item),
      addItems: items => added.push(...items),
      deleteItem: () => {},
      updateItem: () => {},
      getItems: () => [],
      getViewportCenter: () => ({ x: 7500, y: 7500 }),
      getSnapMode: () => false,
      getCardSize: layout.getMindmapNodeSize,
    }
  );
  assert.equal(res.success, true);
  assert.equal(added.length, 4);
  const leftNode = added.find(n => n.value === '研发阶段');
  assert.equal(leftNode.mindmapSide, 'left');
  assert.ok(leftNode.x < 7400, 'left branch created by action must sit to the left of root');
});
