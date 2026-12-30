import assert from 'node:assert/strict';
import test from 'node:test';

const { prepareProjectForImport, prepareGroupsForAppend } = await import('../store/projectImport.ts');
const { executeAction } = await import('../store/boardActions.ts');
const { sidebarTodoListId } = await import('../types.ts');

test('prepareProjectForImport appends cleanly without mutating or colliding with existing projects', () => {
  const existing = [
    {
      id: 'proj-existing',
      name: '已有项目',
      icon: 'Box',
      groups: [
        {
          id: 'grp-existing',
          name: '已有画板',
          items: [{ id: 'card-1', type: 'text', label: '保留', value: '不可覆盖', x: 7000, y: 7000 }],
        },
      ],
    },
  ];
  const snapshotBefore = JSON.stringify(existing);

  const incoming = {
    id: 'proj-existing', // 故意撞 ID，验证不会覆盖已有项目
    name: '演示示例',
    icon: 'Palette',
    groups: [
      {
        id: 'grp-existing', // 故意撞 group ID，验证自动重映射
        name: '总台',
        favorite: true,
        items: [
          { id: 'c-note', type: 'text', label: '简报', value: '正文', x: 7000, y: 7000, width: 320, height: 220 },
          { id: 'board-sub', type: 'board', label: '图片收藏', value: '', linkedGroupId: 'grp-sub', x: 7400, y: 7000, width: 104, height: 96 },
        ],
        canvasFrames: [
          { id: 'fr-1', title: '分组', x: 6982, y: 6950, width: 356, height: 288, cardIds: ['c-note'] },
        ],
        strokes: [
          { id: 'st-1', color: '#E05A2B', size: 4, tool: 'pen', layer: 'front', points: [{ x: 7000, y: 7000, pressure: 0.5 }, { x: 7100, y: 7040, pressure: 0.5 }] },
        ],
        shapes: [
          { id: 'sh-1', type: 'arrow', startX: 7340, startY: 7100, endX: 7400, endY: 7100, color: '#4F55F1', strokeWidth: 2, layer: 'front' },
        ],
      },
      {
        id: 'grp-sub',
        name: '图片收藏',
        parentId: 'grp-existing',
        color: '#F97316',
        groupType: 'project',
        items: [],
      },
      {
        id: 'grp-todo',
        name: '确认规范',
        parentId: 'grp-existing',
        groupType: 'todo',
        checked: true,
        items: [],
      },
    ],
  };

  let seq = 0;
  const prepared = prepareProjectForImport(existing, incoming, () => `gen-${++seq}`);

  // 既有数据绝对不被改动
  assert.equal(JSON.stringify(existing), snapshotBefore);
  // 冲突的项目 ID 与分组 ID 必须重新生成且保持引用一致
  assert.notEqual(prepared.id, 'proj-existing');
  const root = prepared.groups.find(g => g.name === '总台');
  const sub = prepared.groups.find(g => g.name === '图片收藏');
  const todo = prepared.groups.find(g => g.name === '确认规范');
  assert.ok(root && sub && todo);
  assert.notEqual(root.id, 'grp-existing');
  assert.equal(sub.parentId, root.id);
  assert.equal(sub.color, '#F97316');
  assert.equal(todo.parentId, root.id);
  assert.equal(todo.groupType, 'todo');
  assert.equal(root.favorite, true);
  assert.equal(root.canvasFrames?.length, 1);
  assert.equal(root.strokes?.length, 1);
  assert.equal(root.shapes?.length, 1);
  // 子文件夹入口卡片与侧栏待办卡片均保留正确引用
  const boardCard = root.items.find(i => i.type === 'board');
  assert.equal(boardCard?.linkedGroupId, sub.id);
  const sidebarTodo = root.items.find(i => i.id === sidebarTodoListId(root.id));
  assert.ok(sidebarTodo?.sidebarTodoList);
});

