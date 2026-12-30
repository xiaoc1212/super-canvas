import type { UpdateStatus } from '../../store/useProjectWorkspace';

const UPDATED_KEY = 'supercanvas-just-updated';

export function rememberUpdate({ version, notes }: UpdateStatus): void {
  try { localStorage.setItem(UPDATED_KEY, [`已更新到 ${version}`, ...notes].join('；')); } catch { /* 只影响更新后的提示 */ }
}

/** 更新后第一次打开时返回提示内容，只返回一次 */
export function takeUpdateNotice(): string | null {
  try {
    const notice = localStorage.getItem(UPDATED_KEY);
    localStorage.removeItem(UPDATED_KEY);
    return notice;
  } catch {
    return null;
  }
}
