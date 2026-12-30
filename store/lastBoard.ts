/** lastBoard.ts — 记住每个项目上次打开的画板 */
const STORAGE_KEY = 'supercanvas-last-board';

export interface LastBoard {
  projectId: string | null;
  boards: Record<string, string>;
}

export function parseLastBoard(raw: string | null): LastBoard {
  const empty: LastBoard = { projectId: null, boards: {} };
  if (!raw) return empty;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return empty;
    const boards = Object.entries(value.boards ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
    return { projectId: typeof value.projectId === 'string' ? value.projectId : null, boards: Object.fromEntries(boards) };
  } catch {
    return empty;
  }
}

export function readLastBoard(): LastBoard {
  try {
    return parseLastBoard(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseLastBoard(null);
  }
}

export function rememberBoard(projectId: string, groupId: string): void {
  try {
    const { boards } = readLastBoard();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ projectId, boards: { ...boards, [projectId]: groupId } }));
  } catch (err) {
    console.warn('[LastBoard] 写入失败:', err);
  }
}
