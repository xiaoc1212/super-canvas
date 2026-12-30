/**
 * linkPreview.cjs — 网址预览的本机缓存
 *
 * 标题、描述和预览图只获取一次，之后直接读本机。网站没有提供预览图时，
 * 用隔离的后台窗口打开网页并截图。手动刷新会重新获取。
 */
const fs = require('fs');
const path = require('path');
const { isPublicHttpUrl, isBlockedTitle } = require('./linkMetadata.cjs');
const { saveDataUrlAsset, resolveAssetFilePath, writeJsonAtomicSync } = require('./assetStore.cjs');
const { sniffImageMime } = require('./siteIcon.cjs');

const CACHE_FILE = 'link-previews.json';
const RETRY_FAILED_AFTER_MS = 24 * 60 * 60 * 1000;
const RETRY_BUSY_AFTER_MS = 10 * 60 * 1000;
/** 这些状态表示网站临时要求验证或限流，过一会儿往往就能读取 */
const BUSY_STATUSES = new Set([202, 429, 503]);
const IMAGE_TIMEOUT_MS = 10000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PARALLEL_IMAGES = 4;

const toDataUrl = (buffer, mime) => `data:${mime};base64,${buffer.toString('base64')}`;

async function downloadImage(imageUrl, pageUrl) {
  const res = await fetch(imageUrl, {
    redirect: 'follow',
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
      ...(isPublicHttpUrl(pageUrl) ? { Referer: `${new URL(pageUrl).origin}/` } : {}),
    },
  });
  if (!res.ok || !isPublicHttpUrl(res.url || imageUrl)) return null;
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > MAX_IMAGE_BYTES) return null;
    chunks.push(Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);
  const mime = sniffImageMime(buffer);
  return mime ? toDataUrl(buffer, mime) : null;
}

/** 限制同时进行的任务数，避免一次打开很多卡片时挤占网络 */
function createLimiter(limit) {
  let running = 0;
  const waiting = [];
  const next = () => {
    if (running >= limit || waiting.length === 0) return;
    running++;
    const { task, resolve, reject } = waiting.shift();
    Promise.resolve().then(task).then(resolve, reject).finally(() => {
      running--;
      next();
    });
  };
  return (task) => new Promise((resolve, reject) => {
    waiting.push({ task, resolve, reject });
    next();
  });
}

/**
 * @param {{
 *   dataDir: string,
 *   fetchMetadata: (url: string) => Promise<any>,
 *   capturePage?: (url: string) => Promise<{ title: string, dataUrl: string } | null>,
 *   fetchImage?: (imageUrl: string, pageUrl: string) => Promise<string | null>,
 *   now?: () => number,
 * }} options
 */
function createLinkPreviewStore({ dataDir, fetchMetadata, capturePage, fetchImage = downloadImage, now = Date.now }) {
  const cacheFile = path.join(dataDir, CACHE_FILE);
  const pending = new Map();
  const runImage = createLimiter(MAX_PARALLEL_IMAGES);
  const runCapture = createLimiter(1);
  let cache = null;

  function readCache() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
      cache = { pages: { ...parsed.pages }, images: { ...parsed.images } };
    } catch {
      cache = { pages: {}, images: {} }; // 缓存缺失或损坏时重新获取即可
    }
    return cache;
  }

  function remember(section, key, value) {
    const current = readCache();
    cache = { ...current, [section]: { ...current[section], [key]: { ...value, checkedAt: now() } } };
    writeJsonAtomicSync(cacheFile, cache);
  }

  const lookup = (section, key) => (Object.hasOwn(readCache()[section], key) ? readCache()[section][key] : null);
  const assetExists = (asset) => Boolean(asset) && fs.existsSync(resolveAssetFilePath(dataDir, asset) ?? '');
  const isRecent = (entry) => now() - entry.checkedAt < (BUSY_STATUSES.has(entry.result?.status) ? RETRY_BUSY_AFTER_MS : RETRY_FAILED_AFTER_MS);

  function once(key, task) {
    if (!pending.has(key)) pending.set(key, task().finally(() => pending.delete(key)));
    return pending.get(key);
  }

  async function loadPage(url) {
    const meta = await fetchMetadata(url).catch((err) => ({ ok: false, error: err.message }));
    if (meta.ok && meta.thumbnailUrl) return meta;
    const captured = capturePage ? await runCapture(() => capturePage(url)).catch(() => null) : null;
    if (!captured || isBlockedTitle(captured.title)) return meta;
    return {
      ok: true,
      title: meta.title || captured.title,
      description: meta.description || '',
      thumbnailUrl: saveDataUrlAsset(dataDir, captured.dataUrl),
      source: 'capture',
    };
  }

  async function getPreview(rawUrl, { force = false } = {}) {
    if (!isPublicHttpUrl(rawUrl)) return { ok: false, error: '无效或不允许的链接地址' };
    const url = rawUrl.trim();
    const cached = lookup('pages', url);
    if (cached && !force) {
      const thumbnail = cached.result.thumbnailUrl;
      const isUsable = !thumbnail?.startsWith('super-asset:') || assetExists(thumbnail);
      if (isUsable && (cached.result.ok || isRecent(cached))) return cached.result;
    }
    return once(`page:${url}`, async () => {
      const result = await loadPage(url);
      // 刷新失败时保留之前成功的结果
      if (!result.ok && cached?.result.ok) return cached.result;
      remember('pages', url, { result });
      return result;
    });
  }

  async function getImage(imageUrl, pageUrl, { force = false } = {}) {
    if (typeof imageUrl !== 'string') return null;
    if (imageUrl.startsWith('super-asset:')) return assetExists(imageUrl) ? imageUrl : null;
    if (!isPublicHttpUrl(imageUrl)) return null;
    const cached = lookup('images', imageUrl);
    if (cached && !force) {
      if (assetExists(cached.asset)) return cached.asset;
      if (!cached.asset && isRecent(cached)) return null;
    }
    return once(`image:${imageUrl}`, async () => {
      const dataUrl = await runImage(() => fetchImage(imageUrl, pageUrl)).catch(() => null);
      const asset = dataUrl ? saveDataUrlAsset(dataDir, dataUrl) : null;
      if (!asset && assetExists(cached?.asset)) return cached.asset;
      remember('images', imageUrl, { asset });
      return asset;
    });
  }

  return { getPreview, getImage };
}

module.exports = { createLinkPreviewStore };
