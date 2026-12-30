import assert from 'node:assert/strict';
import test from 'node:test';

const layout = await import('../boardLayout.ts');
const camera = await import('../components/canvas/canvasUtils.ts');
const types = await import('../types.ts');
const boardContext = await import('../store/boardContext.ts');
const boardActions = await import('../store/boardActions.ts');
const shapeGeo = await import('../components/canvas/shapeGeometry.ts');
const clipboard = await import('../components/canvas/clipboardUtils.ts');
const frames = await import('../utils/canvasFrames.ts');
const perfStore = await import('../components/canvas/canvasPerfStore.ts');

test('canvas frames regroup and move cards without changing the board hierarchy', () => {
  const items = [
    { id: 'note', type: 'text', label: 'Note', value: 'Details', x: 7000, y: 7100 },
    { id: 'folder', type: 'board', label: 'Folder', value: '', linkedGroupId: 'child', x: 7480, y: 7150 },
    { id: 'link', type: 'link', label: 'Link', value: 'https://example.com', x: 7900, y: 7250 },
  ];
  const bounds = frames.getCanvasFrameBounds(items.slice(0, 2).map(layout.getCanvasItemRect));
  const frame = { id: 'frame', title: 'Research', x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h, cardIds: ['note', 'folder'], collapsed: true };
  const initial = { id: 'board', name: 'Project', items, canvasFrames: [frame] };
  const moved = frames.moveCanvasFrame(initial, 'frame', 120, 60);
  assert.deepEqual(moved.items.map(item => [item.x, item.y]), [[7120, 7160], [7600, 7210], [7900, 7250]]);
  assert.equal(moved.items[1].linkedGroupId, 'child');
  assert.equal(frames.getDisplayedFrameBounds(bounds, true).h, 38);
  const regrouped = frames.groupCanvasCards(moved.canvasFrames, { ...frame, id: 'second', cardIds: ['folder', 'link'] });
  assert.deepEqual(regrouped.map(entry => entry.cardIds), [['note'], ['folder', 'link']]);
  assert.deepEqual(types.normalizeCanvasFrames(regrouped, [items[2]]).map(entry => entry.cardIds), [['link']]);
});

test('a Markdown table pasted by itself stays in one text card', () => {
  const table = [
    '| Name | Website |',
    '| --- | --- |',
    '| Example | https://example.com |',
  ].join('\n');

  assert.equal(clipboard.looksLikeMarkdown(table), true);
  assert.equal(clipboard.looksLikeMarkdown('| Name | Website |\n| Example | https://example.com |'), false);
});

test('pasted cards keep their cursor anchor and relative positions over existing cards', () => {
  const copied = [
    { id: 'image', type: 'image', x: 910, y: 480, width: 640, height: 360 },
    { id: 'note', type: 'text', x: 1018, y: 420, width: 400, height: 200 },
    { id: 'legacy', type: 'text' },
  ];
  const pasted = clipboard.positionPastedCards(copied, { x: 7143, y: 7327 });
  const existing = [{ id: 'existing', type: 'image', x: 7100, y: 7300, width: 1280, height: 720 }];

  assert.deepEqual(pasted.map(card => [card.x, card.y]), [[7143, 7387], [7251, 7327], [7143, 7327]]);
  assert.deepEqual(layout.placeNewCanvasItems(pasted, existing, { preservePosition: true }), pasted);
});

test('creating at a chosen canvas position bypasses automatic placement', () => {
  const calls = [];
  const context = {
    addItem: (item, options) => calls.push({ item, options }),
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => false,
  };
  boardActions.executeAction({ type: 'create_card', cardType: 'text', position: { x: 7043, y: 7219 } }, context);
  boardActions.executeAction({ type: 'create_card', cardType: 'text' }, context);
  assert.deepEqual([calls[0].item.x, calls[0].item.y], [7043, 7219]);
  assert.equal(calls[0].options.preservePosition, true);
  assert.equal(calls[1].options.preservePosition, false);
});

test('canvas world leaves enough room for low-zoom navigation', () => {
  assert.equal(layout.CANVAS_SIZE, 15000);
});

