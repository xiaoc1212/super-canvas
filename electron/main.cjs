const { app, BrowserWindow, ipcMain, Menu, protocol, screen, shell, Tray } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { URL } = require('url');
const { fetchLinkMetadata } = require('./linkMetadata.cjs');
const {
  saveDataUrlAsset,
  resolveAssetFilePath,
  externalizeProjectImageAssets,
  writeJsonAtomic,
  writeJsonAtomicSync,
  createOneTimeMigrationBackup,
} = require('./assetStore.cjs');
const dataStore = require('./dataStore.cjs');
const { createSiteIconStore } = require('./siteIcon.cjs');
const { createLinkPreviewStore } = require('./linkPreview.cjs');
const { capturePage } = require('./pageCapture.cjs');
const { createAppUpdate } = require('./appUpdate.cjs');
const { createGpuCrashTracker, resolveGpuStartupMode, setManualGpuMode } = require('./gpuFallback.cjs');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'super-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true,
    },
  },
]);

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
  return;
}

const startVite = !app.isPackaged && process.argv.includes('--start-vite');
let devServerUrl = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
if (startVite || devServerUrl) {
  // Avoid reusing cached responses left behind by earlier development instances.
  app.commandLine.appendSwitch('disable-http-cache');
}

// ─── 路径配置 ───
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const USER_DATA_DIR = path.join(app.getPath('userData'), 'data');
const USER_DATA_FILE = path.join(USER_DATA_DIR, 'user-data.json');
const SETTINGS_FILE = path.join(USER_DATA_DIR, 'settings.json');
const HARNESS_ENDPOINT_FILE = path.join(USER_DATA_DIR, 'harness-endpoint.json');

let activeGpuMode = 'hardware';

if (process.platform === 'win32') {
  app.setAppUserModelId('com.openhankog.super-canvas');

  // Windows 10 2004+ can report connectivity without querying the legacy Winsock NLA provider.
  const features = app.commandLine.getSwitchValue('enable-features');
  app.commandLine.appendSwitch('enable-features', [features, 'EnableGetNetworkConnectivityHintAPI'].filter(Boolean).join(','));

  const forceSoftwareRendering = app.commandLine.hasSwitch('software-rendering');
  const retryHardwareGpu = app.commandLine.hasSwitch('retry-hardware-gpu');
  const gpuDecision = resolveGpuStartupMode({
    dataDir: USER_DATA_DIR,
    forceSoftwareRendering,
    retryHardwareGpu,
    electronVersion: process.versions.electron,
  });

  if (gpuDecision.clearedStale) {
    console.info(`[Super Canvas] Cleared stale GPU fallback marker (${gpuDecision.reason}); re-enabling hardware acceleration.`);
  }

  activeGpuMode = gpuDecision.mode;
  if (gpuDecision.mode === 'software') {
    app.disableHardwareAcceleration();
    console.info(`[Super Canvas] GPU compatibility mode enabled (${gpuDecision.reason}).`);
  } else {
    const tracker = createGpuCrashTracker({
      dataDir: USER_DATA_DIR,
      electronVersion: process.versions.electron,
    });
    app.on('child-process-gone', (_, details) => {
      try {
        if (tracker.recordChildProcessGone(details, process.uptime())) {
          console.warn('[Super Canvas] GPU crashed repeatedly within crash window. Compatibility mode will be used on the next launch.');
        }
      } catch (error) {
        console.warn('[Super Canvas] Could not save GPU compatibility mode:', error.message);
      }
    });
  }
}

// ─── Harness 请求挂起表（主进程 <-> 渲染进程桥接）───
const pendingHarnessRequests = new Map();

function isAllowedHarnessRequest(req) {
  const origin = req.headers['origin'];
  if (!origin) return true; // CLI / MCP / Python / Node 等本地 Harness 工具无 Origin 头
  try {
    const parsed = new URL(origin);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

function invokeRendererHarness(command, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      reject(new Error('Renderer window is not available'));
      return;
    }
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const timer = setTimeout(() => {
      pendingHarnessRequests.delete(requestId);
      reject(new Error('Harness bridge timeout'));
    }, 5000);

    pendingHarnessRequests.set(requestId, { resolve, reject, timer });
    mainWindow.webContents.send('harness-request', { requestId, command, payload });
  });
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

