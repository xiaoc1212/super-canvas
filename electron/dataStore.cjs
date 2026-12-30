/**
 * dataStore.cjs — 用户存档的读取校验、每日备份、恢复与回收站文件
 */
const fs = require('fs');
const path = require('path');
const { writeJsonAtomicSync } = require('./assetStore.cjs');

const DATA_FILE = 'user-data.json';
const TRASH_FILE = 'trash.json';
const BACKUP_DIR = 'backups';
const MAX_DAILY_BACKUPS = 14;
const DAILY_NAME_RE = /^user-data-\d{4}-\d{2}-\d{2}\.json$/;
const BACKUP_NAME_RE = /^(user-data-\d{4}-\d{2}-\d{2}|before-restore-\d{8}-\d{6})\.json$/;

const pad = (value) => String(value).padStart(2, '0');
const dateStamp = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeStamp = (date) =>
  `${dateStamp(date).replaceAll('-', '')}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;

function isValidWorkspace(data) {
  return Array.isArray(data) && data.every((project) =>
    project && typeof project.id === 'string' && Array.isArray(project.groups) &&
    project.groups.every((group) =>
      group && typeof group.id === 'string' && (group.items === undefined || Array.isArray(group.items))));
}

function parseWorkspaceFile(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  if (!isValidWorkspace(data)) throw new Error('存档结构不完整');
  return data;
}

/** 读取存档：区分“首次使用”与“存档损坏”，损坏时另存一份原文件 */
function readWorkspace(dataDir, now = new Date()) {
  const file = path.join(dataDir, DATA_FILE);
  if (!fs.existsSync(file)) {
    // 有备份却没有主存档，说明存档丢失而不是首次使用
    return listBackups(dataDir).length > 0
      ? { status: 'damaged', error: '找不到存档文件', preservedPath: null }
      : { status: 'missing' };
  }
  try {
    return { status: 'ok', data: parseWorkspaceFile(file) };
  } catch (err) {
    const target = path.join(dataDir, `user-data.damaged-${timeStamp(now)}.json`);
    let preservedPath = null;
    try {
      fs.copyFileSync(file, target);
      preservedPath = target;
    } catch (copyError) {
      console.error('[损坏存档留底失败]', copyError);
    }
    return { status: 'damaged', error: err.message, preservedPath };
  }
}

/** 每天首次读写前，把当前完好的存档留一份 */
function ensureDailyBackup(dataDir, now = new Date()) {
  const file = path.join(dataDir, DATA_FILE);
  const dir = path.join(dataDir, BACKUP_DIR);
  const target = path.join(dir, `user-data-${dateStamp(now)}.json`);
  if (fs.existsSync(target) || !fs.existsSync(file)) return null;
  writeJsonAtomicSync(target, parseWorkspaceFile(file));
  fs.readdirSync(dir).filter((name) => DAILY_NAME_RE.test(name)).sort().reverse()
    .slice(MAX_DAILY_BACKUPS)
    .forEach((name) => fs.rmSync(path.join(dir, name), { force: true }));
  return target;
}

function countCards(projects) {
  return projects.flatMap((project) => project.groups)
    .flatMap((group) => group.items || [])
    .filter((item) => item.type !== 'board' && !item.sidebarTodoList).length;
}

function listBackups(dataDir) {
  const dir = path.join(dataDir, BACKUP_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => BACKUP_NAME_RE.test(name)).flatMap((name) => {
    try {
      const file = path.join(dir, name);
      const data = parseWorkspaceFile(file);
      return [{ name, savedAt: fs.statSync(file).mtimeMs, projects: data.length, cards: countCards(data) }];
    } catch {
      return []; // 损坏的备份不能用于恢复
    }
  }).sort((a, b) => b.savedAt - a.savedAt);
}

/** 恢复备份；当前完好的存档会先留底，恢复错了还能换回来 */
function restoreBackup(dataDir, name, now = new Date()) {
  if (typeof name !== 'string' || !BACKUP_NAME_RE.test(name)) throw new Error('备份名称无效');
  const dir = path.join(dataDir, BACKUP_DIR);
  const data = parseWorkspaceFile(path.join(dir, name));
  const file = path.join(dataDir, DATA_FILE);
  let current = null;
  if (fs.existsSync(file)) {
    try {
      current = parseWorkspaceFile(file);
    } catch {
      // 损坏的原文件在读取时已另存
    }
  }
  if (current) writeJsonAtomicSync(path.join(dir, `before-restore-${timeStamp(now)}.json`), current);
  writeJsonAtomicSync(file, data);
}

/** 没有可用备份时重新开始：原文件改名保留，不删除 */
function setAsideDamagedWorkspace(dataDir, now = new Date()) {
  const file = path.join(dataDir, DATA_FILE);
  if (!fs.existsSync(file)) return null;
  const target = path.join(dataDir, `user-data.set-aside-${timeStamp(now)}.json`);
  fs.renameSync(file, target);
  return target;
}

function readTrash(dataDir) {
  const file = path.join(dataDir, TRASH_FILE);
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!Array.isArray(data)) throw new Error('回收站结构不完整');
    return data;
  } catch (err) {
    console.error('[回收站读取失败]', err);
    fs.copyFileSync(file, path.join(dataDir, `trash.damaged-${timeStamp(new Date())}.json`));
    return [];
  }
}

function writeTrash(dataDir, entries) {
  if (!Array.isArray(entries)) throw new Error('回收站数据无效');
  writeJsonAtomicSync(path.join(dataDir, TRASH_FILE), entries);
}

module.exports = {
  isValidWorkspace,
  readWorkspace,
  ensureDailyBackup,
  listBackups,
  restoreBackup,
  setAsideDamagedWorkspace,
  readTrash,
  writeTrash,
};