test('sidebar tasks share one card, while standalone folders keep an independent entry', () => {
  const manual = { id: 'manual', type: 'todo', label: 'Manual', value: '- [ ] Existing', x: 7800, y: 7300 };
  const oldTaskLink = { id: 'old-task', type: 'board', label: 'Task', value: '', linkedGroupId: 'task', x: 7100, y: 7200 };
  const root = { id: 'root', name: 'Root', items: [manual, oldTaskLink] };
  const task = { id: 'task', name: 'Task', parentId: 'root', groupType: 'todo', items: [] };
  const converted = {
    id: 'converted', name: 'Converted', parentId: 'root', groupType: 'project', keepInTodoList: true,
    checked: true, items: [{ id: 'note', type: 'text', label: 'Note', value: 'Contents' }],
  };
  const folder = { id: 'folder', name: 'Folder', parentId: 'root', groupType: 'project', items: [] };
  const input = [{ id: 'project', name: 'Project', icon: '', groups: [root, task, converted, folder] }];
  const [project] = types.normalizeProjectData(input);
  const [parent, , child] = project.groups;
  const list = parent.items.find(item => item.sidebarTodoList);

  assert.deepEqual(parent.items.map(item => item.id), ['manual', 'board-card-folder', 'sidebar-todos-root']);
  assert.deepEqual([list.x, list.y], [7100, 7200]);
  assert.equal(child.checked, true);
  assert.equal(child.items[0].value, 'Contents');
  assert.deepEqual(types.normalizeProjectData([project]), [project]);

  const [withoutTasks] = types.normalizeProjectData([{ ...project, groups: [parent, folder] }]);
  assert.deepEqual(withoutTasks.groups[0].items.map(item => item.id), ['manual', 'board-card-folder']);
});

test('client pointer deltas are converted through the current zoom scale', () => {
  assert.equal(layout.clientDeltaToCanvasDelta(90, 0.3), 300);
  assert.equal(layout.clientDeltaToCanvasDelta(-45, 1.5), -30);
});

test('card drag bounds are derived from the full canvas world', () => {
  const bounds = layout.getDragDeltaBounds({ x: 7000, y: 5000, w: 400, h: 300 });

  assert.deepEqual(bounds, {
    minDx: -7000,
    maxDx: 7400,
    minDy: -5000,
    maxDy: 9500,
  });
});

test('drag-create placement keeps the new card centered under the pointer', () => {
  assert.deepEqual(layout.getCenteredCardPosition('text', { x: 900, y: 700 }), {
    x: 750,
    y: 610,
  });
  assert.deepEqual(layout.getCenteredCardPosition('todo', { x: 900, y: 700 }), {
    x: 770,
    y: 620,
  });
});

test('card snap does not create an invisible collision wall', () => {
  const dragged = { x: 110, y: 0, w: 100, h: 100 };
  const others = [{ x: 150, y: 0, w: 100, h: 100 }];
  const resolved = layout.resolveCardSnap(dragged, others);

  assert.equal(resolved.x, dragged.x);
  assert.equal(resolved.y, dragged.y);
});

test('adjacent card placement keeps grid footprints touching', () => {
  const other = { x: 0, y: 0, w: 400, h: 400 };
  const dragged = { x: 400, y: 0, w: 100, h: 100 };
  const resolved = layout.resolveCardSnap(dragged, [other]);

  assert.equal(layout.CARD_COLLISION_GAP, 0);
  assert.equal(layout.CARD_FRAME_MARGIN, 1.5);
  assert.equal(layout.CARD_FRAME_MARGIN_TOTAL, 3);
  assert.equal(resolved.x, 400);
  assert.equal(resolved.y, 0);
});

test('card shell size treats visual gap as inward shrink', () => {
  assert.deepEqual(layout.getCanvasCardShellSize({ w: 200, h: 120 }, 8), {
    w: 192,
    h: 112,
  });
});

test('camera pan uses loose visible-edge bounds instead of strict containment', () => {
  const bounds = camera.getPanBounds(0.08, 1920, 1080);

  assert.deepEqual(bounds, {
    xMin: -960,
    xMax: 1680,
    yMin: -960,
    yMax: 840,
  });
});

test('camera pan remains finite at minimum zoom', () => {
  assert.deepEqual(camera.clampPan(9999, 9999, 0.05, 1000, 1000), {
    x: 760,
    y: 760,
  });

  assert.deepEqual(camera.clampPan(-9999, -9999, 0.05, 1000, 1000), {
    x: -510,
    y: -510,
  });
});

test('opening a board keeps notes readable and reserves space for controls', () => {
  assert.equal(camera.getOpeningScale(1040, 672, 820, 260), 1);
  assert.equal(camera.getOpeningScale(1040, 672, 0, 0), 1);
  assert.ok(camera.getOpeningScale(680, 600, 820, 260) * 820 <= 624);
  assert.ok(camera.getOpeningScale(1040, 672, 820, 1000) * 1000 <= 516);
  assert.equal(camera.getOpeningScale(360, 600, 90000, 90000), camera.FIT_MIN_SCALE);
});

