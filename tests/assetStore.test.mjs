import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const assetStore = require('../electron/assetStore.cjs');

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('saveDataUrlAsset deduplicates by content hash and resolves safe paths only', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-assets-'));
  try {
    const url1 = assetStore.saveDataUrlAsset(tmpDir, TINY_PNG_DATA_URL);
    const url2 = assetStore.saveDataUrlAsset(tmpDir, TINY_PNG_DATA_URL);
    assert.ok(url1.startsWith('super-asset://assets/'));
    assert.ok(url1.endsWith('.png'));
    assert.equal(url1, url2);

    const resolved = assetStore.resolveAssetFilePath(tmpDir, url1);
    assert.ok(resolved && fs.existsSync(resolved));
    assert.ok(fs.readFileSync(resolved).length > 20);

    // Path traversal must be rejected
    assert.equal(assetStore.resolveAssetFilePath(tmpDir, 'super-asset://assets/../../Windows/win.ini'), null);
    assert.equal(assetStore.resolveAssetFilePath(tmpDir, 'super-asset://assets/foo/bar.png'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('externalizeProjectImageAssets migrates base64 image cards without mutating non-image cards', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-migrate-'));
  try {
    const original = [
      {
        id: 'p1',
        name: 'Demo',
        icon: 'Box',
        groups: [
          {
            id: 'g1',
            name: 'Board',
            items: [
              { id: 'img1', type: 'image', label: '', value: TINY_PNG_DATA_URL },
              { id: 'img2', type: 'image', label: 'Remote', value: 'https://example.com/a.png' },
              { id: 'txt1', type: 'text', label: 'Note', value: 'hello world' },
            ],
          },
        ],
      },
    ];

    const { projects, migratedCount } = assetStore.externalizeProjectImageAssets(tmpDir, original);
    assert.equal(migratedCount, 1);
    assert.ok(projects[0].groups[0].items[0].value.startsWith('super-asset://assets/'));
    assert.equal(projects[0].groups[0].items[1].value, 'https://example.com/a.png');
    assert.equal(projects[0].groups[0].items[2].value, 'hello world');
    // Original input is not mutated
    assert.equal(original[0].groups[0].items[0].value, TINY_PNG_DATA_URL);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeJsonAtomic writes cleanly and createOneTimeMigrationBackup preserves original snapshot once', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-atomic-'));
  try {
    const targetFile = path.join(tmpDir, 'user-data.json');
    await assetStore.writeJsonAtomic(targetFile, [{ id: 'v1' }]);
    assert.deepEqual(JSON.parse(fs.readFileSync(targetFile, 'utf8')), [{ id: 'v1' }]);

    const backupPath = assetStore.createOneTimeMigrationBackup(targetFile);
    assert.ok(backupPath && fs.existsSync(backupPath));

    await assetStore.writeJsonAtomic(targetFile, [{ id: 'v2' }]);
    // Second call must NOT overwrite existing pre-migration backup
    assetStore.createOneTimeMigrationBackup(targetFile);
    assert.deepEqual(JSON.parse(fs.readFileSync(backupPath, 'utf8')), [{ id: 'v1' }]);
    assert.deepEqual(JSON.parse(fs.readFileSync(targetFile, 'utf8')), [{ id: 'v2' }]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
