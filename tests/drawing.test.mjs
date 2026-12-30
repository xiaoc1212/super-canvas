import assert from 'node:assert/strict';
import test from 'node:test';

const patchMod = await import('../store/workspaceDrawingPatch.ts');
const strokeGeo = await import('../components/canvas/strokeGeometry.ts');
const boardContext = await import('../store/boardContext.ts');

function makeStroke(id, x = 100, y = 100) {
  return {
    id,
    points: [
      { x, y, pressure: 0.5 },
      { x: x + 40, y: y + 20, pressure: 0.5 },
    ],
    color: '#1e293b',
    size: 4,
    createdAt: 1000,
  };
}

function makeShape(id, x = 200, y = 200) {
  return {
    id,
    type: 'rectangle',
    startX: x,
    startY: y,
    endX: x + 80,
    endY: y + 60,
    color: '#4F55F1',
    strokeWidth: 4,
    createdAt: 2000,
  };
}

test('isDrawingOnlyGroupPatch only accepts non-empty strokes/shapes patches', () => {
  assert.equal(patchMod.isDrawingOnlyGroupPatch({ strokes: [] }), true);
  assert.equal(patchMod.isDrawingOnlyGroupPatch({ shapes: [] }), true);
  assert.equal(patchMod.isDrawingOnlyGroupPatch({ strokes: [], shapes: [] }), true);
  assert.equal(patchMod.isDrawingOnlyGroupPatch({}), false);
  assert.equal(patchMod.isDrawingOnlyGroupPatch({ strokes: [], name: 'Renamed' }), false);
  assert.equal(patchMod.isDrawingOnlyGroupPatch({ groupType: 'project' }), false);
});

test('applyDrawingGroupPatch updates target group in O(1) without recreating items or sibling groups', () => {
  const otherGroup = { id: 'g2', name: 'Sibling', items: [{ id: 'c2', type: 'text', label: 'B', value: 'b' }] };
  const targetItems = [{ id: 'c1', type: 'text', label: 'A', value: 'a' }];
  const s1 = makeStroke('s1');
  const sh1 = makeShape('sh1');
  const project = {
    id: 'p1',
    name: 'Proj',
    icon: 'Box',
    groups: [
      { id: 'g1', name: 'Main', items: targetItems, strokes: [s1], shapes: [sh1] },
      otherGroup,
    ],
  };

  const s2 = makeStroke('s2', 300, 300);
  const next = patchMod.applyDrawingGroupPatch(project, 'g1', { strokes: [s1, s2] });

  assert.notEqual(next, project);
  assert.equal(next.groups[1], otherGroup, 'sibling group reference must stay identical');
  assert.equal(next.groups[0].items, targetItems, 'target group items must not be re-normalized');
  assert.deepEqual(next.groups[0].strokes.map(s => s.id), ['s1', 's2']);
  assert.equal(next.groups[0].shapes, project.groups[0].shapes, 'untouched shapes reference must stay identical');
});

test('applyDrawingGroupPatch returns same project reference on no-op patch', () => {
  const strokes = [makeStroke('s1')];
  const shapes = [makeShape('sh1')];
  const project = {
    id: 'p1',
    name: 'Proj',
    icon: 'Box',
    groups: [{ id: 'g1', name: 'Main', items: [], strokes, shapes }],
  };

  assert.equal(patchMod.applyDrawingGroupPatch(project, 'g1', { strokes }), project);
  assert.equal(patchMod.applyDrawingGroupPatch(project, 'g1', { strokes, shapes }), project);
  assert.equal(patchMod.applyDrawingGroupPatch(project, 'missing', { strokes: [] }), project);
});