test('zoom helpers share the same central camera limits', () => {
  assert.equal(camera.getPrevZoomStep(0.11), 0.1);
  assert.equal(camera.getNextZoomStep(3.1), 4);
  assert.equal(camera.clampZoomForFit(0.02), camera.FIT_MIN_SCALE);
  assert.equal(camera.OVERVIEW_CARD_SCALE, 0.18);
  assert.equal(layout.SNAP_SCREEN_PX, 10);
});

test('normalizeProjectData preserves drawing strokes and shapes and migrates legacy code items', () => {
  const sampleStrokes = [
    {
      id: 'stroke-1',
      points: [{ x: 10, y: 20 }, { x: 30, y: 40 }],
      color: '#ef4444',
      size: 6,
      createdAt: 1700000000000,
    },
  ];
  const sampleShapes = [
    {
      id: 'shape-1',
      type: 'rect',
      startX: 100,
      startY: 150,
      endX: 300,
      endY: 280,
      color: '#3b82f6',
      strokeWidth: 3,
      createdAt: 1700000001000,
    },
  ];

  const normalized = types.normalizeProjectData([
    {
      id: 'proj-1',
      name: '测试项目',
      groups: [
        {
          id: 'grp-1',
          name: '画板组',
          items: [
            {
              id: 'item-code',
              type: 'code',
              label: 'legacy code',
              value: 'const a = 1;',
              language: 'ts',
            },
          ],
          strokes: sampleStrokes,
          shapes: sampleShapes,
        },
      ],
    },
  ]);

  assert.equal(normalized.length, 1);
  const group = normalized[0].groups[0];
  assert.deepEqual(group.strokes, sampleStrokes);
  assert.deepEqual(group.shapes, sampleShapes);
  assert.equal(group.items[0].type, 'text');
  assert.equal(group.items[0].value, '```\nconst a = 1;\n```');
});

test('spatial folder entries have a compact canvas footprint', () => {
  assert.equal(layout.CANVAS_CENTER, 7500);
  assert.deepEqual(layout.getDefaultCardSize('board'), { w: 104, h: 96 });

  const normalized = types.normalizeProjectData([
    {
      id: 'proj-folder',
      name: '空间项目',
      groups: [
        { id: 'root-board', name: '主画板', items: [] },
        { id: 'child-board', name: '子文件夹', parentId: 'root-board', items: [] },
      ],
    },
  ]);

  const rootBoard = normalized[0].groups.find(g => g.id === 'root-board');
  assert.ok(rootBoard);
  assert.equal(rootBoard.items.length, 1);
  const folderCard = rootBoard.items[0];
  assert.equal(folderCard.type, 'board');
  assert.equal(folderCard.linkedGroupId, 'child-board');
  assert.deepEqual([folderCard.width, folderCard.height], [104, 96]);
  assert.ok(folderCard.x >= 6800 && folderCard.x <= 8200, `expected centered x, got ${folderCard.x}`);
  assert.ok(folderCard.y >= 6800 && folderCard.y <= 8200, `expected centered y, got ${folderCard.y}`);
});

test('legacy tasks follow the sidebar hierarchy and new entries avoid existing cards', () => {
  const note = { id: 'note', type: 'text', label: 'Note', value: 'Contents', x: 7080, y: 7520, width: 400, height: 320 };
  const project = { id: 'p', name: 'Project', icon: '', groups: [
    { id: 'root', name: 'Tasks', groupType: 'todo', items: [note] },
    { id: 'old-task', name: 'Legacy task', parentId: 'root', items: [] },
    { id: 'folder-a', name: 'Folder A', groupType: 'project', parentId: 'root', items: [] },
    { id: 'folder-b', name: 'Folder B', groupType: 'project', parentId: 'root', items: [] },
  ] };
  const [normalized] = types.normalizeProjectData([project]);
  const [root, legacyTask] = normalized.groups;
  assert.equal(legacyTask.groupType, 'todo');
  assert.deepEqual(root.items[0], note);
  assert.equal(root.items.filter(item => item.type === 'board').length, 2);
  assert.equal(root.items.filter(item => item.sidebarTodoList).length, 1);
  assert.deepEqual(types.normalizeProjectData([normalized]), [normalized]);

  const [added] = layout.placeNewCanvasItems([{ ...note, id: 'added' }], root.items);
  const occupied = [...root.items, added].map(layout.getCanvasItemRect);
  occupied.forEach((item, index) => occupied.slice(index + 1).forEach(other => {
    assert.ok(item.x + item.w <= other.x || other.x + other.w <= item.x || item.y + item.h <= other.y || other.y + other.h <= item.y);
  }));
});

