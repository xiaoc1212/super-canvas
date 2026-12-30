import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const { createAppUpdate, READY_FILE } = createRequire(import.meta.url)('../electron/appUpdate.cjs');

function withApp(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-update-'));
  const write = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), typeof content === 'string' ? content : JSON.stringify(content));
  };
  const setVersion = (version, dependencies = { react: '19' }) => {
    write('package.json', { version, dependencies });
    write('package-lock.json', { version, packages: { '': { version }, 'node_modules/react': { version: dependencies.react } } });
  };
  setVersion('1.0.0');
  write('electron/main.cjs', 'old');
  try {
    run({ root, write, setVersion, announce: (version, notes = []) => write(READY_FILE, { version, notes }) });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('an interface update is offered once announced, and goes away after it is loaded', () => withApp(({ root, write, setVersion, announce }) => {
  const update = createAppUpdate({ root });
  setVersion('1.1.0');
  write('components/A.tsx', 'new');
  assert.equal(update.getStatus(), null, 'files on disk alone do not count');
  announce('1.1.0', ['Faster']);
  assert.deepEqual(update.getStatus(), { version: '1.1.0', notes: ['Faster'], restart: false });
  update.markLoaded();
  assert.equal(update.getStatus(), null);
}));

test('changes to the main process or to dependencies need a restart', () => withApp(({ root, write, setVersion, announce }) => {
  const update = createAppUpdate({ root });
  setVersion('1.1.0');
  announce('1.1.0');
  write('electron/main.cjs', 'new');
  assert.equal(update.getStatus().restart, true);
  write('electron/main.cjs', 'old');
  assert.equal(update.getStatus().restart, false);
  setVersion('1.1.0', { react: '20' });
  assert.equal(update.getStatus().restart, true);
}));

test('a half-written, outdated or broken announcement is ignored', () => withApp(({ root, write, setVersion, announce }) => {
  const update = createAppUpdate({ root });
  announce('1.1.0');
  assert.equal(update.getStatus(), null, 'the files are not in place yet');
  setVersion('1.2.0');
  assert.equal(update.getStatus(), null, 'the announcement belongs to another version');
  write(READY_FILE, '{');
  assert.equal(update.getStatus(), null);
}));
