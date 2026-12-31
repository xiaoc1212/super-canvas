import assert from 'node:assert/strict';
import test from 'node:test';
import { executeAction } from '../store/boardActions.ts';
import {
  DRAG_THRESHOLD_PX,
  CREATION_TOOLS,
  beginButtonPress,
  advancePlacementMove,
  resolveButtonRelease,
  toggleStampPlacement,
  shouldShowGhostArrow,
  shouldShowGhostPreview,
  shouldKeepStampAfterCommit,
  isPointInCanvasDropArea,
  computePlacementGeometry,
  computeGhostScreenBox,
} from '../components/canvas/placementUtils.ts';

test('creation tools include caption and all 7 card types in one unified list', () => {
  assert.deepEqual(
    CREATION_TOOLS.map(t => t.type),
    ['caption', 'text', 'todo', 'board', 'image', 'link', 'mindmap', 'password']
  );
});

test('pressing a dock button starts in pending without flashing ghost or arrow', () => {
  const pending = beginButtonPress(null, 'text', { x: 400, y: 800 });
  assert.equal(pending.phase, 'pending');
  assert.equal(shouldShowGhostPreview(pending, false), false);
  assert.equal(shouldShowGhostArrow(pending), false);

  // Small jitter within threshold stays pending
  const nudged = advancePlacementMove(pending, { x: 403, y: 797 }, false);
  assert.equal(nudged.phase, 'pending');
  assert.equal(shouldShowGhostPreview(nudged, false), false);
});

test('clicking a dock button enters stamp mode with ghost preview and no arrow, clicking again cancels', () => {
  const pending = beginButtonPress(null, 'todo', { x: 400, y: 800 });
  const entered = resolveButtonRelease(pending, { x: 402, y: 799 }, false);
  assert.equal(entered.action, 'enter-stamp');
  assert.equal(entered.nextState?.phase, 'stamp');
  assert.equal(entered.nextState?.type, 'todo');
  assert.equal(entered.nextState?.origin, null);
  assert.equal(shouldShowGhostArrow(entered.nextState), false);

  // Ghost stays hidden while cursor is still over toolbar (inCanvas: false)
  assert.equal(shouldShowGhostPreview(entered.nextState, false), false);

  // Moving into canvas shows ghost preview without arrow
  const inCanvas = advancePlacementMove(entered.nextState, { x: 420, y: 400 }, true);
  assert.equal(shouldShowGhostPreview(inCanvas, false), true);
  assert.equal(shouldShowGhostPreview(inCanvas, true), false);
  assert.equal(shouldShowGhostArrow(inCanvas), false);

  // Clicking the same button again toggles stamp mode off
  const rePress = beginButtonPress(inCanvas, 'todo', { x: 400, y: 800 });
  const toggledOff = resolveButtonRelease(rePress, { x: 400, y: 800 }, false);
  assert.equal(toggledOff.action, 'toggle-off');
  assert.equal(toggledOff.nextState, null);
});

test('clicking another dock button while in stamp mode switches directly to the new type', () => {
  const stampText = toggleStampPlacement(null, 'text', { x: 300, y: 300 }, true);
  const pressCaption = beginButtonPress(stampText, 'caption', { x: 200, y: 800 });
  const switched = resolveButtonRelease(pressCaption, { x: 201, y: 800 }, false);
  assert.equal(switched.action, 'enter-stamp');
  assert.equal(switched.nextState?.phase, 'stamp');
  assert.equal(switched.nextState?.type, 'caption');
});

test('dragging past threshold enters dragging mode with both ghost and Bezier arrow, with zero dead zone', () => {
  const pending = beginButtonPress(null, 'caption', { x: 400, y: 800 });
  // Move just past DRAG_THRESHOLD_PX (e.g., 15px — previously inside the 12-24px dead zone!)
  const dragging = advancePlacementMove(pending, { x: 400, y: 800 - (DRAG_THRESHOLD_PX + 9) }, true);
  assert.equal(dragging.phase, 'dragging');
  assert.equal(shouldShowGhostPreview(dragging, false), true);
  assert.equal(shouldShowGhostArrow(dragging), true);

  // Dropping inside canvas commits creation
  const dropped = resolveButtonRelease(dragging, { x: 400, y: 500 }, true);
  assert.equal(dropped.action, 'drop');
  assert.equal(dropped.nextState, null);

  // Dropping outside canvas or over toolbar cancels cleanly
  const cancelled = resolveButtonRelease(dragging, { x: 400, y: 805 }, false);
  assert.equal(cancelled.action, 'cancel-drag');
  assert.equal(cancelled.nextState, null);
});