test('a legacy folder at the canvas default is brought near a moved sidebar list', () => {
  const [project] = types.normalizeProjectData([{ id: 'p', name: 'Project', icon: '', groups: [
    { id: 'root', name: 'Root', items: [
      { id: 'sidebar-todos-root', type: 'todo', label: 'Tasks', value: '', sidebarTodoList: true, x: 1580, y: 2100, width: 320 },
      { id: 'board-card-folder', type: 'board', label: 'Folder', value: '', linkedGroupId: 'folder', x: 7280, y: 7300, width: 260, height: 140 },
    ] },
    { id: 'task', name: 'Task', parentId: 'root', groupType: 'todo', items: [] },
    { id: 'folder', name: 'Folder', parentId: 'root', groupType: 'project', items: [] },
  ] }]);
  const folder = project.groups[0].items.find(item => item.type === 'board');
  assert.deepEqual([folder.x, folder.y, folder.width, folder.height], [1920, 2100, 104, 96]);
});

test('headless Harness snapshot redacts password cards while preserving hierarchy and notes', () => {
  const projects = types.normalizeProjectData([
    {
      id: 'p1',
      name: '极客空间',
      groups: [
        {
          id: 'g1',
          name: '主目录',
          items: [
            { id: 'n1', type: 'text', label: '灵感', value: 'Milanote 风格整理', x: 7400, y: 7400 },
            { id: 's1', type: 'password', label: 'API_KEY', value: 'sk-super-secret-12345', x: 7700, y: 7400 },
          ],
        },
        {
          id: 'g2',
          name: '归档子目录',
          parentId: 'g1',
          items: [],
        },
      ],
    },
  ]);

  const snapshot = boardContext.createWorkspaceSnapshot(projects, 'p1', 'g1');
  assert.equal(snapshot.activeProjectId, 'p1');
  assert.equal(snapshot.activeBoardId, 'g1');
  assert.equal(snapshot.projects[0].boards.length, 1);
  assert.equal(snapshot.projects[0].boards[0].children[0].id, 'g2');

  const secretCard = snapshot.activeBoard.items.find(i => i.id === 's1');
  const noteCard = snapshot.activeBoard.items.find(i => i.id === 'n1');
  assert.equal(secretCard.content, '[REDACTED]');
  assert.equal(noteCard.content, 'Milanote 风格整理');
});

test('boardActions supports create_board, move_cards_to_board, and open_board', () => {
  let activeId = 'g-root';
  const movedLog = [];
  const createdGroups = [];

  const ctx = {
    addItem: () => {},
    deleteItem: () => {},
    updateItem: () => {},
    getItems: () => [],
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => true,
    getCardSize: (item) => layout.getDefaultCardSize(item.type),
    addGroup: (name, parentId, props) => {
      createdGroups.push({ name, parentId, props });
      return 'g-new-sub';
    },
    setActiveGroup: (gid) => { activeId = gid; },
    moveCardsToGroup: (ids, targetId) => {
      movedLog.push({ ids, targetId });
      return ids.length;
    },
  };

  const createRes = boardActions.executeAction(
    { type: 'create_board', title: '参考素材', parentBoardId: 'g-root', openAfterCreate: false },
    ctx
  );
  assert.equal(createRes.success, true);
  assert.deepEqual(createdGroups[0].name, '参考素材');
  assert.equal(activeId, 'g-root');

  const moveRes = boardActions.executeAction(
    { type: 'move_cards_to_board', cardIds: ['c1', 'c2'], targetBoardId: 'g-new-sub' },
    ctx
  );
  assert.equal(moveRes.success, true);
  assert.deepEqual(movedLog, [{ ids: ['c1', 'c2'], targetId: 'g-new-sub' }]);

  const openRes = boardActions.executeAction(
    { type: 'open_board', boardId: 'g-new-sub' },
    ctx
  );
  assert.equal(openRes.success, true);
  assert.equal(activeId, 'g-new-sub');
});