test('unified undo/redo restores an erased stroke instead of deleting a surviving stroke', () => {
  const s1 = makeStroke('s1', 100, 100);
  const s2 = makeStroke('s2', 300, 300);
  const sh1 = makeShape('sh1', 500, 500);
  const baseProject = {
    id: 'p1',
    name: 'Proj',
    icon: 'Box',
    groups: [{ id: 'g1', name: 'Main', items: [], strokes: [s1, s2], shapes: [sh1] }],
  };

  let state = { projects: [baseProject], history: [], future: [] };

  // 1. 橡皮擦除 s1（保留 s2 与 sh1）
  const afterErase = [patchMod.applyDrawingGroupPatch(baseProject, 'g1', { strokes: [s2] })];
  state = patchMod.commitHistoryState(state, afterErase, 10);
  assert.deepEqual(state.projects[0].groups[0].strokes.map(s => s.id), ['s2']);

  // 2. Ctrl+Z 应完整恢复 s1（而不是删除 s2）
  state = patchMod.undoHistoryState(state);
  assert.deepEqual(state.projects[0].groups[0].strokes.map(s => s.id), ['s1', 's2']);
  assert.equal(state.future.length, 1);

  // 3. Ctrl+Y 应重做擦除操作
  state = patchMod.redoHistoryState(state, 10);
  assert.deepEqual(state.projects[0].groups[0].strokes.map(s => s.id), ['s2']);

  // 4. 一次原子清空 strokes + shapes，单步 Ctrl+Z 应同时恢复两者
  const afterClear = [patchMod.applyDrawingGroupPatch(state.projects[0], 'g1', { strokes: [], shapes: [] })];
  state = patchMod.commitHistoryState(state, afterClear, 10);
  assert.equal(state.projects[0].groups[0].strokes.length, 0);
  assert.equal(state.projects[0].groups[0].shapes.length, 0);

  state = patchMod.undoHistoryState(state);
  assert.deepEqual(state.projects[0].groups[0].strokes.map(s => s.id), ['s2']);
  assert.deepEqual(state.projects[0].groups[0].shapes.map(s => s.id), ['sh1']);
});

test('isPointNearStroke detects fast sparse line segments between distant points', () => {
  const fastLine = {
    id: 'fast-1',
    points: [
      { x: 0, y: 0, pressure: 0.5 },
      { x: 300, y: 0, pressure: 0.5 },
    ],
    color: '#1e293b',
    size: 4,
  };

  // 中点 (150, 3) 离两个端点都高达 150px，旧点距算法完全擦不到，新线段碰撞应准确命中
  assert.equal(strokeGeo.isPointNearStroke(150, 3, fastLine, 6), true);
  assert.equal(strokeGeo.isPointNearStroke(150, 20, fastLine, 6), false);
});

test('applyEraserStep catches fast crossing swipe across a sparse stroke in whole-stroke mode', () => {
  const horizontal = {
    id: 'h1',
    points: [
      { x: 0, y: 100, pressure: 0.5 },
      { x: 400, y: 100, pressure: 0.5 },
    ],
    color: '#1e293b',
    size: 4,
  };
  const untouched = makeStroke('u1', 0, 500);
  const rect = makeShape('r1', 180, 70);

  // 橡皮快速纵向划过 (200, 20) -> (200, 180)，穿过水平笔画与矩形
  const res = strokeGeo.applyEraserStep(
    [horizontal, untouched],
    [rect],
    200, 20, 200, 180,
    10,
    'stroke',
    () => 'split-unused'
  );

  assert.equal(res.changed, true);
  assert.deepEqual(res.strokes.map(s => s.id), ['u1']);
  assert.deepEqual(res.shapes, []);
});

test('applyEraserStep splits a sparse stroke cleanly into two pieces in partial mode', () => {
  const longStroke = {
    id: 'long-1',
    points: [
      { x: 0, y: 0, pressure: 0.5 },
      { x: 200, y: 0, pressure: 0.5 },
    ],
    color: '#e11d48',
    size: 6,
    createdAt: 1234,
  };

  let seq = 0;
  const res = strokeGeo.applyEraserStep(
    [longStroke],
    [],
    100, -10, 100, 10,
    15,
    'partial',
    () => `piece-${++seq}`
  );

  assert.equal(res.changed, true);
  assert.equal(res.strokes.length, 2, 'erasing the middle of a line should split into 2 strokes');
  assert.equal(res.strokes[0].color, '#e11d48');
  assert.equal(res.strokes[0].size, 6);
  const leftMaxX = Math.max(...res.strokes[0].points.map(p => p.x));
  const rightMinX = Math.min(...res.strokes[1].points.map(p => p.x));
  assert.ok(leftMaxX < 90, `left piece should end before eraser gap, got ${leftMaxX}`);
  assert.ok(rightMinX > 110, `right piece should start after eraser gap, got ${rightMinX}`);
});