// ─── MIME 类型映射 ───
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.ttf':  'font/ttf',
  '.mp3':  'audio/mpeg',
  '.wav':  'audio/wav',
  '.ogg':  'audio/ogg',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4':  'video/mp4',
};

function ensureDataDir() {
  if (!fs.existsSync(USER_DATA_DIR)) {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  }
}

function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// ─── HTTP 代理工具函数 ───
function proxyRequest(clientReq, clientRes, targetUrl, extraHeaders = {}) {
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === 'https:';
  const lib = isHttps ? https : http;

  // 复制原始请求头，移除 host 和自定义头
  const headers = { ...clientReq.headers };
  delete headers['host'];
  delete headers['x-target-base'];
  headers['host'] = parsed.host;
  Object.assign(headers, extraHeaders);

  const options = {
    hostname: parsed.hostname,
    port: parsed.port || (isHttps ? 443 : 80),
    path: parsed.pathname + parsed.search,
    method: clientReq.method,
    headers,
  };

  const proxyReq = lib.request(options, (proxyRes) => {
    // 添加 CORS 头
    const resHeaders = { ...proxyRes.headers };
    resHeaders['access-control-allow-origin'] = '*';
    resHeaders['access-control-allow-headers'] = '*';
    resHeaders['access-control-allow-methods'] = '*';

    clientRes.writeHead(proxyRes.statusCode, resHeaders);
    proxyRes.pipe(clientRes, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error('[Proxy Error]', err.message);
    if (!clientRes.headersSent) {
      clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
    }
    clientRes.end(`Proxy Error: ${err.message}`);
  });

  // 转发请求体
  clientReq.pipe(proxyReq, { end: true });
}

// ─── 本地 HTTP 服务器 ───
function startLocalServer(port = 18923) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, `http://localhost:${port}`);

      // --- CORS Preflight ---
      if (req.method === 'OPTIONS') {
        if (url.pathname.startsWith('/api/harness/')) {
          if (!isAllowedHarnessRequest(req)) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Forbidden origin' }));
            return;
          }
          res.writeHead(204, {
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
          });
          res.end();
          return;
        }
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': '*',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Max-Age': '86400',
        });
        res.end();
        return;
      }

      // --- 本地无头 Harness 操控接口（供外部 AI / CLI / MCP 工具口语驱动画板） ---
      if (url.pathname.startsWith('/api/harness/')) {
        if (!isAllowedHarnessRequest(req)) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Forbidden cross-origin request' }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/harness/status') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, app: 'super-canvas', ready: Boolean(mainWindow && !mainWindow.isDestroyed()), gpuMode: activeGpuMode }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/harness/snapshot') {
          const groupId = url.searchParams.get('groupId') || undefined;
          invokeRendererHarness('snapshot', { groupId })
            .then((result) => {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: true, data: result }));
            })
            .catch((err) => {
              res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: err.message }));
            });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/harness/actions') {
          readJsonBody(req)
            .then((body) => invokeRendererHarness('actions', body))
            .then((result) => {
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: true, data: result }));
            })
            .catch((err) => {
              res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: err.message }));
            });
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Unknown harness endpoint' }));
        return;
      }

      // --- 本地网页链接元数据抓取（替代易触发 429 限流的第三方 Microlink） ---
      if (req.method === 'GET' && url.pathname === '/api/link-preview') {
        if (!isAllowedHarnessRequest(req)) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Forbidden origin' }));
          return;
        }
        const target = url.searchParams.get('url') || '';
        fetchLinkMetadata(target)
          .then((result) => {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result));
          })
          .catch((err) => {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, blocked: false, error: err?.message || 'Fetch failed' }));
          });
        return;
      }

      // --- B站图片代理 ---
      if (url.pathname.startsWith('/api/bilibili-image/')) {
        const imagePath = url.pathname.replace('/api/bilibili-image', '');
        proxyRequest(req, res, `https://i0.hdslb.com${imagePath}`, {
          'Referer': 'https://www.bilibili.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        });
        return;
      }

      // --- B站 API 代理 ---
      if (url.pathname.startsWith('/api/bilibili/')) {
        const apiPath = url.pathname.replace('/api/bilibili', '') + url.search;
        proxyRequest(req, res, `https://api.bilibili.com${apiPath}`, {
          'Referer': 'https://www.bilibili.com',
          'Origin': 'https://www.bilibili.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        });
        return;
      }

      // --- 静态文件服务 ---
      let decodedPathname = url.pathname;
      try {
        decodedPathname = decodeURIComponent(url.pathname);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad Request');
        return;
      }

      let filePath = path.resolve(DIST_DIR, '.' + decodedPathname);
      if (!filePath.startsWith(DIST_DIR)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
        return;
      }

      // SPA 回退：如果路径不存在或者是目录，返回 index.html
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const indexPath = path.join(filePath, 'index.html');
        if (fs.existsSync(indexPath) && indexPath.startsWith(DIST_DIR)) {
          filePath = indexPath;
        } else {
          filePath = path.join(DIST_DIR, 'index.html');
        }
      }

      if (!fs.existsSync(filePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      const stream = fs.createReadStream(filePath);
      res.writeHead(200, { 'Content-Type': contentType });
      stream.pipe(res);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(500);
        }
        res.end('Internal Server Error');
      });
    });

    server.listen(port, '127.0.0.1', () => {
      console.log(`[超级画板] 本地服务已启动: http://127.0.0.1:${port}`);
      resolve(port);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        // 端口被占用，尝试下一个
        console.log(`[超级画板] 端口 ${port} 被占用，尝试 ${port + 1}...`);
        server.close();
        resolve(startLocalServer(port + 1));
      } else {
        reject(err);
      }
    });
  });
}