test('box selection hit-tests rectangles, circles, and diagonal lines/arrows accurately', () => {
  const rectShape = {
    id: 'sh-rect',
    type: 'rectangle',
    startX: 200,
    startY: 200,
    endX: 400,
    endY: 350,
    color: '#4F55F1',
    strokeWidth: 4,
    filled: false,
  };
  const circleShape = {
    id: 'sh-circle',
    type: 'circle',
    startX: 500,
    startY: 200,
    endX: 640,
    endY: 340,
    color: '#16a34a',
    strokeWidth: 4,
    filled: true,
  };
  const arrowShape = {
    id: 'sh-arrow',
    type: 'arrow',
    startX: 100,
    startY: 100,
    endX: 300,
    endY: 300,
    color: '#e11d48',
    strokeWidth: 4,
  };

  // Enclosing box selects all three
  const hitAll = shapeGeo.getBoxSelectedShapeIds(
    [rectShape, circleShape, arrowShape],
    { minX: 50, minY: 50, maxX: 700, maxY: 400 }
  );
  assert.deepEqual(Array.from(hitAll), ['sh-rect', 'sh-circle', 'sh-arrow']);

  // Dragging across one edge of unfilled rectangle selects it
  assert.equal(
    shapeGeo.doesShapeIntersectBox(rectShape, { minX: 180, minY: 220, maxX: 230, maxY: 280 }),
    true
  );

  // Dragging tiny marquee strictly inside unfilled rectangle interior does NOT grab the outer frame
  assert.equal(
    shapeGeo.doesShapeIntersectBox(rectShape, { minX: 240, minY: 240, maxX: 320, maxY: 300 }),
    false
  );

  // Diagonal arrow: box in far empty corner (110..140, 260..290) does NOT touch y=x segment
  assert.equal(
    shapeGeo.doesShapeIntersectBox(arrowShape, { minX: 110, minY: 260, maxX: 140, maxY: 290 }),
    false
  );

  // Diagonal arrow: box crossing center (180..220, 180..220) DOES select it
  assert.equal(
    shapeGeo.doesShapeIntersectBox(arrowShape, { minX: 180, minY: 180, maxX: 220, maxY: 220 }),
    true
  );
});

test('point hit-testing hits inside filled shapes and only near stroke on unfilled shapes', () => {
  const unfilledRect = {
    id: 'r1',
    type: 'rectangle',
    startX: 100,
    startY: 100,
    endX: 300,
    endY: 300,
    color: '#000',
    strokeWidth: 4,
    filled: false,
  };
  const filledRect = { ...unfilledRect, id: 'r2', filled: true };

  assert.equal(shapeGeo.isPointNearShape(200, 200, unfilledRect, 8), false);
  assert.equal(shapeGeo.isPointNearShape(102, 200, unfilledRect, 8), true);
  assert.equal(shapeGeo.isPointNearShape(200, 200, filledRect, 8), true);

  const unfilledCircle = {
    id: 'c1',
    type: 'circle',
    startX: 400,
    startY: 100,
    endX: 600,
    endY: 300,
    color: '#000',
    strokeWidth: 4,
    filled: false,
  };
  const filledCircle = { ...unfilledCircle, id: 'c2', filled: true };

  assert.equal(shapeGeo.isPointNearShape(500, 200, unfilledCircle, 8), false);
  assert.equal(shapeGeo.isPointNearShape(600, 200, unfilledCircle, 8), true);
  assert.equal(shapeGeo.isPointNearShape(500, 200, filledCircle, 8), true);
});

test('translateShapes and applyShapeResize update selected shape geometry cleanly', () => {
  const shapes = [
    { id: 's1', type: 'rectangle', startX: 10, startY: 20, endX: 110, endY: 120, color: '#111', strokeWidth: 4 },
    { id: 's2', type: 'arrow', startX: 50, startY: 50, endX: 150, endY: 80, color: '#222', strokeWidth: 2 },
  ];

  const moved = shapeGeo.translateShapes(shapes, new Set(['s1']), 30, -10);
  assert.equal(moved[0].startX, 40);
  assert.equal(moved[0].startY, 10);
  assert.equal(moved[0].endX, 140);
  assert.equal(moved[0].endY, 110);
  assert.equal(moved[1].startX, 50);

  const resized = shapeGeo.applyShapeResize(shapes[0], 'br', 25, 15);
  assert.equal(resized.startX, 10);
  assert.equal(resized.startY, 20);
  assert.equal(resized.endX, 135);
  assert.equal(resized.endY, 135);
});

test('getBoardContentBounds includes shapes and strokes even when there are no cards', () => {
  const bounds = shapeGeo.getBoardContentBounds(
    [],
    [{ id: 's1', type: 'rectangle', startX: 7200, startY: 7300, endX: 7600, endY: 7500, color: '#000', strokeWidth: 4 }],
    [{ id: 'st1', points: [{ x: 7100, y: 7250, pressure: 0.5 }, { x: 7150, y: 7280, pressure: 0.5 }], color: '#000', size: 6 }],
    () => ({ w: 200, h: 100 })
  );
  assert.deepEqual(bounds, {
    minX: 7097,
    minY: 7247,
    maxX: 7602,
    maxY: 7502,
  });
});

