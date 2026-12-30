import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createSiteIconStore, sniffImageMime } = require('../electron/siteIcon.cjs');
const { extractIconUrls } = require('../electron/linkMetadata.cjs');
const history = await import('../store/workspaceDrawingPatch.ts');
const { describeHistoryChange } = await import('../store/historyDescription.ts');
const search = await import('../store/workspaceSearch.ts');
const { parseLastBoard } = await import('../store/lastBoard.ts');
const layout = await import('../boardLayout.ts');
const { executeAction } = await import('../store/boardActions.ts');

const board = (id, items = [], extra = {}) => ({ id, name: `Board ${id}`, items, ...extra });
const project = (id, groups) => ({ id, name: `Project ${id}`, icon: 'Box', groups });
const card = (id, type, fields = {}) => ({ id, type, label: '', value: '', ...fields });

test('commits in one batch are a single undo step, separate batches are not', () => {
  const [a, b, c, d] = [[project('a', [])], [project('b', [])], [project('c', [])], [project('d', [])]];
  let state = { projects: a, history: [], future: [] };
  state = history.commitHistoryState(state, b, 50, 1);
  state = history.commitHistoryState(state, c, 50, 1);
  state = history.commitHistoryState(state, d, 50, 2);
  assert.equal(state.history.length, 2);
  state = history.undoHistoryState(state);
  assert.equal(state.projects, c);
  state = history.commitHistoryState(state, d, 50, 2);
  assert.equal(history.undoHistoryState(state).projects, c, 'a commit after undo never folds into an older step');
  assert.equal(history.undoHistoryState(history.undoHistoryState(state)).projects, a);
});

test('undo describes the board it changed', () => {
  const root = board('root'), other = board('other');
  const before = [project('p', [root, other])];
  const after = [{ ...before[0], groups: [root, { ...other, items: [card('n', 'text')] }] }];
  assert.deepEqual(describeHistoryChange(after, before), { projectId: 'p', groupId: 'other', boardName: 'Board other' });
  assert.equal(describeHistoryChange(before, before), null);
  assert.equal(describeHistoryChange(before, [project('q', [board('new')]), before[0]]).groupId, 'new');
  assert.equal(describeHistoryChange(before, []), null, 'nothing to open when the project disappears');
});

test('search covers other projects and never matches passwords', () => {
  const projects = [
    project('p1', [board('b1', [card('here', 'text', { value: 'needle' })])]),
    project('p2', [
      board('b2', [
        card('note', 'text', { value: '# Heading\nneedle inside' }),
        card('secret', 'password', { label: 'user', description: 'Mail', value: 'needle' }),
        card('link', 'link', { value: 'https://example.com', description: 'A NEEDLE page' }),
        card('photo', 'image', { value: 'super-asset://assets/needle.png' }),
      ], { canvasFrames: [{ id: 'f', title: 'Needle group', cardIds: ['note'] }] }),
      { ...board('b3'), name: 'needle board' },
    ]),
  ];
  const results = search.searchOtherProjects(projects, ' Needle ', 'p1');
  assert.deepEqual(results.map(result => result.key), ['f', 'note', 'link', 'b3']);
  assert.equal(results[1].title, 'Heading');
  assert.equal(results[1].path, 'Project p2 / Board b2');
  assert.deepEqual(search.searchOtherProjects(projects, '', 'p1'), []);
  const many = project('p3', [board('b', Array.from({ length: 80 }, (_, i) => card(`c${i}`, 'text', { value: 'needle' })))]);
  assert.equal(search.searchOtherProjects([many], 'needle', null).length, search.MAX_SEARCH_RESULTS);
});

test('card summaries are plain text and never reveal passwords', () => {
  assert.equal(search.getCardSummary(card('a', 'text', { value: '# Title\n\n- **bold** and [link](https://x.y)\n> quote' })), 'Title bold and link quote');
  assert.equal(search.getCardSummary(card('b', 'todo', { value: '- [x] one\n- [ ] two\n- [ ] three' })), '已完成 1/3，下一项：two');
  assert.equal(search.getCardSummary(card('c', 'password', { value: 'hunter2' })).includes('hunter2'), false);
});

