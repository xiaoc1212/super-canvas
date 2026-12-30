import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLinkPreviewStore } = require('../electron/linkPreview.cjs');
const selection = await import('../components/sidebar/sidebarSelection.ts');

const { groupKey: g, itemKey: i } = selection;
const project = {
  id: 'p', name: 'P', icon: 'Box', groups: [
    { id: 'a', name: 'A', items: [{ id: '1' }, { id: '2' }] },
    { id: 'b', name: 'B', parentId: 'a', items: [{ id: '3' }] },
    { id: 'c', name: 'C', items: [{ id: '4' }] },
  ],
};
const rows = [g('a'), g('b'), i('b', '3'), i('a', '1'), i('a', '2'), g('c'), i('c', '4')];
const picked = () => rows.filter(key => selection.getRowState(key) === 'selected');

test('a plain click highlights one row, Ctrl adds or removes, Shift selects the range', () => {
  selection.activateRow(g('b'));
  assert.equal(selection.getRowState(g('b')), 'active');
  selection.toggleRow(i('a', '2'));
  assert.deepEqual(picked(), [g('b'), i('a', '2')], 'the current row joins the first Ctrl selection');
  selection.toggleRow(g('b'));
  assert.deepEqual(picked(), [i('a', '2')]);
  selection.activateRow(g('b'));
  selection.extendSelection(i('a', '1'), rows);
  assert.deepEqual(picked(), [g('b'), i('b', '3'), i('a', '1')]);
  selection.extendSelection(g('a'), rows);
  assert.deepEqual(picked(), [g('a'), g('b')], 'Shift keeps the same starting point');
  selection.toggleRow(g('c'));
  selection.extendSelection(i('c', '4'), rows, true);
  assert.deepEqual(picked(), [g('a'), g('b'), g('c'), i('c', '4')], 'Ctrl+Shift keeps the earlier rows');
  selection.clearSelection();
  assert.deepEqual(picked(), []);
  assert.equal(selection.getRowState(g('b')), 'active');
});

test('the current row survives a board change only when it belongs to that board', () => {
  selection.activateRow(i('b', '3'));
  assert.equal(selection.isActiveWithin('b'), true);
  assert.equal(selection.isActiveWithin('a'), false);
  selection.activateRow(null);
  assert.equal(selection.isActiveWithin('b'), false);
});

test('contents of a selected folder are not handled twice, and folders cannot move into themselves', () => {
  const targets = selection.resolveSelection(project, [g('a'), g('b'), i('b', '3'), i('c', '4'), i('c', 'gone')]);
  assert.deepEqual(targets, { groupIds: ['a'], items: [{ groupId: 'c', itemId: '4' }] });
  assert.equal(selection.canMoveInto(project, targets, 'b'), false);
  assert.equal(selection.canMoveInto(project, targets, 'a'), false);
  assert.equal(selection.canMoveInto(project, targets, 'c'), true);
  assert.equal(selection.canMoveInto(project, targets, 'missing'), false);
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
async function withStore(run) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-preview-'));
  const calls = { meta: [], image: [], capture: [] };
  const clock = { time: 0 };
  const replies = { meta: () => ({ ok: true, title: 'T', thumbnailUrl: 'https://x.com/a.png' }), image: () => PNG, capture: () => null };
  const create = () => createLinkPreviewStore({
    dataDir,
    now: () => clock.time,
    fetchMetadata: async url => { calls.meta.push(url); return replies.meta(url); },
    fetchImage: async url => { calls.image.push(url); return replies.image(url); },
    capturePage: async url => { calls.capture.push(url); return replies.capture(url); },
  });
  try {
    await run({ create, calls, replies, clock, dataDir });
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

test('a preview and its image are fetched once and survive a restart', () => withStore(async ({ create, calls }) => {
  const store = create();
  const [first, second] = await Promise.all([store.getPreview('https://x.com'), store.getPreview('https://x.com')]);
  assert.deepEqual(first, second);
  const asset = await store.getImage('https://x.com/a.png', 'https://x.com');
  assert.match(asset, /^super-asset:/);
  const restarted = create();
  await restarted.getPreview('https://x.com');
  assert.equal(await restarted.getImage('https://x.com/a.png', 'https://x.com'), asset);
  assert.deepEqual([calls.meta.length, calls.image.length, calls.capture.length], [1, 1, 0]);
  await restarted.getPreview('https://x.com', { force: true });
  assert.equal(calls.meta.length, 2, 'a manual refresh goes online again');
}));

test('a page without a preview image is captured, but a verification page is not', () => withStore(async ({ create, calls, replies }) => {
  replies.meta = () => ({ ok: true, title: 'Plain page', thumbnailUrl: '' });
  replies.capture = url => ({ title: url.includes('wall') ? 'Just a moment...' : 'Captured', dataUrl: PNG });
  const store = create();
  const plain = await store.getPreview('https://plain.com');
  assert.equal(plain.title, 'Plain page');
  assert.match(plain.thumbnailUrl, /^super-asset:/);
  assert.equal((await store.getPreview('https://wall.com')).thumbnailUrl, '');
  await store.getPreview('https://plain.com');
  assert.equal(calls.capture.length, 2);
}));

test('failures wait a day before retrying and never replace a good preview', () => withStore(async ({ create, calls, replies, clock }) => {
  const store = create();
  await store.getPreview('https://good.com');
  replies.meta = () => ({ ok: false, blocked: true });
  assert.equal((await store.getPreview('https://good.com', { force: true })).title, 'T');
  await store.getPreview('https://bad.com');
  await store.getPreview('https://bad.com');
  assert.equal(calls.meta.filter(url => url.includes('bad')).length, 1);
  clock.time = 25 * 60 * 60 * 1000;
  await store.getPreview('https://bad.com');
  assert.equal(calls.meta.filter(url => url.includes('bad')).length, 2);
  assert.equal((await store.getPreview('http://192.168.1.1')).ok, false);
  assert.equal(await store.getImage('http://localhost/a.png', 'https://x.com'), null);
}));

test('a temporary bot check is retried after ten minutes, a firm refusal after a day', () => withStore(async ({ create, calls, replies, clock }) => {
  const store = create();
  replies.meta = url => ({ ok: false, blocked: true, status: url.includes('busy') ? 202 : 403 });
  const count = part => calls.meta.filter(url => url.includes(part)).length;
  const visit = async () => { await store.getPreview('https://busy.com'); await store.getPreview('https://closed.com'); };
  await visit();
  clock.time = 5 * 60 * 1000;
  await visit();
  assert.deepEqual([count('busy'), count('closed')], [1, 1]);
  clock.time = 11 * 60 * 1000;
  await visit();
  assert.deepEqual([count('busy'), count('closed')], [2, 1]);
}));

test('a missing cached image is downloaded again', () => withStore(async ({ create, calls, dataDir }) => {
  const store = create();
  const asset = await store.getImage('https://x.com/a.png', 'https://x.com');
  fs.rmSync(path.join(dataDir, 'assets'), { recursive: true });
  assert.equal(await store.getImage('https://x.com/a.png', 'https://x.com'), asset);
  assert.equal(calls.image.length, 2);
}));