test('boardActions supports import_project, set_board_frames, and set_board_drawings', () => {
  const importedCalls = [];
  const groupPatches = [];

  const ctx = {
    activeBoardId: 'board-1',
    addItem: () => {},
    deleteItem: () => {},
    updateItem: () => {},
    getItems: () => [],
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => true,
    getCardSize: () => ({ w: 280, h: 180 }),
    updateGroupProps: (groupId, props) => groupPatches.push({ groupId, props }),
    importProject: (project, options) => {
      importedCalls.push({ project, options });
      return { projectId: 'proj-new', boardId: 'board-root' };
    },
  };

  const importRes = executeAction(
    {
      type: 'import_project',
      project: { id: 'p1', name: '演示项目', icon: 'Palette', groups: [{ id: 'g1', name: '主页', items: [] }] },
      openAfterImport: true,
    },
    ctx
  );
  assert.equal(importRes.success, true);
  assert.deepEqual(importRes.createdIds, ['proj-new', 'board-root']);
  assert.equal(importedCalls.length, 1);
  assert.equal(importedCalls[0].options.open, true);

  const frameRes = executeAction(
    {
      type: 'set_board_frames',
      frames: [{ id: 'f1', title: '视觉组', x: 7000, y: 7000, width: 400, height: 300, cardIds: ['a', 'b'] }],
    },
    ctx
  );
  assert.equal(frameRes.success, true);
  assert.equal(groupPatches[0].groupId, 'board-1');
  assert.equal(groupPatches[0].props.canvasFrames.length, 1);

  const drawRes = executeAction(
    {
      type: 'set_board_drawings',
      boardId: 'board-custom',
      strokes: [{ id: 's1', color: '#4F55F1', size: 4, points: [{ x: 1, y: 2, pressure: 0.5 }] }],
      shapes: [{ id: 'sh1', type: 'rectangle', startX: 0, startY: 0, endX: 100, endY: 100, color: '#64748b', strokeWidth: 2 }],
    },
    ctx
  );
  assert.equal(drawRes.success, true);
  assert.equal(groupPatches[1].groupId, 'board-custom');
  assert.equal(groupPatches[1].props.strokes.length, 1);
  assert.equal(groupPatches[1].props.shapes.length, 1);
});

test('prepareGroupsForAppend appends new root boards and subfolders without touching existing boards', () => {
  const existingProjects = [
    {
      id: 'proj-demo',
      name: '演示空间',
      icon: 'Palette',
      groups: [
        {
          id: 'grp-keep',
          name: '品牌视觉设计总台',
          items: [{ id: 'c-keep', type: 'text', label: '保留', value: '原有内容', x: 7000, y: 7000 }],
        },
      ],
    },
  ];
  const before = JSON.stringify(existingProjects);

  const incomingGroups = [
    {
      id: 'grp-keep', // 故意撞 ID，确保自动避开
      name: '认识超级画板',
      items: [
        { id: 'n1', type: 'text', label: '介绍', value: '正文', x: 7000, y: 7000, width: 320, height: 180 },
        { id: 'b1', type: 'board', label: '子展厅', value: '', linkedGroupId: 'grp-child', x: 7400, y: 7000, width: 104, height: 96 },
      ],
    },
    {
      id: 'grp-child',
      name: '子展厅',
      parentId: 'grp-keep',
      color: '#6366F1',
      groupType: 'project',
      items: [],
    },
  ];

  let seq = 0;
  const { groups: appended, rootBoardId } = prepareGroupsForAppend(existingProjects, incomingGroups, () => `app-${++seq}`);

  assert.equal(JSON.stringify(existingProjects), before);
  assert.equal(appended.length, 2);
  assert.notEqual(appended[0].id, 'grp-keep');
  assert.equal(rootBoardId, appended[0].id);
  assert.equal(appended[1].parentId, appended[0].id);
  assert.equal(appended[0].items.find(i => i.type === 'board')?.linkedGroupId, appended[1].id);
});

test('boardActions supports append_boards on an existing project', () => {
  const calls = [];
  const ctx = {
    addItem: () => {},
    deleteItem: () => {},
    updateItem: () => {},
    getItems: () => [],
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => true,
    getCardSize: () => ({ w: 280, h: 180 }),
    appendBoards: (groups, options) => {
      calls.push({ groups, options });
      return { projectId: 'proj-demo', boardId: 'grp-new-root', addedCount: groups.length };
    },
  };

  const res = executeAction(
    {
      type: 'append_boards',
      projectId: 'proj-demo',
      groups: [{ id: 'g-new', name: '认识超级画板', items: [] }],
      openAfterAppend: true,
    },
    ctx
  );

  assert.equal(res.success, true);
  assert.deepEqual(res.createdIds, ['grp-new-root']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.projectId, 'proj-demo');
  assert.equal(calls[0].options.open, true);
});
