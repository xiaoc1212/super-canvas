/** 立即保存全部内容（包括正在输入的），返回是否已经写入硬盘 */
type Flush = () => Promise<boolean>;

let currentFlush: Flush = async () => false;

export const flushWorkspace: Flush = () => currentFlush();

export function registerFlush(flush: Flush): () => void {
  currentFlush = flush;
  return () => { if (currentFlush === flush) currentFlush = async () => false; };
}
