const fs = require('fs');
const path = require('path');

const GPU_FALLBACK_FILENAME = 'gpu-fallback';
const GPU_ACCESS_VIOLATION = 0xc0000005;
const GPU_CRASH_WINDOW_MS = 5 * 60 * 1000;
const GPU_CRASH_THRESHOLD = 2;

function getGpuFallbackPath(dataDir) {
  return path.join(dataDir, GPU_FALLBACK_FILENAME);
}

function removeFileQuietly(filePath) {
  try {
    const existed = fs.existsSync(filePath);
    fs.rmSync(filePath, { force: true });
    return existed;
  } catch {
    return false;
  }
}

/**
 * 决定 Windows 启动时的 GPU 渲染模式：
 * - `--retry-hardware-gpu`：清除标记并强制重试硬件加速
 * - `--software-rendering`：强制兼容软渲染
 * - 存在旧版空文件、损坏文件或已升级 Electron 版本时的遗留标记：自动清理并重新探测硬件加速，避免永久锁死在 CPU 软渲染
 * - 用户手动切换的软渲染标记（`manual: true`）或当前版本的短时连续崩溃记录：进入兼容软渲染模式
 */
function resolveGpuStartupMode({
  dataDir,
  forceSoftwareRendering = false,
  retryHardwareGpu = false,
  electronVersion = '',
}) {
  const filePath = getGpuFallbackPath(dataDir);

  if (retryHardwareGpu) {
    const clearedStale = removeFileQuietly(filePath);
    return { mode: 'hardware', reason: 'retry-requested', clearedStale };
  }

  if (forceSoftwareRendering) {
    return { mode: 'software', reason: 'cli-switch', clearedStale: false };
  }

  if (!fs.existsSync(filePath)) {
    return { mode: 'hardware', reason: 'default', clearedStale: false };
  }

  let raw = '';
  try {
    raw = fs.readFileSync(filePath, 'utf-8').trim();
  } catch {
    const clearedStale = removeFileQuietly(filePath);
    return { mode: 'hardware', reason: 'stale-record-cleared', clearedStale };
  }

  let parsed = null;
  if (raw) {
    try {
      const candidate = JSON.parse(raw);
      if (candidate && typeof candidate === 'object') parsed = candidate;
    } catch {
      parsed = null;
    }
  }

  if (parsed && parsed.manual === true) {
    return { mode: 'software', reason: 'manual', clearedStale: false, record: parsed };
  }

  if (parsed && typeof parsed.electron === 'string' && parsed.electron && parsed.electron === electronVersion) {
    return { mode: 'software', reason: 'fallback-file', clearedStale: false, record: parsed };
  }

  const clearedStale = removeFileQuietly(filePath);
  return { mode: 'hardware', reason: 'stale-record-cleared', clearedStale };
}

/**
 * 仅在短时间窗口（默认 5 分钟）内连续发生多次 GPU 访问违例崩溃时，才写入兼容模式标记；
 * 避免系统休眠唤醒/远程虚拟屏切换导致的偶发单次重置跨天累计、永久关闭显卡加速。
 */
function createGpuCrashTracker({
  dataDir,
  electronVersion = '',
  windowMs = GPU_CRASH_WINDOW_MS,
  threshold = GPU_CRASH_THRESHOLD,
  now = () => Date.now(),
}) {
  const filePath = getGpuFallbackPath(dataDir);
  let crashTimestamps = [];
  let tripped = false;

  return {
    recordChildProcessGone(details, uptimeSeconds = 0) {
      if (tripped || !details || details.type !== 'GPU') return false;
      if ((details.exitCode >>> 0) !== GPU_ACCESS_VIOLATION) return false;

      const currentNow = now();
      crashTimestamps = crashTimestamps.filter((ts) => currentNow - ts <= windowMs);
      crashTimestamps.push(currentNow);

      if (crashTimestamps.length < threshold) return false;

      tripped = true;
      fs.mkdirSync(dataDir, { recursive: true });
      const record = {
        at: new Date(currentNow).toISOString(),
        exitCode: details.exitCode,
        uptimeSeconds: Math.round(uptimeSeconds),
        electron: electronVersion,
        crashesInWindow: crashTimestamps.length,
      };
      fs.writeFileSync(filePath, JSON.stringify(record));
      return true;
    },
  };
}

function setManualGpuMode(dataDir, mode, electronVersion = '') {
  const filePath = getGpuFallbackPath(dataDir);
  if (mode === 'hardware') {
    removeFileQuietly(filePath);
    return;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const record = {
    at: new Date().toISOString(),
    manual: true,
    electron: electronVersion,
  };
  fs.writeFileSync(filePath, JSON.stringify(record));
}

module.exports = {
  GPU_ACCESS_VIOLATION,
  GPU_CRASH_THRESHOLD,
  GPU_CRASH_WINDOW_MS,
  GPU_FALLBACK_FILENAME,
  createGpuCrashTracker,
  getGpuFallbackPath,
  resolveGpuStartupMode,
  setManualGpuMode,
};
