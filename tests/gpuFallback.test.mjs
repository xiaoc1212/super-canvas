import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const {
  GPU_ACCESS_VIOLATION,
  createGpuCrashTracker,
  getGpuFallbackPath,
  resolveGpuStartupMode,
  setManualGpuMode,
} = createRequire(import.meta.url)('../electron/gpuFallback.cjs');

function withTempDataDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'super-canvas-gpu-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('stale 0-byte or outdated-electron gpu-fallback markers auto-clear and restore hardware GPU', () => withTempDataDir((dataDir) => {
  const filePath = getGpuFallbackPath(dataDir);

  // Legacy 0-byte file
  fs.writeFileSync(filePath, '');
  const legacyRes = resolveGpuStartupMode({ dataDir, electronVersion: '36.9.5' });
  assert.equal(legacyRes.mode, 'hardware');
  assert.equal(legacyRes.clearedStale, true);
  assert.equal(fs.existsSync(filePath), false);

  // Outdated Electron version crash record
  fs.writeFileSync(filePath, JSON.stringify({ at: '2026-12-25T01:10:00Z', exitCode: GPU_ACCESS_VIOLATION, electron: '35.0.0' }));
  const outdatedRes = resolveGpuStartupMode({ dataDir, electronVersion: '36.9.5' });
  assert.equal(outdatedRes.mode, 'hardware');
  assert.equal(outdatedRes.clearedStale, true);
  assert.equal(fs.existsSync(filePath), false);
}));

test('same-version crash fallback and manual software mode remain active until retried', () => withTempDataDir((dataDir) => {
  const filePath = getGpuFallbackPath(dataDir);
  fs.writeFileSync(filePath, JSON.stringify({ at: '2026-12-29T10:00:00Z', exitCode: GPU_ACCESS_VIOLATION, electron: '36.9.5' }));

  const fallbackRes = resolveGpuStartupMode({ dataDir, electronVersion: '36.9.5' });
  assert.equal(fallbackRes.mode, 'software');
  assert.equal(fallbackRes.reason, 'fallback-file');

  // Manual software mode survives Electron upgrades
  setManualGpuMode(dataDir, 'software', '35.0.0');
  const manualRes = resolveGpuStartupMode({ dataDir, electronVersion: '36.9.5' });
  assert.equal(manualRes.mode, 'software');
  assert.equal(manualRes.reason, 'manual');

  // Explicit retry clears fallback
  const retryRes = resolveGpuStartupMode({ dataDir, retryHardwareGpu: true, electronVersion: '36.9.5' });
  assert.equal(retryRes.mode, 'hardware');
  assert.equal(retryRes.clearedStale, true);
  assert.equal(fs.existsSync(filePath), false);
}));

test('crash tracker only triggers fallback when GPU crashes repeat within the sliding window', () => withTempDataDir((dataDir) => {
  let clock = 1_000_000;
  const tracker = createGpuCrashTracker({
    dataDir,
    electronVersion: '36.9.5',
    windowMs: 300_000,
    threshold: 2,
    now: () => clock,
  });

  // First crash
  assert.equal(tracker.recordChildProcessGone({ type: 'GPU', exitCode: GPU_ACCESS_VIOLATION }, 60), false);
  assert.equal(fs.existsSync(getGpuFallbackPath(dataDir)), false);

  // Second crash 10 minutes later (outside 5-min window): should NOT permanently disable GPU
  clock += 600_000;
  assert.equal(tracker.recordChildProcessGone({ type: 'GPU', exitCode: GPU_ACCESS_VIOLATION }, 660), false);
  assert.equal(fs.existsSync(getGpuFallbackPath(dataDir)), false);

  // Third crash 30 seconds after the second (within 5-min window): SHOULD write fallback record
  clock += 30_000;
  assert.equal(tracker.recordChildProcessGone({ type: 'GPU', exitCode: GPU_ACCESS_VIOLATION }, 690), true);
  const record = JSON.parse(fs.readFileSync(getGpuFallbackPath(dataDir), 'utf-8'));
  assert.equal(record.electron, '36.9.5');
  assert.equal(record.crashesInWindow, 2);
}));
