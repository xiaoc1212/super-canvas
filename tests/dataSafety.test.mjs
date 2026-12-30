import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dataStore = require('../electron/dataStore.cjs');
const { writeJsonAtomic } = require('../electron/assetStore.cjs');
const drafts = await import('../store/drafts.ts');
const trash = await import('../store/trash.ts');
const { normalizeProjectData } = await import('../types.ts');
const { isCanvasCovered } = await import('../utils/canvasShortcuts.ts');
const { canTerminate } = await import('../scripts/portGuard.js');

const note = (id, value = 'text') => ({ id, type: 'text', label: '', value, x: 7300, y: 7300 });
const folderCard = (id, linkedGroupId) => ({ id, type: 'board', label: linkedGroupId, value: '', linkedGroupId, x: 8000, y: 7400 });
const workspace = () => [{
  id: 'p1', name: 'Project', icon: 'Box', groups: [
    { id: 'root', name: 'Root', items: [note('n1'), folderCard('c1', 'folder')] },
    { id: 'folder', name: 'Folder', parentId: 'root', items: [note('n2'), folderCard('c2', 'nested')] },
    { id: 'nested', name: 'Nested', parentId: 'folder', items: [note('n3')], strokes: [{ id: 's1', points: [] }] },
  ],
}];
const removeGroups = (projects, ids) => projects.map(project => ({
  ...project,
  groups: project.groups.filter(group => !ids.includes(group.id))
    .map(group => ({ ...group, items: group.items.filter(item => !ids.includes(item.linkedGroupId)) })),
}));
let nextId = 0;
const createId = () => `t${++nextId}`;

function withDataDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-data-'));
  const finish = () => fs.rmSync(dir, { recursive: true, force: true });
  const write = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };
  const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
  try {
    return run({ dir, write, read });
  } finally {
    finish();
  }
}

test('drafts are layered onto saved data without touching the source', () => {
  const projects = workspace();
  const source = new Map([['n3', { value: 'typing' }], ['c1', { label: 'Renamed' }]]);
  const saved = drafts.applyDrafts(projects, source);
  assert.equal(saved[0].groups[2].items[0].value, 'typing');
  assert.equal(saved[0].groups[1].name, 'Renamed', 'folder name follows its card, or it is lost on reload');
  assert.equal(projects[0].groups[2].items[0].value, 'text');
  assert.equal(drafts.applyDrafts(projects, new Map([['missing', { value: 'x' }]])), projects);
  assert.equal(drafts.applyDrafts(projects, new Map([['n3', { value: 'text' }]])), projects, 'already committed text adds no undo step');
});

test('drafts notify on real changes and are handed over when a card unmounts', () => {
  let changes = 0;
  const orphans = [];
  const offDraft = drafts.subscribeDrafts(() => { changes++; });
  const offOrphan = drafts.subscribeOrphanDrafts((id, patch) => orphans.push([id, patch.value]));
  drafts.setDraft('a', { value: '1' });
  drafts.setDraft('a', { value: '1' });
  drafts.setDraft('b', {});
  assert.equal(changes, 1);
  drafts.releaseDraft('a');
  drafts.releaseDraft('a');
  assert.deepEqual(orphans, [['a', '1']]);
  drafts.setDraft('c', { value: '2' });
  drafts.setDraft('c', null);
  assert.equal(changes, 3, 'cancelling an edit must trigger another save');
  offDraft();
  offOrphan();
});

test('a damaged workspace is reported and kept, never treated as first use', () => withDataDir(({ dir, write, read }) => {
  assert.equal(dataStore.readWorkspace(dir).status, 'missing');
  for (const content of ['[{"id":"p1","groups":[{"id":"g', '', '{}', '[{"id":"p1"}]']) {
    write('user-data.json', content);
    const result = dataStore.readWorkspace(dir);
    assert.equal(result.status, 'damaged', content);
    assert.equal(fs.readFileSync(result.preservedPath, 'utf8'), content);
    assert.equal(read('user-data.json'), content);
  }
  write('user-data.json', JSON.stringify(workspace()));
  assert.equal(dataStore.readWorkspace(dir).status, 'ok');
  write('user-data.json', '[]');
  assert.equal(dataStore.readWorkspace(dir).status, 'ok', 'an emptied workspace is valid');
}));

test('daily backups keep the first copy of each day and the latest 14 days', () => withDataDir(({ dir, write }) => {
  for (let day = 1; day <= 16; day++) {
    write('user-data.json', JSON.stringify(workspace()));
    assert.ok(dataStore.ensureDailyBackup(dir, new Date(2026, 0, day, 9)));
    assert.equal(dataStore.ensureDailyBackup(dir, new Date(2026, 0, day, 18)), null);
  }
  const names = dataStore.listBackups(dir).map(backup => backup.name).sort();
  assert.equal(names.length, 14);
  assert.equal(names[0], 'user-data-2026-01-03.json');
  write('user-data.json', 'broken');
  assert.throws(() => dataStore.ensureDailyBackup(dir, new Date(2026, 0, 17)), 'never back up a damaged file');
}));

test('restoring a backup keeps the replaced workspace and rejects unsafe names', () => withDataDir(({ dir, write, read }) => {
  write('user-data.json', JSON.stringify(workspace()));
  dataStore.ensureDailyBackup(dir, new Date(2026, 0, 1));
  write('user-data.json', '[]');
  dataStore.restoreBackup(dir, 'user-data-2026-01-01.json', new Date(2026, 0, 2, 3, 4, 5));
  assert.equal(JSON.parse(read('user-data.json'))[0].id, 'p1');
  assert.deepEqual(JSON.parse(read('backups/before-restore-20260102-030405.json')), []);
  assert.throws(() => dataStore.restoreBackup(dir, '../user-data.json'));
  fs.rmSync(path.join(dir, 'user-data.json'));
  assert.equal(dataStore.readWorkspace(dir).status, 'damaged', 'a lost file with backups is not first use');
}));