test('applyEraserStep keeps untouched stroke references identical when nothing is hit', () => {
  const strokes = [makeStroke('s1', 0, 0)];
  const shapes = [makeShape('sh1', 500, 500)];

  const res = strokeGeo.applyEraserStep(strokes, shapes, 900, 900, 950, 950, 12, 'partial', () => 'id');
  assert.equal(res.changed, false);
  assert.equal(res.strokes, strokes);
  assert.equal(res.shapes, shapes);
});

test('partitionByDrawingLayer defaults legacy items to front and isolates back items in order', () => {
  const items = [
    { id: 'legacy-1' },
    { id: 'bg-1', layer: 'back' },
    { id: 'fg-1', layer: 'front' },
    { id: 'bg-2', layer: 'back' },
  ];
  const { back, front } = strokeGeo.partitionByDrawingLayer(items);
  assert.deepEqual(back.map(i => i.id), ['bg-1', 'bg-2']);
  assert.deepEqual(front.map(i => i.id), ['legacy-1', 'fg-1']);
});

test('shouldAcceptSamplePoint filters jitter closer than minDistance', () => {
  const prev = { x: 100, y: 100, pressure: 0.5 };
  assert.equal(strokeGeo.shouldAcceptSamplePoint(prev, 100.5, 100.5, 1.5), false);
  assert.equal(strokeGeo.shouldAcceptSamplePoint(prev, 102, 100, 1.5), true);
});

test('simplifyStrokePoints compresses dense collinear points while preserving corners and rounding', () => {
  const dense = [];
  // 0..100 水平直线上放 100 个冗余点，然后在 (100, 0) 90度拐弯到 (100, 100)
  for (let i = 0; i <= 100; i++) {
    dense.push({ x: i + 0.01234, y: 0.00456, pressure: 0.5 });
  }
  for (let i = 1; i <= 100; i++) {
    dense.push({ x: 100, y: i, pressure: 0.5 });
  }

  const simplified = strokeGeo.simplifyStrokePoints(dense, 0.75);
  assert.ok(simplified.length <= 5, `expected <= 5 points for an L-shape, got ${simplified.length}`);
  assert.deepEqual(simplified[0], { x: 0, y: 0, pressure: 0.5 });
  assert.deepEqual(simplified[simplified.length - 1], { x: 100, y: 100, pressure: 0.5 });
  assert.ok(
    simplified.some(p => Math.abs(p.x - 100) < 1 && Math.abs(p.y) < 1),
    '90-degree corner must be preserved'
  );
});

test('simplifyStrokePoints preserves noticeable stylus pressure changes along a straight stroke', () => {
  const tapered = [
    { x: 0, y: 0, pressure: 0.1 },
    { x: 50, y: 0, pressure: 0.9 },
    { x: 100, y: 0, pressure: 0.1 },
  ];
  const simplified = strokeGeo.simplifyStrokePoints(tapered, 0.75);
  assert.equal(simplified.length, 3, 'midpoint with sharp pressure peak should be preserved');
});

test('resolveEffectiveBrushSize switches between world-space and screen-adaptive width', () => {
  assert.equal(strokeGeo.resolveEffectiveBrushSize(6, 0.25, false), 6);
  assert.equal(strokeGeo.resolveEffectiveBrushSize(6, 2.0, false), 6);
  assert.equal(strokeGeo.resolveEffectiveBrushSize(6, 0.25, true), 24);
  assert.equal(strokeGeo.resolveEffectiveBrushSize(6, 2.0, true), 3);
});

test('getViewportWorldBounds converts screen viewport and margin into world AABB', () => {
  // cameraX = -200, cameraY = -100, scale = 0.5, viewport = 800x600, margin = 50px
  const bounds = strokeGeo.getViewportWorldBounds(-200, -100, 0.5, 800, 600, 50);
  assert.deepEqual(bounds, {
    minX: 300,
    minY: 100,
    maxX: 2100,
    maxY: 1500,
  });
});

