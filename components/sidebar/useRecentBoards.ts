import { useEffect, useState } from 'react';

const RECENT_KEY = 'supercanvas-recent-boards';
const MAX_STORED = 12;

function readRecent(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** 最近打开过的画板，最新的在前；只存在本机 */
export function useRecentBoards(activeGroupId: string | null): string[] {
  const [recent, setRecent] = useState(readRecent);
  useEffect(() => {
    if (activeGroupId) setRecent(prev => prev[0] === activeGroupId ? prev : [activeGroupId, ...prev.filter(id => id !== activeGroupId)].slice(0, MAX_STORED));
  }, [activeGroupId]);
  useEffect(() => {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch { /* 存储不可用时只在本次生效 */ }
  }, [recent]);
  return recent;
}