test('a new card takes a free spot inside the visible area', () => {
  const visible = { x: 7000, y: 7000, w: 1200, h: 700 };
  const occupied = [{ x: 7300, y: 7150, w: 500, h: 400 }];
  const size = { w: 280, h: 180 };
  const spot = layout.findVisibleCanvasPosition(size, occupied, visible);
  assert.ok(spot.x >= 7000 && spot.y >= 7000 && spot.x + size.w <= 8200 && spot.y + size.h <= 7700);
  assert.ok(spot.x >= 7820 || spot.x + size.w <= 7280 || spot.y >= 7570 || spot.y + size.h <= 7130);
  assert.equal(layout.findVisibleCanvasPosition({ w: 1400, h: 100 }, [], visible), null);
  assert.equal(layout.findVisibleCanvasPosition(size, [{ ...visible }], visible), null);
});

test('creating a card without a position stays on screen, or moves the view', () => {
  const added = [], revealed = [];
  const context = visible => ({
    addItem: (item, options) => added.push([item, options]),
    getItems: () => [],
    getViewportCenter: () => ({ x: 7500, y: 7500 }),
    getSnapMode: () => true,
    getVisibleRect: () => visible,
    revealItem: id => revealed.push(id),
  });
  executeAction({ type: 'create_card', cardType: 'text' }, context({ x: 7000, y: 7000, w: 1200, h: 900 }));
  assert.equal(added[0][1].preservePosition, true);
  executeAction({ type: 'create_card', cardType: 'text' }, context({ x: 7000, y: 7000, w: 100, h: 100 }));
  assert.equal(added[1][1].preservePosition, false);
  assert.equal(revealed.length, 2);
  executeAction({ type: 'create_card', cardType: 'text', position: { x: 100, y: 200 } }, context(null));
  assert.deepEqual([added[2][0].x, added[2][0].y, revealed.length], [100, 200, 2]);
});

test('the remembered board tolerates missing or damaged storage', () => {
  const empty = { projectId: null, boards: {} };
  for (const raw of [null, '', '{', '[]', '1', 'null']) assert.deepEqual(parseLastBoard(raw), empty, String(raw));
  assert.deepEqual(parseLastBoard('{"projectId":"p","boards":{"p":"b","q":3}}'), { projectId: 'p', boards: { p: 'b' } });
});

test('site icons come from the page itself and are typed by content', () => {
  const html = '<link rel="apple-touch-icon" href="/touch.png"><link rel="shortcut icon" href="i.ico?a=1&amp;b=2"><link rel="mask-icon" href="/m.svg"><link rel="stylesheet" href="/a.css">';
  assert.deepEqual(extractIconUrls(html, 'https://example.com/docs/'), ['https://example.com/docs/i.ico?a=1&b=2', 'https://example.com/touch.png']);
  assert.equal(sniffImageMime(Buffer.from('89504e470d0a', 'hex')), 'image/png');
  assert.equal(sniffImageMime(Buffer.from('<svg xmlns="x"></svg>')), 'image/svg+xml');
  assert.equal(sniffImageMime(Buffer.from('<!doctype html><svg>')), null);
});

test('site icons are fetched once per site, cached on disk, and retried a day after failing', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-icons-'));
  try {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const requested = [];
    let time = 0;
    const create = () => createSiteIconStore({
      dataDir,
      now: () => time,
      fetchIcon: async origin => { requested.push(origin); return origin.includes('good') ? png : null; },
    });
    const getIcon = create();
    const [first, second] = await Promise.all([getIcon('https://good.com/a'), getIcon('https://good.com/b')]);
    assert.match(first, /^super-asset:\/\/assets\//);
    assert.equal(first, second);
    assert.equal(await create()('https://good.com/c'), first, 'survives a restart');
    assert.equal(await getIcon('https://bad.com'), null);
    assert.equal(await getIcon('https://bad.com'), null);
    assert.equal(await getIcon('http://127.0.0.1/x'), null);
    assert.deepEqual(requested, ['https://good.com', 'https://bad.com']);
    time = 25 * 60 * 60 * 1000;
    await getIcon('https://bad.com');
    assert.equal(requested.length, 3);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