test('an older async save cannot replace a newer one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-race-'));
  try {
    const file = path.join(dir, 'data.json');
    await writeJsonAtomic(file, ['new']);
    await writeJsonAtomic(file, ['old'], () => false);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), ['new']);
    assert.deepEqual(fs.readdirSync(dir), ['data.json']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('trash survives a restart and a damaged trash file does not block startup', () => withDataDir(({ dir, write }) => {
  const before = workspace();
  const entries = trash.collectTrashEntries(before, removeGroups(before, ['folder', 'nested']), 1, createId);
  dataStore.writeTrash(dir, entries);
  assert.deepEqual(trash.parseTrash(dataStore.readTrash(dir)), entries);
  write('trash.json', '{oops');
  assert.deepEqual(dataStore.readTrash(dir), []);
  assert.ok(fs.readdirSync(dir).some(name => name.startsWith('trash.damaged-')));
  assert.deepEqual(trash.parseTrash([null, {}, { ...entries[0], groups: [] }]), []);
}));

test('deleting a folder records it once with all descendants and restores it in place', () => {
  const before = workspace();
  const after = removeGroups(before, ['folder', 'nested']);
  const entries = trash.collectTrashEntries(before, after, 1000, createId);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].groups.map(group => group.id), ['folder', 'nested']);
  const [project] = normalizeProjectData(trash.restoreTrashEntry(after, entries[0], null));
  assert.deepEqual(project.groups.map(group => group.id).sort(), ['folder', 'nested', 'root']);
  const card = project.groups.find(group => group.id === 'root').items.find(item => item.linkedGroupId === 'folder');
  assert.deepEqual([card.id, card.x, card.y], ['c1', 8000, 7400]);
  assert.equal(project.groups.find(group => group.id === 'nested').strokes.length, 1);
  assert.deepEqual(trash.getVisibleTrash(entries, [project]), [], 'an undone delete leaves the trash list');
  assert.equal(trash.getVisibleTrash(entries, after).length, 1);
});

test('restoring works when the parent or the project is gone', () => {
  const before = workspace();
  const [nestedEntry] = trash.collectTrashEntries(before, removeGroups(before, ['nested']), 1, createId);
  const withoutParent = removeGroups(before, ['folder', 'nested']);
  const restored = trash.restoreTrashEntry(withoutParent, nestedEntry, null);
  assert.equal(restored[0].groups.find(group => group.id === 'nested').parentId, undefined);
  const other = [{ id: 'p2', name: 'Other', icon: 'Box', groups: [] }];
  assert.equal(trash.restoreTrashEntry(other, nestedEntry, 'p2')[0].groups[0].id, 'nested');
  assert.equal(trash.restoreTrashEntry([], nestedEntry, null)[0].groups[0].id, 'nested');

  const [projectEntry] = trash.collectTrashEntries(before, [], 1, createId);
  assert.equal(projectEntry.kind, 'project');
  assert.deepEqual(trash.restoreTrashEntry(other, projectEntry, null).map(project => project.id), ['p2', 'p1']);
});

test('empty folders, moves between projects and edits are not deletions', () => {
  const empty = [{ id: 'p1', name: 'P', icon: 'Box', groups: [{ id: 'a', name: 'A', items: [] }, { id: 'b', name: 'B', items: [] }] }];
  assert.deepEqual(trash.collectTrashEntries(empty, removeGroups(empty, ['b']), 1, createId), []);
  const before = [...workspace(), { id: 'p2', name: 'Other', icon: 'Box', groups: [] }];
  const moved = removeGroups(before, ['folder', 'nested']);
  moved[1] = { ...moved[1], groups: before[0].groups.slice(1) };
  assert.deepEqual(trash.collectTrashEntries(before, moved, 1, createId), []);
});

test('a cut folder keeps its contents when pasted', () => {
  const before = workspace();
  const entries = trash.collectTrashEntries(before, removeGroups(before, ['folder', 'nested']), 1, createId);
  const groups = trash.takeTrashedGroups(entries, 'folder', 'target');
  assert.deepEqual(groups.map(group => [group.id, group.parentId]), [['folder', 'target'], ['nested', 'folder']]);
  assert.equal(trash.takeTrashedGroups(entries, 'unknown', 'target'), null);
});

test('trash is pruned by age and count, and folder contents are counted deeply', () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 100 * day;
  const entries = Array.from({ length: 60 }, (_, index) => ({ id: String(index), deletedAt: now - index * day / 4 }));
  assert.equal(trash.pruneTrash(entries, now).length, trash.TRASH_MAX_ENTRIES);
  assert.deepEqual(trash.pruneTrash([{ id: 'old', deletedAt: now - 31 * day }], now), []);
  assert.deepEqual(trash.getFolderContents(workspace()[0].groups, 'folder'), { folders: 1, cards: 2, drawings: 1 });
});

test('canvas shortcuts stop while something covers the canvas', () => {
  assert.equal(isCanvasCovered({ querySelector: () => null }), false);
  assert.equal(isCanvasCovered({ querySelector: () => ({}) }), true);
});

test('the dev script only ends leftover Node servers, never the desktop app', () => {
  assert.equal(canTerminate('node.exe'), true);
  for (const name of ['electron.exe', '超级画板.exe', '', undefined]) assert.equal(canTerminate(name), false);
});
