const { URL } = require('url');

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

const MAX_HTML_BYTES = 1.5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8500;

const BLOCKED_TITLE_PATTERNS = [
  /^just a moment/i,
  /^attention required/i,
  /^access denied/i,
  /^403 forbidden/i,
  /^robot or human/i,
  /^are you a robot/i,
  /^verify you are human/i,
  /^security check/i,
  /^ddos-guard/i,
  /^请进行验证/,
  /^京东验证$/,
  /^安全验证/,
];

function isPrivateHostname(hostname) {
  const lower = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.localhost')) return true;
  if (lower === '::1' || lower === '0:0:0:0:0:0:0:1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function isPublicHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return !isPrivateHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input) {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttributes(tag) {
  const attrs = {};
  const regex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = regex.exec(tag)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = val;
  }
  return attrs;
}

function resolveCandidateUrl(raw, baseUrl) {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /^data:|^javascript:/i.test(trimmed)) return undefined;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return undefined;
    return resolved.toString();
  } catch {
    return undefined;
  }
}

const isBlockedTitle = (title) => BLOCKED_TITLE_PATTERNS.some((re) => re.test(String(title || '').trim()));

function isBlockedChallengePage(statusCode, title, html) {
  if (statusCode === 401 || statusCode === 403 || statusCode === 429 || statusCode === 503) {
    return true;
  }
  const trimmedHtml = (html || '').trim();
  if (statusCode === 202 && trimmedHtml.length < 4000) return true;
  if (isBlockedTitle(title)) return true;
  if (
    trimmedHtml.length < 16000 &&
    /cf-browser-verification|challenge-platform|aws-waf|captcha/i.test(trimmedHtml) &&
    !title
  ) {
    return true;
  }
  return false;
}

function extractHtmlMetadata(html, baseUrl, statusCode = 200) {
  const safeHtml = typeof html === 'string' ? html : '';
  const headMatch = safeHtml.match(/<head[\s\S]*?<\/head>/i);
  const scanArea = headMatch ? headMatch[0] : safeHtml.slice(0, 120000);

  const metaByProp = new Map();
  const metaTagRegex = /<meta\b[^>]*>/gi;
  let m;
  while ((m = metaTagRegex.exec(scanArea)) !== null) {
    const attrs = parseAttributes(m[0]);
    const key = (attrs.property || attrs.name || '').toLowerCase().trim();
    const content = attrs.content ? decodeHtmlEntities(attrs.content) : '';
    if (key && content && !metaByProp.has(key)) {
      metaByProp.set(key, content);
    }
  }

  let fallbackIcon;
  const linkTagRegex = /<link\b[^>]*>/gi;
  while ((m = linkTagRegex.exec(scanArea)) !== null) {
    const attrs = parseAttributes(m[0]);
    const rel = (attrs.rel || '').toLowerCase();
    if (rel.includes('apple-touch-icon') && attrs.href && !fallbackIcon) {
      fallbackIcon = resolveCandidateUrl(decodeHtmlEntities(attrs.href), baseUrl);
    }
  }

  const titleMatch = scanArea.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitleTag = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

  const title =
    metaByProp.get('og:title') ||
    metaByProp.get('twitter:title') ||
    rawTitleTag ||
    '';

  const description =
    metaByProp.get('og:description') ||
    metaByProp.get('twitter:description') ||
    metaByProp.get('description') ||
    '';

  const rawImage =
    metaByProp.get('og:image:secure_url') ||
    metaByProp.get('og:image') ||
    metaByProp.get('twitter:image') ||
    metaByProp.get('twitter:image:src') ||
    '';

  const thumbnailUrl = resolveCandidateUrl(rawImage, baseUrl) || fallbackIcon || '';
  const blocked = isBlockedChallengePage(statusCode, title || rawTitleTag, safeHtml);

  if (blocked) {
    return { blocked: true, title: '', description: '', thumbnailUrl: '' };
  }

  return {
    blocked: false,
    title,
    description,
    thumbnailUrl,
  };
}

/** 网页声明的图标地址，优先选择适合小尺寸显示的常规图标 */
function extractIconUrls(html, baseUrl) {
  const icons = [];
  for (const tag of String(html || '').match(/<link\b[^>]*>/gi) || []) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
    const isTouchIcon = rel.includes('apple-touch-icon');
    if (!rel.includes('icon') && !isTouchIcon) continue;
    const url = resolveCandidateUrl(decodeHtmlEntities(attrs.href), baseUrl);
    if (url) icons.push({ url, rank: isTouchIcon ? 1 : 0 });
  }
  return icons.sort((a, b) => a.rank - b.rank).map((icon) => icon.url);
}

