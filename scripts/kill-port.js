import { execSync } from 'child_process';

const port = 3000;

try {
  console.log(`[Dev] 正在检查端口 ${port} 的占用情况...`);
  if (process.platform === 'win32') {
    const output = execSync(`netstat -ano | findstr :${port}`).toString();
    const lines = output.split('\n');
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      // netstat 输出列: [协议, 本地地址, 外部地址, 状态, PID]
      if (parts.length >= 5 && parts[1].endsWith(`:${port}`) && parts[3] === 'LISTENING') {
        const pid = parts[4];
        if (pid && pid !== '0') {
          console.log(`[Dev] 发现端口 ${port} 被 PID为 ${pid} 的进程占用，正在强制结束该进程...`);
          execSync(`taskkill /F /PID ${pid}`);
        }
      }
    }
  } else {
    // 兼容 Mac/Linux 环境
    try {
      const output = execSync(`lsof -t -i:${port}`).toString().trim();
      if (output) {
        const pids = output.split('\n');
        for (const pid of pids) {
          if (pid) {
             console.log(`[Dev] 发现端口 ${port} 被 PID为 ${pid} 的进程占用，正在强制结束该进程...`);
             execSync(`kill -9 ${pid}`);
          }
        }
      }
    } catch(e) {}
  }
} catch (e) {
  // 如果没有 grep/findstr 到结果，或者杀进程遇到轻微权限报错，静默忽略
}
