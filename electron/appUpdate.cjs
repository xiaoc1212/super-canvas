/**
 * appUpdate.cjs — 发现已经准备好的新版本，由用户决定何时更新
 *
 * 新版文件全部就位并测试通过后，scripts/announce-update.js 才会写入 .update-ready.json。
 * 只有界面代码变化时刷新即可；主进程或依赖变化时需要重启。
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const READY_FILE = '.update-ready.json';
const POLL_MS = 2000;

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
};

/** 这些内容变化后，正在运行的主进程仍是旧的，必须重启 */
function getRestartFingerprint(root) {
  const hash = crypto.createHash('sha256');
  const electronDir = path.join(root, 'electron');
  for (const name of fs.readdirSync(electronDir).filter((file) => file.endsWith('.cjs')).sort()) {
    hash.update(name).update(fs.readFileSync(path.join(electronDir, name)));
  }
  const viteConfig = path.join(root, 'vite.config.ts');
  if (fs.existsSync(viteConfig)) hash.update(fs.readFileSync(viteConfig));
  const { dependencies, devDependencies } = readJson(path.join(root, 'package.json')) ?? {};
  const locked = { ...readJson(path.join(root, 'package-lock.json'))?.packages };
  delete locked['']; // 这里只有软件自己的版本号
  return hash.update(JSON.stringify([dependencies, devDependencies, locked])).digest('hex');
}

/** @param {{ root: string, onChange?: (status: any) => void }} options */
function createAppUpdate({ root, onChange = () => {} }) {
  const readyFile = path.join(root, READY_FILE);
  const readDiskVersion = () => readJson(path.join(root, 'package.json'))?.version ?? null;
  const startFingerprint = getRestartFingerprint(root);
  let loadedVersion = readDiskVersion();

  /** 没有可用的新版本时返回 null */
  function getStatus() {
    const ready = readJson(readyFile);
    if (!ready || typeof ready.version !== 'string') return null;
    // 通知必须与磁盘上的版本一致，避免更新到一半的文件
    if (ready.version === loadedVersion || ready.version !== readDiskVersion()) return null;
    return {
      version: ready.version,
      notes: Array.isArray(ready.notes) ? ready.notes.filter((note) => typeof note === 'string') : [],
      restart: getRestartFingerprint(root) !== startFingerprint,
    };
  }

  const notify = () => onChange(getStatus());
  return {
    getStatus,
    markLoaded: () => { loadedVersion = readDiskVersion(); },
    start: () => fs.watchFile(readyFile, { interval: POLL_MS }, notify),
    stop: () => fs.unwatchFile(readyFile, notify),
  };
}

module.exports = { createAppUpdate, getRestartFingerprint, READY_FILE };