test('fast flick release past drag threshold without intermediate move still drops cleanly', () => {
  const pending = beginButtonPress(null, 'board', { x: 400, y: 800 });
  const dropped = resolveButtonRelease(pending, { x: 400, y: 500 }, true);
  assert.equal(dropped.action, 'drop');
  assert.equal(dropped.nextState, null);
});

test('shortcut T toggles caption stamp placement cleanly', () => {
  const on = toggleStampPlacement(null, 'caption', { x: 520, y: 310 }, true);
  assert.equal(on?.phase, 'stamp');
  assert.equal(on?.type, 'caption');
  assert.equal(shouldShowGhostPreview(on, false), true);
  assert.equal(shouldShowGhostArrow(on), false);

  const off = toggleStampPlacement(on, 'caption', { x: 520, y: 310 }, true);
  assert.equal(off, null);
});

test('Shift keeps stamp active for the 7 card types, while caption always exits to edit immediately', () => {
  for (const type of ['text', 'todo', 'board', 'image', 'link', 'mindmap', 'password']) {
    assert.equal(shouldKeepStampAfterCommit(type, true), true);
    assert.equal(shouldKeepStampAfterCommit(type, false), false);
  }
  assert.equal(shouldKeepStampAfterCommit('caption', true), false);
  assert.equal(shouldKeepStampAfterCommit('caption', false), false);
});

test('isPointInCanvasDropArea rejects chrome overlays and out-of-bounds pointers', () => {
  const rect = { left: 260, top: 60, right: 1260, bottom: 860 };
  assert.equal(isPointInCanvasDropArea({ x: 500, y: 400 }, rect, false), true);
  assert.equal(isPointInCanvasDropArea({ x: 500, y: 400 }, rect, true), false);
  assert.equal(isPointInCanvasDropArea({ x: 100, y: 400 }, rect, false), false);
  assert.equal(isPointInCanvasDropArea({ x: 500, y: 900 }, rect, false), false);
});

test('card placement geometry and ghost screen box align with zero jump across zoom and snap', () => {
  const containerRect = { left: 240, top: 56, right: 1440, bottom: 900 };
  const cameraX = -3200;
  const cameraY = -3100;
  const scale = 0.5;
  const pointer = { x: 840, y: 456 };
  const canvasPoint = {
    x: (pointer.x - containerRect.left - cameraX) / scale,
    y: (pointer.y - containerRect.top - cameraY) / scale,
  };

  const geo = computePlacementGeometry({ type: 'text', canvasPoint, snapMode: true });
  const box = computeGhostScreenBox({
    type: 'text',
    pointer,
    inCanvas: true,
    containerRect,
    cameraX,
    cameraY,
    scale,
    snapMode: true,
  });

  assert.equal(box.left, containerRect.left + cameraX + geo.x * scale);
  assert.equal(box.top, containerRect.top + cameraY + geo.y * scale);
  assert.equal(box.width, geo.width);
  assert.equal(box.height, geo.height);
});

test('caption placement aligns left-middle with cursor and supports horizontal drag-to-set-width', () => {
  // Single click: left at cursor x, vertically centered on cursor y (52px tall -> y - 26)
  const clickGeo = computePlacementGeometry({
    type: 'caption',
    canvasPoint: { x: 7000, y: 7200 },
    snapMode: false,
  });
  assert.deepEqual(clickGeo, { x: 7000, y: 7174, width: 320, height: 52 });

  // Horizontal drag right by 180 canvas px at scale 1
  const dragRight = computePlacementGeometry({
    type: 'caption',
    canvasPoint: { x: 7180, y: 7210 },
    captionDragStartCanvas: { x: 7000, y: 7200 },
    snapMode: false,
    scale: 1,
  });
  assert.deepEqual(dragRight, { x: 7000, y: 7174, width: 180, height: 52 });

  // Horizontal drag left clamps minimum width to 64
  const dragShort = computePlacementGeometry({
    type: 'caption',
    canvasPoint: { x: 6970, y: 7200 },
    captionDragStartCanvas: { x: 7000, y: 7200 },
    snapMode: false,
    scale: 1,
  });
  assert.deepEqual(dragShort, { x: 6970, y: 7174, width: 64, height: 52 });
});

test('create_card supports autoEdit: false for Shift continuous stamping without forcing edit focus', () => {
  const created = [];
  const ctx = {
    addItem: item => created.push(item),
    deleteItem: () => {},
    updateItem: () => {},
    getItems: () => [],
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => false,
    getCardSize: () => ({ w: 300, h: 180 }),
  };

  executeAction({ type: 'create_card', cardType: 'text', position: { x: 7100, y: 7200 }, autoEdit: false }, ctx);
  executeAction({ type: 'create_card', cardType: 'text', position: { x: 7450, y: 7200 } }, ctx);

  assert.equal(created[0].isNew, false);
  assert.equal(created[1].isNew, true);
});