test('smart magnetic snap moves freely away from guides and aligns distant cards by edge or center', () => {
  const anchor = { x: 100, y: 100, w: 104, h: 96 };

  // Away from any alignment line: stays at exact free pixel coordinates (no 20px stepping)
  const freeMove = layout.resolveCardSnap({ x: 503, y: 247, w: 104, h: 96 }, [anchor], { threshold: 10 });
  assert.equal(freeMove.x, 503);
  assert.equal(freeMove.y, 247);
  assert.equal(freeMove.guides.length, 0);

  // Far horizontally (400px away), top edge within threshold -> aligns top edge and emits connecting guide
  const topAligned = layout.resolveCardSnap({ x: 503, y: 106, w: 104, h: 96 }, [anchor], { threshold: 10 });
  assert.equal(topAligned.x, 503);
  assert.equal(topAligned.y, 100);
  assert.equal(topAligned.guides.length, 1);
  assert.equal(topAligned.guides[0].y1, 100);
  assert.equal(topAligned.guides[0].y2, 100);

  // Different-width card near horizontal center (anchor centerX = 152, dragged centerX = 155 -> snaps x from 55 to 52)
  const centerAligned = layout.resolveCardSnap({ x: 55, y: 360, w: 200, h: 96 }, [anchor], { threshold: 10 });
  assert.equal(centerAligned.x, 52);
  assert.equal(centerAligned.y, 360);
  assert.equal(centerAligned.guides.length, 1);
});

test('smart magnetic snap aligns neighboring folders to standard Fences slot spacing', () => {
  const folderA = { x: 100, y: 100, w: layout.FOLDER_ICON_SIZE.w, h: layout.FOLDER_ICON_SIZE.h };
  // Standard right slot is 100 + 104 + 20 = 224
  const snapped = layout.resolveCardSnap(
    { x: 220, y: 104, w: layout.FOLDER_ICON_SIZE.w, h: layout.FOLDER_ICON_SIZE.h },
    [folderA],
    { threshold: 10 }
  );
  assert.equal(snapped.x, 224);
  assert.equal(snapped.y, 100);
});

test('new folders auto-place into a clean Fences icon grid instead of scattering', () => {
  const existing = [
    { id: 'f1', type: 'board', label: 'A', x: 3120, y: 3580, width: 104, height: 96 },
    { id: 'f2', type: 'board', label: 'B', x: 3244, y: 3580, width: 104, height: 96 },
  ];
  const added = layout.placeNewCanvasItems(
    [
      { id: 'f3', type: 'board', label: 'C', width: 104, height: 96 },
      { id: 'f4', type: 'board', label: 'D', width: 104, height: 96 },
      { id: 'f5', type: 'board', label: 'E', width: 104, height: 96 },
      { id: 'f6', type: 'board', label: 'F', width: 104, height: 96 },
      { id: 'f7', type: 'board', label: 'G', width: 104, height: 96 },
    ],
    existing
  );
  // First 4 fill row 0 (cols 2..5), 5th wraps cleanly to row 1 col 0
  assert.deepEqual(
    added.map(item => [item.x, item.y]),
    [
      [3368, 3580],
      [3492, 3580],
      [3616, 3580],
      [3740, 3580],
      [3120, 3696],
    ]
  );
});

test('arrangeItemsAsGrid tidies scattered folders in position, name, and count orders', () => {
  const scattered = [
    { id: 'f1', type: 'board', label: '素材网站', x: 3120, y: 3580, width: 104, height: 96 },
    { id: 'f2', type: 'board', label: '灵感收集', x: 3232.48, y: 3568.24, width: 104, height: 96 },
    { id: 'f3', type: 'board', label: '参考目录', x: 3600, y: 3580, width: 104, height: 96 },
    { id: 'f4', type: 'board', label: '归档项目', x: 3260, y: 3700, width: 104, height: 96 },
  ];

  const byPos = layout.arrangeItemsAsGrid(scattered, { sortBy: 'position', columns: 3 });
  assert.deepEqual(byPos, [
    { id: 'f1', x: 3120, y: 3568 },
    { id: 'f2', x: 3244, y: 3568 },
    { id: 'f3', x: 3368, y: 3568 },
    { id: 'f4', x: 3120, y: 3684 },
  ]);

  const counts = new Map([['f1', 3], ['f2', 14], ['f3', 2], ['f4', 4]]);
  const byCount = layout.arrangeItemsAsGrid(scattered, { sortBy: 'count', countsById: counts, columns: 4 });
  assert.deepEqual(byCount.map(entry => entry.id), ['f2', 'f4', 'f1', 'f3']);
  assert.deepEqual(byCount.map(entry => entry.x), [3120, 3244, 3368, 3492]);

  const byName = layout.arrangeItemsAsGrid(
    [
      { id: 'b', type: 'board', label: 'Beta', x: 100, y: 100, width: 104, height: 96 },
      { id: 'a', type: 'board', label: 'Alpha', x: 400, y: 200, width: 104, height: 96 },
    ],
    { sortBy: 'name' }
  );
  assert.deepEqual(byName.map(entry => entry.id), ['a', 'b']);
});