test('doesStrokeIntersectBox checks true stroke segments instead of only AABB', () => {
  // 对角线笔画 (0,0) -> (200,200)，右上角区域 (140,0)-(200,60) 在 AABB 内但不接触线段
  const diag = {
    id: 'diag-1',
    points: [
      { x: 0, y: 0, pressure: 0.5 },
      { x: 200, y: 200, pressure: 0.5 },
    ],
    color: '#1e293b',
    size: 4,
  };
  assert.equal(strokeGeo.doesStrokeIntersectBox(diag, { minX: 140, minY: 0, maxX: 200, maxY: 60 }), false);
  assert.equal(strokeGeo.doesStrokeIntersectBox(diag, { minX: 90, minY: 90, maxX: 110, maxY: 110 }), true);
});

test('translateStrokes shifts only selected strokes and preserves untouched references', () => {
  const s1 = makeStroke('s1', 100, 100);
  const s2 = makeStroke('s2', 300, 300);
  const moved = strokeGeo.translateStrokes([s1, s2], new Set(['s1']), 25, -15);
  assert.equal(moved[1], s2, 'unselected stroke reference must remain identical');
  assert.deepEqual(moved[0].points.map(p => [p.x, p.y]), [[125, 85], [165, 105]]);
});

test('duplicateDrawingElements and positionPastedDrawingElements clone shapes and strokes cleanly', () => {
  const s1 = makeStroke('s1', 100, 100);
  const sh1 = makeShape('sh1', 200, 200);
  let seq = 0;
  const dup = strokeGeo.duplicateDrawingElements(
    [sh1],
    [s1],
    new Set(['sh1']),
    new Set(['s1']),
    40,
    40,
    () => `dup-${++seq}`
  );
  assert.equal(dup.newShapes.length, 1);
  assert.equal(dup.newStrokes.length, 1);
  assert.notEqual(dup.newShapes[0].id, 'sh1');
  assert.equal(dup.newShapes[0].startX, 240);
  assert.equal(dup.newStrokes[0].points[0].x, 140);

  const pasted = strokeGeo.positionPastedDrawingElements(
    [sh1],
    [s1],
    { x: 500, y: 600 },
    () => `paste-${++seq}`
  );
  // 原组合最小左上角在 s1 (100, 100)（扣半径 2 -> 98, 98）或点集 (100, 100)，整体平移至 anchor (500, 600)
  const dx = pasted.newStrokes[0].points[0].x - s1.points[0].x;
  const dy = pasted.newStrokes[0].points[0].y - s1.points[0].y;
  assert.equal(pasted.newShapes[0].startX - sh1.startX, dx, 'relative offset between shape and stroke must be preserved');
  assert.equal(pasted.newShapes[0].startY - sh1.startY, dy);
  assert.ok(Math.abs(pasted.newStrokes[0].points[0].x - 500) <= 5);
  assert.ok(Math.abs(pasted.newStrokes[0].points[0].y - 600) <= 5);
});

test('getStrokeMinimapFingerprint changes when a stroke is translated', () => {
  const s1 = makeStroke('s1', 100, 100);
  const fp1 = strokeGeo.getStrokeMinimapFingerprint([s1]);
  const [moved] = strokeGeo.translateStrokes([s1], new Set(['s1']), 50, 30);
  const fp2 = strokeGeo.getStrokeMinimapFingerprint([moved]);
  assert.notEqual(fp1, fp2);
});

test('createBoardSnapshot exposes strokeCount and shapeCount in board stats', () => {
  const group = {
    id: 'g1',
    name: 'Board',
    items: [],
    strokes: [makeStroke('s1'), makeStroke('s2')],
    shapes: [makeShape('sh1')],
  };
  const snap = boardContext.createBoardSnapshot(group);
  assert.equal(snap.stats.strokeCount, 2);
  assert.equal(snap.stats.shapeCount, 1);
});
