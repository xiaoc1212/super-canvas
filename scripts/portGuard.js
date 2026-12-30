/** 只有残留的 Node 开发服务可以自动结束；桌面版（Electron）等其他程序必须保留 */
export function canTerminate(processName) {
  return /^node(\.exe)?$/i.test(String(processName ?? '').trim());
}