// ─── IPC 数据持久化（串行异步原子写盘 + 图片本地资产外置）───
let userDataWriteQueue = Promise.resolve();
// 读到完好的存档（或确认是首次使用）之前一律不写盘，避免覆盖损坏但仍可抢救的文件
let userDataWritable = false;
let syncSaveCount = 0;
let startFreshRequested = false;

/** 备份失败不能阻止保存，但要留下记录 */
function backupBeforeWrite() {
  try {
    dataStore.ensureDailyBackup(USER_DATA_DIR);
  } catch (err) {
    console.error('[每日备份失败]', err);
  }
}

function setupIPC() {
  // 加载用户数据（首次检测到历史 Base64 图片时自动安全备份并外置到 assets/）
  ipcMain.handle('load-user-data', () => {
    ensureDataDir();
    userDataWritable = false;
    const result = dataStore.readWorkspace(USER_DATA_DIR);
    if (result.status === 'damaged' && !(startFreshRequested && !fs.existsSync(USER_DATA_FILE))) {
      console.error('[数据读取失败]', result.error);
      return result;
    }
    startFreshRequested = false;
    userDataWritable = true;
    if (result.status !== 'ok') return { status: 'missing' };

    backupBeforeWrite();
    try {
      const { projects: migrated, migratedCount } = externalizeProjectImageAssets(USER_DATA_DIR, result.data);
      if (migratedCount > 0) {
        createOneTimeMigrationBackup(USER_DATA_FILE);
        writeJsonAtomicSync(USER_DATA_FILE, migrated);
        console.info(`[超级画板] 已自动外置 ${migratedCount} 张历史图片到本地 assets 目录`);
      }
      return { status: 'ok', data: migrated };
    } catch (err) {
      // 图片外置失败不影响内容本身，仍使用已读取的数据
      console.error('[图片外置失败]', err);
      return result;
    }
  });

  // 异步原子保存用户数据（不阻塞主进程事件循环，且串行化避免并发写竞争）
  ipcMain.handle('save-user-data', (_, data) => {
    if (!userDataWritable) return false;
    ensureDataDir();
    const startedAt = syncSaveCount;
    const task = userDataWriteQueue.then(async () => {
      if (!userDataWritable || startedAt !== syncSaveCount) return false;
      try {
        backupBeforeWrite();
        const payload = Array.isArray(data)
          ? externalizeProjectImageAssets(USER_DATA_DIR, data).projects
          : data;
        await writeJsonAtomic(USER_DATA_FILE, payload, () => userDataWritable && startedAt === syncSaveCount);
        return true;
      } catch (err) {
        console.error('[数据保存失败]', err);
        return false;
      }
    });
    userDataWriteQueue = task.then(() => undefined, () => undefined);
    return task;
  });

  // 窗口关闭前同步兜底刷盘（仅在仍有未落盘防抖变更时触发）
  ipcMain.on('save-user-data-sync', (event, data) => {
    if (!userDataWritable) {
      event.returnValue = false;
      return;
    }
    ensureDataDir();
    try {
      syncSaveCount++;
      backupBeforeWrite();
      const payload = Array.isArray(data)
        ? externalizeProjectImageAssets(USER_DATA_DIR, data).projects
        : data;
      writeJsonAtomicSync(USER_DATA_FILE, payload);
      event.returnValue = true;
    } catch (err) {
      console.error('[退出刷盘失败]', err);
      event.returnValue = false;
    }
  });

  // 备份、恢复与重新开始：完成后由界面重新加载，再次读取成功才恢复写盘
  ipcMain.handle('list-backups', () => dataStore.listBackups(USER_DATA_DIR));
  ipcMain.handle('restore-backup', async (_, name) => {
    const wasWritable = userDataWritable;
    userDataWritable = false;
    try {
      await userDataWriteQueue;
      dataStore.restoreBackup(USER_DATA_DIR, name);
    } catch (err) {
      userDataWritable = wasWritable;
      throw err;
    }
  });
  ipcMain.handle('start-fresh', () => {
    // 仅在存档无法读取时可用
    if (userDataWritable) throw new Error('当前存档正常，无需重新开始');
    dataStore.setAsideDamagedWorkspace(USER_DATA_DIR);
    startFreshRequested = true;
  });
  ipcMain.handle('open-data-folder', () => shell.openPath(USER_DATA_DIR));

  // 回收站很少写入，用同步方式确保删除后立刻关窗也不会丢
  ipcMain.on('load-trash', (event) => {
    ensureDataDir();
    try {
      event.returnValue = dataStore.readTrash(USER_DATA_DIR);
    } catch (err) {
      console.error('[回收站读取失败]', err);
      event.returnValue = [];
    }
  });
  ipcMain.on('save-trash', (event, entries) => {
    ensureDataDir();
    try {
      dataStore.writeTrash(USER_DATA_DIR, entries);
      event.returnValue = true;
    } catch (err) {
      console.error('[回收站保存失败]', err);
      event.returnValue = false;
    }
  });

  // 将粘贴/上传的本地图片立即外置为 assets/ 文件，返回 super-asset://assets/<hash>.<ext>
  ipcMain.handle('save-image-asset', (_, dataUrl) => {
    ensureDataDir();
    try {
      return saveDataUrlAsset(USER_DATA_DIR, dataUrl);
    } catch (err) {
      console.error('[图片资产保存失败]', err);
      return dataUrl;
    }
  });

  // 加载设置
  ipcMain.handle('load-settings', () => {
    ensureDataDir();
    if (fs.existsSync(SETTINGS_FILE)) {
      try {
        return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      } catch {
        return null;
      }
    }
    return null;
  });

  // 保存设置（合并已有字段，原子写盘防止损坏）
  ipcMain.handle('save-settings', (_, settings) => {
    ensureDataDir();
    try {
      let existing = {};
      if (fs.existsSync(SETTINGS_FILE)) {
        try {
          existing = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')) || {};
        } catch {
          existing = {};
        }
      }
      const merged = settings && typeof settings === 'object' ? { ...existing, ...settings } : settings;
      writeJsonAtomicSync(SETTINGS_FILE, merged);
      return true;
    } catch {
      return false;
    }
  });

  // 获取用户数据目录路径（给前端显示用）
  ipcMain.handle('get-data-path', () => USER_DATA_DIR);

  // 打开外部链接（仅允许 http / https）
  ipcMain.handle('open-external', (_, url) => {
    if (isSafeExternalUrl(url)) {
      return shell.openExternal(url);
    }
  });

  // 本地抓取网页链接预览元数据（OpenGraph / Title / Description / 封面图）
  ipcMain.handle('fetch-link-metadata', (_, url) => fetchLinkMetadata(url));

  // 获取并缓存网站图标，返回 super-asset:// 地址或 null
  const getSiteIcon = createSiteIconStore({ dataDir: USER_DATA_DIR });
  ipcMain.handle('get-site-icon', (_, url) => {
    ensureDataDir();
    return getSiteIcon(url);
  });

  // 网址预览：结果与图片都缓存在本机
  const linkPreviews = createLinkPreviewStore({ dataDir: USER_DATA_DIR, fetchMetadata: fetchLinkMetadata, capturePage });
  ipcMain.handle('get-link-preview', (_, url, force) => {
    ensureDataDir();
    return linkPreviews.getPreview(url, { force: force === true });
  });
  ipcMain.handle('get-preview-image', (_, imageUrl, pageUrl, force) => {
    ensureDataDir();
    return linkPreviews.getImage(imageUrl, pageUrl, { force: force === true });
  });

  // 接收渲染进程返回的 Harness 执行结果
  ipcMain.on('harness-response', (_, message) => {
    if (!message || !message.requestId) return;
    const pending = pendingHarnessRequests.get(message.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingHarnessRequests.delete(message.requestId);
    if (message.error) {
      pending.reject(new Error(message.error));
    } else {
      pending.resolve(message.result);
    }
  });
}

function resolveWindowIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'dist', 'icon.png'),
    path.join(__dirname, '..', 'public', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function resolveStartupBgColor() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      if (settings && settings.theme === 'dark') return '#14151a';
    }
  } catch {
    // ignore
  }
  return '#dbdee7';
}

