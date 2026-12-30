import assert from 'node:assert/strict';
import test from 'node:test';

const { getHiddenGroupIds, withoutHiddenContent } = await import('../store/hiddenContent.ts');
const { searchOtherProjects } = await import('../store/workspaceSearch.ts');

const note = (id, label) => ({ id, type: 'text', label, value: '' });
const project = {
  id: 'p', name: 'P', icon: 'Box', groups: [
    { id: 'a', name: 'Accounts', contentHidden: true, canvasFrames: [{ id: 'f', title: 'secret frame', cardIds: ['1'] }], items: [note('1', 'secret one'), { id: 'b1', type: 'board', label: 'Inner', value: '', linkedGroupId: 'b' }] },
    { id: 'b', name: 'Inner', parentId: 'a', items: [note('2', 'secret two')] },
    { id: 'c', name: 'Open', items: [note('3', 'secret-looking but public')] },
  ],
};

test('hiding a folder covers everything below it and leaves the saved data alone', () => {
  const before = structuredClone(project);
  assert.deepEqual([...getHiddenGroupIds(project.groups)], ['a', 'b']);
  const visible = withoutHiddenContent(project);
  assert.deepEqual(visible.groups.map(group => group.items.map(item => item.id)), [['b1'], [], ['3']]);
  assert.deepEqual(project, before);
});

test('hidden cards and frames never show up in search, folder names still do', () => {
  const find = query => searchOtherProjects([withoutHiddenContent(project)], query, 'other').map(result => result.title);
  assert.deepEqual(find('secret'), ['secret-looking but public']);
  assert.deepEqual(find('accounts'), ['Accounts']);
});

test('a project without hidden folders is reused as is', () => {
  const plain = { ...project, groups: [project.groups[2]] };
  assert.equal(withoutHiddenContent(plain), plain);
});
