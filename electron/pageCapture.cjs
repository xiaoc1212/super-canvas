/**
 * pageCapture.cjs — 在隔离的后台窗口里打开网页并截图
 *
 * 使用临时会话：没有登录信息，不接触软件数据，不允许弹窗、下载、权限请求和访问内网地址。
 */
const { BrowserWindow, session } = require('electron');
const { isPublicHttpUrl } = require('./linkMetadata.cjs');

const VIEWPORT = { width: 1280, height: 800 };
const LOAD_TIMEOUT_MS = 15000;
const SETTLE_MS = 1500;
const OUTPUT_WIDTH = 800;
const JPEG_QUALITY = 82;
const CAPTURE_TIMEOUT_MS = 5000;
const MIN_CONTRAST = 6;

let captureSession = null;

function getCaptureSession() {
  if (captureSession) return captureSession;
  captureSession = session.fromPartition('link-preview'); // 不带 persist: 前缀，仅存在于内存
  captureSession.setPermissionRequestHandler((_, __, callback) => callback(false));
  captureSession.setPermissionCheckHandler(() => false);
  captureSession.on('will-download', (event) => event.preventDefault());
  captureSession.webRequest.onBeforeRequest((details, callback) => {
    const isRemote = /^(https?|wss?):/i.test(details.url);
    callback({ cancel: isRemote ? !isPublicHttpUrl(details.url.replace(/^ws/i, 'http')) : !/^(data|blob|about):/i.test(details.url) });
  });
  return captureSession;
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 明暗几乎没有变化，说明页面空白或只有零星文字，不值得当预览图 */
function isNearlyBlank(image) {
  const pixels = image.resize({ width: 64, height: 40 }).toBitmap();
  const luminance = [];
  for (let i = 0; i < pixels.length; i += 4) luminance.push((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3);
  const mean = luminance.reduce((sum, value) => sum + value, 0) / luminance.length;
  const variance = luminance.reduce((sum, value) => sum + (value - mean) ** 2, 0) / luminance.length;
  return Math.sqrt(variance) < MIN_CONTRAST;
}

async function capturePage(url) {
  if (!isPublicHttpUrl(url)) return null;
  const window = new BrowserWindow({
    ...VIEWPORT,
    show: false,
    webPreferences: {
      session: getCaptureSession(),
      offscreen: true,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const { webContents } = window;
  webContents.setAudioMuted(true);
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-prevent-unload', (event) => event.preventDefault());
  try {
    // 有些页面一直在加载；超时后只要已有内容就照样截图
    const loaded = await Promise.race([webContents.loadURL(url).then(() => true, () => false), delay(LOAD_TIMEOUT_MS).then(() => null)]);
    if (loaded === false) return null;
    await delay(SETTLE_MS);
    if (window.isDestroyed()) return null;
    const image = await Promise.race([webContents.capturePage(), delay(CAPTURE_TIMEOUT_MS).then(() => null)]);
    if (!image || image.isEmpty() || isNearlyBlank(image)) return null;
    const jpeg = image.resize({ width: OUTPUT_WIDTH, quality: 'good' }).toJPEG(JPEG_QUALITY);
    return { title: webContents.getTitle(), dataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}` };
  } finally {
    if (!window.isDestroyed()) window.destroy();
  }
}

module.exports = { capturePage };