// ─── 窗口创建 ───
let mainWindow = null;
let localServerPort = null;
let tray = null;

async function createWindow() {
  if (!localServerPort) {
    localServerPort = await startLocalServer();
    try {
      ensureDataDir();
      fs.writeFileSync(
        HARNESS_ENDPOINT_FILE,
        JSON.stringify({ baseUrl: `http://127.0.0.1:${localServerPort}/api/harness`, updatedAt: new Date().toISOString() }, null, 2),
        'utf-8'
      );
    } catch {
      // ignore
    }
  }

  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1400, Math.round(workArea.width * 0.9));
  const height = Math.min(900, Math.round(workArea.height * 0.9));
  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(800, width),
    minHeight: Math.min(600, height),
    center: true,
    fullscreenable: false,
    show: false,
    backgroundColor: resolveStartupBgColor(),
    title: '超级画板',
    icon: resolveWindowIcon(),
    frame: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
  });

  // 隐藏菜单栏
  mainWindow.setMenuBarVisibility(false);

  // 拦截 window.open / target="_blank"，统一使用系统浏览器打开安全的外部链接
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    // 网页截图用的后台窗口不应让软件继续驻留
    BrowserWindow.getAllWindows().forEach((window) => window.destroy());
  });

  if (devServerUrl) {
    // 开发模式：加载 Vite dev server
    await mainWindow.loadURL(devServerUrl);
    if (process.env.OPEN_DEVTOOLS === '1') {
      mainWindow?.webContents.openDevTools();
    }
  } else {
    // 生产模式：使用本地服务器加载打包文件
    await mainWindow.loadURL(`http://127.0.0.1:${localServerPort}`);
  }
}