async function readTextCapped(response, maxBytes = MAX_HTML_BYTES) {
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      total += value.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/** 网站官方提供的预览接口（oEmbed），网页本身要求人机验证时也能正常使用 */
const OFFICIAL_OEMBED = {
  'sketchfab.com': 'https://sketchfab.com/oembed',
  'youtube.com': 'https://www.youtube.com/oembed',
  'youtu.be': 'https://www.youtube.com/oembed',
  'vimeo.com': 'https://vimeo.com/api/oembed.json',
  'spotify.com': 'https://open.spotify.com/oembed',
  'soundcloud.com': 'https://soundcloud.com/oembed',
  'flickr.com': 'https://www.flickr.com/services/oembed/',
  'pinterest.com': 'https://www.pinterest.com/oembed.json',
};

/** 这些网站的网页只写通用标题，官方接口的内容更准确 */
const OEMBED_FIRST = /(^|\.)(youtube\.com|youtu\.be|spotify\.com|pinterest\.com)$/;

function getOfficialOembed(url) {
  const { hostname } = new URL(url);
  const site = Object.keys(OFFICIAL_OEMBED).find((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  return site ? OFFICIAL_OEMBED[site] : null;
}

/** 优先问网站自己的接口，没有时才用公共的 noembed */
async function fetchOembedFallback(url) {
  const official = getOfficialOembed(url);
  return (official && await requestOembed(official, url)) || requestOembed('https://noembed.com/embed', url);
}

async function requestOembed(endpoint, url) {
  try {
    const res = await fetch(`${endpoint}?format=json&url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(6000),
      headers: { Accept: 'application/json', 'User-Agent': DEFAULT_HEADERS['User-Agent'] },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.error) return null;
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const thumbnailUrl = typeof data.thumbnail_url === 'string' ? data.thumbnail_url.trim() : '';
    if (!title && !thumbnailUrl) return null;
    return {
      ok: true,
      title,
      description: typeof data.author_name === 'string' ? `by ${data.author_name}` : '',
      thumbnailUrl,
      source: 'oembed',
    };
  } catch {
    return null;
  }
}

async function fetchBilibiliMetadata(url) {
  const bvMatch = url.match(/(BV[a-zA-Z0-9]+)/);
  if (!bvMatch) return null;
  try {
    const res = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvMatch[1]}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Referer: 'https://www.bilibili.com',
        Origin: 'https://www.bilibili.com',
        'User-Agent': DEFAULT_HEADERS['User-Agent'],
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.code === 0 && json.data) {
      return {
        ok: true,
        title: json.data.title || '',
        description: json.data.desc || '',
        thumbnailUrl: json.data.pic ? String(json.data.pic).replace(/^http:/, 'https:') : '',
        source: 'bilibili',
      };
    }
  } catch {
    // fall through
  }
  return null;
}

async function fetchLinkMetadata(rawUrl) {
  if (!isPublicHttpUrl(rawUrl)) {
    return { ok: false, blocked: false, error: '无效或不允许的链接地址' };
  }

  const targetUrl = rawUrl.trim();
  const parsed = new URL(targetUrl);
  const host = parsed.hostname.toLowerCase();

  if (host.includes('bilibili.com')) {
    const bili = await fetchBilibiliMetadata(targetUrl);
    if (bili) return bili;
  }

  if (OEMBED_FIRST.test(host)) {
    const oembed = await fetchOembedFallback(targetUrl);
    if (oembed?.thumbnailUrl) return oembed;
  }

  try {
    const res = await fetch(targetUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: DEFAULT_HEADERS,
    });

    const finalUrl = res.url || targetUrl;
    if (!isPublicHttpUrl(finalUrl)) {
      return { ok: false, blocked: false, error: '重定向地址不允许访问' };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml') && !contentType.includes('text/plain')) {
      if (contentType.startsWith('image/')) {
        return { ok: true, title: parsed.hostname, description: '', thumbnailUrl: finalUrl, source: 'direct' };
      }
      return { ok: false, blocked: false, error: `不支持的内容类型 (${contentType})` };
    }

    const html = await readTextCapped(res);
    const meta = extractHtmlMetadata(html, finalUrl, res.status);

    if (meta.blocked) {
      const oembed = await fetchOembedFallback(targetUrl);
      if (oembed) return oembed;
      return {
        ok: false,
        blocked: true,
        status: res.status,
        error: '目标网站开启了防抓取保护，可双击手动编辑标题',
      };
    }

    if (meta.title || meta.description || meta.thumbnailUrl) {
      const official = !meta.thumbnailUrl && getOfficialOembed(targetUrl);
      const oembed = official ? await requestOembed(official, targetUrl) : null;
      return {
        ok: true,
        title: meta.title || oembed?.title || '',
        description: meta.description || oembed?.description || '',
        thumbnailUrl: meta.thumbnailUrl || oembed?.thumbnailUrl || '',
        source: 'direct',
      };
    }

    const oembed = await fetchOembedFallback(targetUrl);
    if (oembed) return oembed;

    return { ok: false, blocked: false, status: res.status, error: '未解析到网页预览信息' };
  } catch (err) {
    const oembed = await fetchOembedFallback(targetUrl);
    if (oembed) return oembed;
    return {
      ok: false,
      blocked: false,
      error: err?.name === 'TimeoutError' ? '抓取超时' : (err?.message || '网络请求失败'),
    };
  }
}

module.exports = {
  isPublicHttpUrl,
  decodeHtmlEntities,
  extractHtmlMetadata,
  extractIconUrls,
  isBlockedTitle,
  fetchLinkMetadata,
};
