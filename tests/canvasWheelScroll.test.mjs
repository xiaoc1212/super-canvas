import assert from 'node:assert/strict';
import test from 'node:test';

const canvasUtils = await import('../components/canvas/canvasUtils.ts');

function makeNode(props = {}) {
  return {
    scrollHeight: 200,
    clientHeight: 200,
    scrollWidth: 300,
    clientWidth: 300,
    parentElement: null,
    overflowY: 'visible',
    overflowX: 'visible',
    selectors: new Set(),
    matches(selector) {
      return selector.split(',').some(part => this.selectors.has(part.trim()));
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    ...props,
  };
}

const getOverflow = el => ({ overflowX: el.overflowX, overflowY: el.overflowY });

test('scrollable note card in read mode consumes wheel instead of zooming canvas', () => {
  const canvas = makeNode({ overflowY: 'clip' });
  const scrollBox = makeNode({ parentElement: canvas, overflowY: 'auto', scrollHeight: 520, clientHeight: 260 });
  const paragraph = makeNode({ parentElement: scrollBox });

  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(paragraph, canvas, { deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: false }, getOverflow),
    true
  );
  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(paragraph, canvas, { deltaX: 0, deltaY: -100, ctrlKey: false, metaKey: false }, getOverflow),
    true
  );
});

test('non-overflowing short note card still zooms the canvas', () => {
  const canvas = makeNode({ overflowY: 'clip' });
  const scrollBox = makeNode({ parentElement: canvas, overflowY: 'auto', scrollHeight: 160, clientHeight: 160 });
  const paragraph = makeNode({ parentElement: scrollBox });

  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(paragraph, canvas, { deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: false }, getOverflow),
    false
  );
});

test('ctrl/meta + wheel (pinch zoom) overrides card scroll and zooms canvas', () => {
  const canvas = makeNode({ overflowY: 'clip' });
  const scrollBox = makeNode({ parentElement: canvas, overflowY: 'auto', scrollHeight: 600, clientHeight: 200 });
  const paragraph = makeNode({ parentElement: scrollBox });

  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(paragraph, canvas, { deltaX: 0, deltaY: 100, ctrlKey: true, metaKey: false }, getOverflow),
    false
  );
  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(paragraph, canvas, { deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: true }, getOverflow),
    false
  );
});

test('editing card and dropdown menus inside canvas never trigger canvas zoom', () => {
  const canvas = makeNode();
  const editingCard = makeNode({ parentElement: canvas, selectors: new Set(['[data-editing-card="true"]']) });
  const editorInner = makeNode({ parentElement: editingCard });

  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(editorInner, canvas, { deltaX: 0, deltaY: 80, ctrlKey: false, metaKey: false }, getOverflow),
    true
  );

  const dropdown = makeNode({ parentElement: canvas, selectors: new Set(['[role="menu"]']) });
  const menuItem = makeNode({ parentElement: dropdown });
  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(menuItem, canvas, { deltaX: 0, deltaY: 80, ctrlKey: false, metaKey: false }, getOverflow),
    true
  );
});

test('horizontally scrollable code block consumes horizontal wheel without blocking vertical zoom when not vertically scrollable', () => {
  const canvas = makeNode();
  const pre = makeNode({ parentElement: canvas, overflowX: 'auto', overflowY: 'hidden', scrollWidth: 800, clientWidth: 320, scrollHeight: 120, clientHeight: 120 });

  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(pre, canvas, { deltaX: 60, deltaY: 0, ctrlKey: false, metaKey: false }, getOverflow),
    true
  );
  assert.equal(
    canvasUtils.shouldLetWheelScrollContent(pre, canvas, { deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: false }, getOverflow),
    false
  );
});