// ─── App 生命周期 ───
function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (mainWindow.isVisible()) mainWindow.focus();
}

function relaunchWithGpuMode(mode) {
  try {
    setManualGpuMode(USER_DATA_DIR, mode, process.versions.electron);
  } catch (error) {
    console.warn('[Super Canvas] Failed to update GPU mode before relaunch:', error.message);
  }
  const cleanArgs = process.argv.slice(1).filter((arg) => arg !== '--retry-hardware-gpu' && arg !== '--software-rendering');
  const nextArgs = mode === 'hardware' ? [...cleanArgs, '--retry-hardware-gpu'] : cleanArgs;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.once('closed', () => app.relaunch({ args: nextArgs }));
    mainWindow.close();
  } else {
    app.relaunch({ args: nextArgs });
    app.quit();
  }
}

function createSystemTray() {
  const iconPath = resolveWindowIcon();
  if (!iconPath) return;

  try {
    tray = new Tray(iconPath);
    tray.setToolTip(activeGpuMode === 'software' ? '超级画板（兼容软渲染模式）' : '超级画板');
    tray.on('click', focusMainWindow);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开超级画板', click: focusMainWindow },
      { type: 'separator' },
      activeGpuMode === 'software'
        ? { label: '恢复显卡硬件加速并重启', click: () => relaunchWithGpuMode('hardware') }
        : { label: '切换兼容软渲染模式并重启', click: () => relaunchWithGpuMode('software') },
      { type: 'separator' },
      { label: '退出', role: 'quit' },
    ]));
  } catch (error) {
    tray?.destroy();
    tray = null;
    console.warn('[超级画板] 无法创建系统托盘图标', error);
  }
}

