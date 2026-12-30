import { execSync } from 'child_process';
import { canTerminate } from './portGuard.js';

const port = 3333;

/** 查询命令没有匹配时会以非零码退出，这里视为“没有结果” */
function lookup(command) {
  try {
    return execSync(command, { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  } catch {
    return '';
  }
}

function findListeners() {
  if (process.platform !== 'win32') {
    return lookup(`lsof -t -iTCP:${port} -sTCP:LISTEN`).split(/\s+/).filter(Boolean)
      .map(pid => ({ pid, name: lookup(`ps -p ${pid} -o comm=`).trim().split('/').pop() }));
  }
  // netstat 输出列: [协议, 本地地址, 外部地址, 状态, PID]
  const pids = lookup(`netstat -ano | findstr :${port}`).split('\n')
    .map(line => line.trim().split(/\s+/))
    .filter(parts => parts.length >= 5 && parts[1].endsWith(`:${port}`) && parts[3] === 'LISTENING' && parts[4] !== '0')
    .map(parts => parts[4]);
  return [...new Set(pids)].map(pid => ({
    pid,
    name: lookup(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`).match(/^"([^"]+)"/)?.[1] ?? '',
  }));
}

console.log(`[Dev] 正在检查端口 ${port} 的占用情况...`);
for (const { pid, name } of findListeners()) {
  if (!canTerminate(name)) {
    console.error(`[Dev] 端口 ${port} 正被 ${name || '未知程序'}（PID ${pid}）使用，可能是正在运行的超级画板桌面版。`);
    console.error('[Dev] 为避免丢失内容，已停止启动。请先正常关闭它，再重新运行。');
    process.exit(1);
  }
  console.log(`[Dev] 正在结束残留的开发服务（PID ${pid}）...`);
  lookup(process.platform === 'win32' ? `taskkill /F /PID ${pid}` : `kill -9 ${pid}`);
}