test('boardActions arrange_grid updates card positions cleanly', () => {
  const updated = [];
  const items = [
    { id: 'f1', type: 'board', label: 'B', value: '', x: 500, y: 200, width: 104, height: 96 },
    { id: 'f2', type: 'board', label: 'A', value: '', x: 100, y: 260, width: 104, height: 96 },
  ];
  const ctx = {
    addItem: () => {},
    deleteItem: () => {},
    updateItem: () => {},
    updateItems: (list) => updated.push(...list),
    getItems: () => items,
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => true,
    getCardSize: (item) => layout.getDefaultCardSize(item.type),
  };
  const res = boardActions.executeAction({ type: 'arrange_grid', cardIds: ['f1', 'f2'], sortBy: 'name' }, ctx);
  assert.equal(res.success, true);
  assert.deepEqual(updated, [
    { id: 'f2', updates: { x: 100, y: 200 } },
    { id: 'f1', updates: { x: 224, y: 200 } },
  ]);
});

test('drop target rect pre-filter skips DOM hit-tests outside cached target bounds', () => {
  const rects = [
    { left: 10, right: 180, top: 40, bottom: 72 },
    { left: 600, right: 704, top: 300, bottom: 396 },
  ];
  assert.equal(perfStore.isPointInAnyRect(10, 40, rects), true);
  assert.equal(perfStore.isPointInAnyRect(650, 350, rects), true);
  assert.equal(perfStore.isPointInAnyRect(350, 200, rects), false);
  assert.equal(perfStore.isPointInAnyRect(650, 350, []), false);
});

test('box selection includes collapsed frames, expanded frame headers, and fully selected frames without hijacking partial interior selection', () => {
  const expandedFrame = {
    id: 'frame-exp',
    title: '专题画板',
    x: 982,
    y: 950,
    width: 436,
    height: 368,
    cardIds: ['c1', 'c2', 'c3'],
  };
  const expandedBounds = { x: 982, y: 950, w: 436, h: 368 };

  const collapsedFrame = {
    id: 'frame-col',
    title: '已折叠分组',
    x: 1600,
    y: 950,
    width: 420,
    height: 300,
    cardIds: ['h1', 'h2'],
    collapsed: true,
  };
  const collapsedBounds = { x: 1600, y: 950, w: 420, h: 300 };

  const frameRects = [
    { frame: expandedFrame, bounds: expandedBounds },
    { frame: collapsedFrame, bounds: collapsedBounds },
  ];
  const hiddenIds = new Set(['h1', 'h2']);

  // 1. Marquee crossing collapsed frame pill selects it even though its cards are hidden
  const hitCollapsed = frames.getBoxSelectedFramesAndCards(
    frameRects,
    { minX: 1580, minY: 940, maxX: 1750, maxY: 1000 },
    new Set(),
    hiddenIds
  );
  assert.deepEqual(Array.from(hitCollapsed.frameIds), ['frame-col']);
  assert.deepEqual(Array.from(hitCollapsed.cardIds), []);

  // 2. Marquee hitting expanded frame header selects the frame and all its visible cards
  const hitHeader = frames.getBoxSelectedFramesAndCards(
    frameRects,
    { minX: 970, minY: 945, maxX: 1120, maxY: 990 },
    new Set(['c1']),
    hiddenIds
  );
  assert.deepEqual(Array.from(hitHeader.frameIds), ['frame-exp']);
  assert.deepEqual(Array.from(hitHeader.cardIds).sort(), ['c1', 'c2', 'c3']);

  // 3. Marquee strictly inside expanded frame body touching only 1 of 3 cards keeps partial selection
  const partialInterior = frames.getBoxSelectedFramesAndCards(
    frameRects,
    { minX: 1000, minY: 1050, maxX: 1150, maxY: 1180 },
    new Set(['c1']),
    hiddenIds
  );
  assert.deepEqual(Array.from(partialInterior.frameIds), []);
  assert.deepEqual(Array.from(partialInterior.cardIds), ['c1']);

  // 4. Marquee below header that hits all visible cards of expanded frame still includes the frame
  const allVisible = frames.getBoxSelectedFramesAndCards(
    frameRects,
    { minX: 1000, minY: 1010, maxX: 1400, maxY: 1300 },
    new Set(['c1', 'c2', 'c3']),
    hiddenIds
  );
  assert.deepEqual(Array.from(allVisible.frameIds), ['frame-exp']);
  assert.deepEqual(Array.from(allVisible.cardIds).sort(), ['c1', 'c2', 'c3']);
});

