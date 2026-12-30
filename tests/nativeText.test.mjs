import assert from 'node:assert/strict';
import test from 'node:test';
import { executeAction } from '../store/boardActions.ts';
import { normalizeProjectData, normalizeSecretItem } from '../types.ts';
import { INITIAL_DATA, SHOWCASE_DEMO_PROJECT } from '../constants.ts';

test('text placement keeps its width and position, without a note title', () => {
  let item;
  executeAction(
    { type: 'create_card', cardType: 'caption', width: 172, position: { x: 620, y: 420 } },
    {
      getViewportCenter: () => ({ x: 0, y: 0 }),
      getSnapMode: () => false,
      addItem: i => { item = i; },
      deleteItem: () => {},
      updateItem: () => {},
      getItems: () => [],
    }
  );
  assert.deepEqual(
    [item.type, item.x, item.y, item.width, item.label, item.isNew],
    ['caption', 620, 420, 172, '', true]
  );
});

test('plain text style survives JSON and normalization independently of notes', () => {
  const t = {
    id: 'abc',
    type: 'caption',
    label: '',
    value: '山野来信\n第二行',
    fontSize: 52,
    textBold: false,
    textAlign: 'center',
    textTone: 'teal',
  };
  assert.deepEqual(normalizeSecretItem(JSON.parse(JSON.stringify(t))), t);
  assert.equal(normalizeSecretItem({ ...t, fontSize: -3 }).fontSize, 32);
  assert.equal(normalizeSecretItem({ ...t, type: 'text' }).type, 'text');
});

test('default initial workspace uses only the clean showcase demo with native caption text', () => {
  assert.equal(INITIAL_DATA.length, 1);
  assert.equal(INITIAL_DATA[0].id, SHOWCASE_DEMO_PROJECT.id);
  const [project] = normalizeProjectData([structuredClone(SHOWCASE_DEMO_PROJECT)]);
  const home = project.groups[0];
  assert.equal(home.items.some(i => i.type === 'caption' && i.value === '超级画板'), true);
  assert.equal(home.items.filter(i => i.type === 'link').every(i => i.compactLink === true), true);
  assert.equal(home.strokes?.length ?? 0, 1);
  assert.equal(home.shapes?.length ?? 0, 0);
  assert.equal(project.groups.flatMap(g => g.shapes ?? []).length, 2);
  for (const g of project.groups) {
    const pictures = g.items.filter(i => i.type === 'image');
    assert.equal(pictures.length, g.name === '图库与书签墙' ? 2 : 0);
    assert.ok(pictures.every(i => i.value.startsWith('/demo/')));
  }
});
