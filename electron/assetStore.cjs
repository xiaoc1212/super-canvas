const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ASSET_URL_PREFIX = 'super-asset://assets/';
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/avif': '.avif',
};

function getAssetsDir(dataDir) {
  return path.join(dataDir, 'assets');
}

function ensureDirSync(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx); // e.g. "image/png;base64"
  const payload = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';').map((part) => part.trim().toLowerCase());
  const mime = parts[0];
  const isBase64 = parts.includes('base64');
  const ext = MIME_TO_EXT[mime];
  if (!ext) return null;

  try {
    const buffer = isBase64
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'utf-8');
    if (!buffer.length) return null;
    return { mime, ext, buffer };
  } catch {
    return null;
  }
}

function writeBufferAtomicSync(filePath, buffer) {
  ensureDirSync(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  try {
    fs.writeFileSync(tmpPath, buffer);
    renameWithRetrySync(tmpPath, filePath);
  } catch (err) {
    try { fs.rmSync(tmpPath, { force: true }); } catch {}
    throw err;
  }
}

function renameWithRetrySync(fromPath, toPath) {
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      fs.renameSync(fromPath, toPath);
      return;
    } catch (err) {
      lastErr = err;
      if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') throw err;
    }
  }
  // Windows 极端情况下目标文件瞬时占用时回退 copy + unlink
  fs.copyFileSync(fromPath, toPath);
  try { fs.rmSync(fromPath, { force: true }); } catch {}
  if (lastErr && !fs.existsSync(toPath)) throw lastErr;
}

async function renameWithRetry(fromPath, toPath) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.promises.rename(fromPath, toPath);
      return;
    } catch (err) {
      if ((err?.code !== 'EPERM' && err?.code !== 'EBUSY') || attempt === 4) {
        if (err?.code === 'EPERM' || err?.code === 'EBUSY') {
          await fs.promises.copyFile(fromPath, toPath);
          await fs.promises.rm(fromPath, { force: true }).catch(() => {});
          return;
        }
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

function writeJsonAtomicSync(filePath, data) {
  const json = JSON.stringify(data, null, 2);
  writeBufferAtomicSync(filePath, Buffer.from(json, 'utf-8'));
}

/** shouldCommit 返回 false 时放弃替换，防止较旧的异步写入盖掉较新的同步写入 */
async function writeJsonAtomic(filePath, data, shouldCommit = () => true) {
  ensureDirSync(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  const json = JSON.stringify(data, null, 2);
  try {
    await fs.promises.writeFile(tmpPath, json, 'utf-8');
    if (!shouldCommit()) {
      await fs.promises.rm(tmpPath, { force: true });
      return;
    }
    await renameWithRetry(tmpPath, filePath);
  } catch (err) {
    await fs.promises.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

function saveDataUrlAsset(dataDir, dataUrl) {
  const parsed = parseImageDataUrl(dataUrl);
  if (!parsed) return dataUrl;
  const hash = crypto.createHash('sha256').update(parsed.buffer).digest('hex').slice(0, 24);
  const filename = `${hash}${parsed.ext}`;
  const assetsDir = getAssetsDir(dataDir);
  const filePath = path.join(assetsDir, filename);
  if (!fs.existsSync(filePath)) {
    writeBufferAtomicSync(filePath, parsed.buffer);
  }
  return `${ASSET_URL_PREFIX}${filename}`;
}

function resolveAssetFilePath(dataDir, assetUrlOrFilename) {
  if (typeof assetUrlOrFilename !== 'string' || !assetUrlOrFilename.trim()) return null;
  let filename = assetUrlOrFilename.trim();
  if (filename.startsWith(ASSET_URL_PREFIX)) {
    filename = filename.slice(ASSET_URL_PREFIX.length);
  } else if (filename.startsWith('super-asset://')) {
    try {
      const parsed = new URL(filename);
      if (parsed.hostname !== 'assets') return null;
      filename = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    } catch {
      return null;
    }
  }
  // 去掉可能附带的查询参数
  const qIdx = filename.indexOf('?');
  if (qIdx !== -1) filename = filename.slice(0, qIdx);

  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\') || !SAFE_FILENAME_RE.test(filename)) {
    return null;
  }

  const assetsDir = path.resolve(getAssetsDir(dataDir));
  const resolved = path.resolve(assetsDir, filename);
  if (!resolved.startsWith(assetsDir + path.sep)) return null;
  return resolved;
}

function externalizeProjectImageAssets(dataDir, projects) {
  if (!Array.isArray(projects)) {
    return { projects, migratedCount: 0 };
  }
  let migratedCount = 0;
  const nextProjects = projects.map((project) => {
    if (!project || !Array.isArray(project.groups)) return project;
    let projectChanged = false;
    const nextGroups = project.groups.map((group) => {
      if (!group || !Array.isArray(group.items)) return group;
      let groupChanged = false;
      const nextItems = group.items.map((item) => {
        if (item && item.type === 'image' && typeof item.value === 'string' && item.value.startsWith('data:image/')) {
          const assetUrl = saveDataUrlAsset(dataDir, item.value);
          if (assetUrl !== item.value) {
            migratedCount++;
            groupChanged = true;
            return { ...item, value: assetUrl };
          }
        }
        return item;
      });
      if (!groupChanged) return group;
      projectChanged = true;
      return { ...group, items: nextItems };
    });
    return projectChanged ? { ...project, groups: nextGroups } : project;
  });

  return {
    projects: migratedCount > 0 ? nextProjects : projects,
    migratedCount,
  };
}

function createOneTimeMigrationBackup(userDataFile) {
  if (!userDataFile || !fs.existsSync(userDataFile)) return null;
  const dir = path.dirname(userDataFile);
  const backupPath = path.join(dir, 'user-data.pre-asset-migration.bak.json');
  if (!fs.existsSync(backupPath)) {
    fs.copyFileSync(userDataFile, backupPath);
  }
  return backupPath;
}

module.exports = {
  ASSET_URL_PREFIX,
  getAssetsDir,
  parseImageDataUrl,
  saveDataUrlAsset,
  resolveAssetFilePath,
  externalizeProjectImageAssets,
  writeJsonAtomic,
  writeJsonAtomicSync,
  createOneTimeMigrationBackup,
};