test('collectMovedCardIds includes collapsed frame members and collapsed mindmap descendants', () => {
  const items = [
    { id: 'free', type: 'text', label: 'Note', value: '', x: 100, y: 100 },
    { id: 'col-a', type: 'text', label: 'Hidden A', value: '', x: 200, y: 200 },
    { id: 'col-b', type: 'text', label: 'Hidden B', value: '', x: 300, y: 200 },
    { id: 'mm-root', type: 'mindmap', label: '', value: 'Root', x: 500, y: 500 },
    { id: 'mm-branch', type: 'mindmap', parentId: 'mm-root', mindmapCollapsed: true, label: '', value: 'Branch', x: 720, y: 500 },
    { id: 'mm-hidden-child', type: 'mindmap', parentId: 'mm-branch', label: '', value: 'Hidden Child', x: 940, y: 500 },
    { id: 'untouched', type: 'text', label: 'Other', value: '', x: 1200, y: 1200 },
  ];
  const boardFrames = [
    { id: 'f-col', title: 'Collapsed', x: 182, y: 150, width: 300, height: 180, cardIds: ['col-a', 'col-b'], collapsed: true },
    { id: 'f-mm', title: 'Mindmap', x: 482, y: 450, width: 640, height: 160, cardIds: ['mm-root', 'mm-branch', 'mm-hidden-child'] },
  ];

  const moved = frames.collectMovedCardIds(
    items,
    ['free', 'mm-root', 'mm-branch'],
    boardFrames,
    new Set(['f-col', 'f-mm'])
  );
  assert.deepEqual(
    Array.from(moved).sort(),
    ['col-a', 'col-b', 'free', 'mm-branch', 'mm-hidden-child', 'mm-root']
  );

  const synced = frames.syncCanvasFramesAfterItemMove(
    boardFrames,
    items.map(item => moved.has(item.id) ? { ...item, x: (item.x ?? 0) + 120, y: (item.y ?? 0) + 80 } : item),
    moved
  );
  assert.equal(synced[0].x, 302);
  assert.equal(synced[0].y, 230);
});

test('collectFullyMovedFrameIds and publishGroupDragDelta synchronize grouped frames during multi-drag', () => {
  const boardFrames = [
    { id: 'f-exp', title: 'Expanded', x: 0, y: 0, width: 300, height: 200, cardIds: ['a', 'b'] },
    { id: 'f-partial', title: 'Partial', x: 0, y: 0, width: 300, height: 200, cardIds: ['c', 'd'] },
    { id: 'f-col', title: 'Collapsed', x: 0, y: 0, width: 300, height: 200, cardIds: ['e'], collapsed: true },
  ];
  const hidden = new Set(['e']);
  const following = frames.collectFullyMovedFrameIds(
    boardFrames,
    new Set(['a', 'b', 'c']),
    new Set(['f-col']),
    hidden
  );
  assert.deepEqual(Array.from(following).sort(), ['f-col', 'f-exp']);

  const received = [];
  const unsub1 = perfStore.subscribeFrameDragFollower('f-exp', (dx, dy) => received.push(['f-exp', dx, dy]));
  const unsub2 = perfStore.subscribeFrameDragFollower('f-col', (dx, dy) => received.push(['f-col', dx, dy]));
  try {
    perfStore.publishGroupDragDelta('f-exp', new Set(['a', 'b']), 40, -20, following);
    assert.deepEqual(received, [['f-col', 40, -20]]);
  } finally {
    unsub1();
    unsub2();
  }
});

test('shouldAutoOpenBrushSettings prevents brush panel from popping up on box selection or mixed selections', () => {
  assert.equal(camera.shouldAutoOpenBrushSettings('box-select', { cardCount: 30, frameCount: 2, drawingCount: 1 }), false);
  assert.equal(camera.shouldAutoOpenBrushSettings('box-select', { cardCount: 0, frameCount: 0, drawingCount: 3 }), false);
  assert.equal(camera.shouldAutoOpenBrushSettings('click-drawing', { cardCount: 2, frameCount: 0, drawingCount: 1 }), false);
  assert.equal(camera.shouldAutoOpenBrushSettings('click-drawing', { cardCount: 0, frameCount: 1, drawingCount: 1 }), false);
  assert.equal(camera.shouldAutoOpenBrushSettings('click-drawing', { cardCount: 0, frameCount: 0, drawingCount: 1 }), true);
  assert.equal(camera.shouldAutoOpenBrushSettings('paste', { cardCount: 1, frameCount: 0, drawingCount: 1 }), false);
  assert.equal(camera.shouldAutoOpenBrushSettings('paste', { cardCount: 0, frameCount: 0, drawingCount: 2 }), true);
});
