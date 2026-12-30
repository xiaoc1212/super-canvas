import assert from 'node:assert/strict';
import test from 'node:test';

const { applyWheel, clampZoom, MAX_ZOOM, MIN_ZOOM } = await import('../components/sidebar/sidebarZoom.ts');

test('one wheel notch changes the size by one step, scrolling up enlarges', () => {
  assert.deepEqual(applyWheel(1, 0, -100), { zoom: 1.1, pending: 0 });
  assert.deepEqual(applyWheel(1, 0, 120), { zoom: 0.9, pending: 0 });
});

test('small touchpad movements add up, and changing direction starts over', () => {
  const first = applyWheel(1, 0, -30);
  assert.deepEqual(first, { zoom: 1, pending: -30 });
  assert.equal(applyWheel(1, first.pending, -30).zoom, 1.1);
  assert.deepEqual(applyWheel(1, first.pending, 30), { zoom: 1, pending: 30 });
});

test('the size stays within its limits and survives a broken stored value', () => {
  assert.equal(applyWheel(MAX_ZOOM, 0, -100).zoom, MAX_ZOOM);
  assert.equal(applyWheel(MIN_ZOOM, 0, 100).zoom, MIN_ZOOM);
  assert.equal(clampZoom(Number('abc')), 1);
  assert.equal(clampZoom(50), MAX_ZOOM);
});
