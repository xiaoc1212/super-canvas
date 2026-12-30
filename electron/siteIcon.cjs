/**
 * siteIcon.cjs — 直接从目标网站获取图标并缓存到本机 assets/，不经过第三方图标服务
 */
const fs = require('fs');
const path = require('path');
const { isPublicHttpUrl, extractIconUrls } = require('./linkMetadata.cjs');
const { saveDataUrlAsset, resolveAssetFilePath, writeJsonAtomicSync } = require('./assetStore.cjs');

const CACHE_FILE = 'site-icons.json';
const RETRY_FAILED_AFTER_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 6000;
const MAX_PAGE_BYTES = 300 * 1024;
const MAX_ICON_BYTES = 512 * 1024;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
};

/** 以文件内容判断类型；很多网站返回的 Content-Type 不可信 */
function sniffImageMime(buffer) {
  if (buffer.length < 4) return null;
  const hex = buffer.subarray(0, 4).toString('hex');
  if (hex === '89504e47') return 'image/png';
  if (hex === '00000100') return 'image/x-icon';
  if (hex.startsWith('ffd8ff')) return 'image/jpeg';
  if (hex === '47494638') return 'image/gif';
  if (hex === '52494646' && buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  const head = buffer.subarray(0, 500).toString('utf-8').trimStart();
  return /^(<\?xml[\s\S]*?)?(<!--[\s\S]*?-->\s*)?(<!DOCTYPE svg[\s\S]*?>\s*)?<svg[\s>]/i.test(head) ? 'image/svg+xml' : null;
}

async function download(url, maxBytes, { truncate = false } = {}) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok || !isPublicHttpUrl(res.url || url)) return null;
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    chunks.push(Buffer.from(chunk));
    total += chunk.length;
    if (total > maxBytes) {
      if (!truncate) return null;
      break;
    }
  }
  return { buffer: Buffer.concat(chunks), url: res.url || url };
}

async function downloadSiteIcon(origin) {
  const candidates = [];
  try {
    const page = await download(origin, MAX_PAGE_BYTES, { truncate: true });
    if (page) candidates.push(...extractIconUrls(page.buffer.toString('utf-8'), page.url));
  } catch {
    // 首页打不开时仍尝试默认图标地址
  }
  candidates.push(new URL('/favicon.ico', origin).toString());
  for (const candidate of [...new Set(candidates)].filter(isPublicHttpUrl).slice(0, 4)) {
    try {
      const icon = await download(candidate, MAX_ICON_BYTES);
      const mime = icon && sniffImageMime(icon.buffer);
      if (mime) return `data:${mime};base64,${icon.buffer.toString('base64')}`;
    } catch {
      // 继续尝试下一个候选地址
    }
  }
  return null;
}

/** @param {{ dataDir: string, fetchIcon?: (origin: string) => Promise<string | null>, now?: () => number }} options */
function createSiteIconStore({ dataDir, fetchIcon = downloadSiteIcon, now = Date.now }) {
  const cacheFile = path.join(dataDir, CACHE_FILE);
  const pending = new Map();
  let cache = null;

  function readCache() {
    if (cache) return cache;
    try {
      const parsed = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
      cache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      cache = {}; // 缓存缺失或损坏时重新获取即可
    }
    return cache;
  }

  return async function getSiteIcon(rawUrl) {
    if (!isPublicHttpUrl(rawUrl)) return null;
    const { origin, host } = new URL(rawUrl.trim());
    const cached = Object.hasOwn(readCache(), host) ? readCache()[host] : null;
    if (cached?.asset && fs.existsSync(resolveAssetFilePath(dataDir, cached.asset) ?? '')) return cached.asset;
    if (cached && !cached.asset && now() - cached.checkedAt < RETRY_FAILED_AFTER_MS) return null;

    if (!pending.has(host)) {
      pending.set(host, fetchIcon(origin).catch(() => null).then((dataUrl) => {
        const asset = dataUrl ? saveDataUrlAsset(dataDir, dataUrl) : null;
        cache = { ...readCache(), [host]: { asset, checkedAt: now() } };
        writeJsonAtomicSync(cacheFile, cache);
        return asset;
      }).finally(() => pending.delete(host)));
    }
    return pending.get(host);
  };
}

module.exports = { createSiteIconStore, downloadSiteIcon, sniffImageMime };
