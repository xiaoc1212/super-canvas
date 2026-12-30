import assert from 'node:assert/strict';
import test from 'node:test';

const { countRootFolders } = await import('../components/sidebar/sidebarTree.ts');

test('countRootFolders counts only top-level folders (including orphaned parent references) and ignores subfolders', () => {
  assert.equal(countRootFolders([]), 0);
  assert.equal(countRootFolders(undefined), 0);

  const groups = [
    { id: 'root-1', name: '总台', items: [] },
    { id: 'sub-1', name: '图片灵感', parentId: 'root-1', items: [] },
    { id: 'sub-2', name: '网页书签', parentId: 'sub-1', items: [] },
    { id: 'root-2', name: '归档区', items: [] },
    { id: 'orphan-root', name: '孤立主文件夹', parentId: 'missing-id', items: [] },
  ];
  assert.equal(countRootFolders(groups), 3);
});