/** 用户点击更新后执行；界面会先把内容存好再发起，关闭和刷新前还会再兜底保存一次 */
function setupAppUpdate(root, viteServer) {
  const appUpdate = createAppUpdate({
    root,
    onChange: (status) => mainWindow?.webContents.send('update-status', status),
  });
  appUpdate.start();
  app.on('will-quit', appUpdate.stop);
  ipcMain.handle('get-update-status', () => appUpdate.getStatus());
  ipcMain.handle('apply-update', () => {
    const status = appUpdate.getStatus();
    if (!status || !mainWindow) return false;
    if (status.restart) {
      mainWindow.once('closed', () => app.relaunch({ args: process.argv.slice(1).filter((arg) => arg !== '--retry-hardware-gpu') }));
      mainWindow.close();
    } else {
      viteServer.moduleGraph.invalidateAll();
      appUpdate.markLoaded();
      mainWindow.webContents.reload();
    }
    return true;
  });
}

app.on('second-instance', focusMainWindow);
app.on('will-quit', () => tray?.destroy());

function handleStartupError(error) {
  console.error('[超级画板] 启动失败', error);
  app.exit(1);
}

app.whenReady().then(async () => {
  ensureDataDir();

  // 注册本地图片资产协议（开发版 3333 与生产版 18923 通用，无关端口）
  protocol.handle('super-asset', async (request) => {
    const filePath = resolveAssetFilePath(USER_DATA_DIR, request.url);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const data = await fs.promises.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Internal Server Error', { status: 500 });
    }
  });

  if (startVite) {
    // The primary Electron process owns Vite, so repeated launches never touch port 3333.
    const { createServer } = await import('vite');
    const root = path.resolve(__dirname, '..');
    // 源码变化不会直接影响正在使用的界面，由用户点击更新后才加载
    const viteServer = await createServer({ root, server: { hmr: false, watch: null } });
    await viteServer.listen();
    setupAppUpdate(root, viteServer);
    devServerUrl = viteServer.resolvedUrls?.local[0];
    if (!devServerUrl) throw new Error('Vite did not provide a local URL');
  }

  setupIPC();
  await createWindow();

  if (process.platform === 'win32') createSystemTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow().catch(handleStartupError);
    }
  });
}).catch(handleStartupError);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
