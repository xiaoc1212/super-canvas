import assert from 'node:assert/strict';
import test from 'node:test';

const { getDragMark, getDragState, resetDragState, setDragState } = await import('../components/sidebar/sidebarDragStore.ts');

test('only the dragged row and the current drop target are marked', () => {
  setDragState({ dragId: 'a', dragKind: 'group' });
  assert.equal(getDragMark('a'), 'dragging');
  assert.equal(getDragMark('b'), null);
  setDragState({ targetId: 'b', position: 'before' });
  assert.deepEqual([getDragMark('a'), getDragMark('b'), getDragMark('c')], ['dragging', 'before', null]);
  setDragState({ targetId: 'a', position: 'child' });
  assert.equal(getDragMark('a'), 'dragging', 'a row is never its own drop target');
});

test('finishing a drag clears every mark', () => {
  setDragState({ dragId: 'a', targetId: 'b', position: 'child', sourceGroupId: 'g' });
  resetDragState();
  assert.deepEqual([getDragMark('a'), getDragMark('b')], [null, null]);
  assert.equal(getDragState().sourceGroupId, null);
});
