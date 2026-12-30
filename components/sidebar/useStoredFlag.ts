import { useState } from 'react';

/** 只影响本机显示方式的开关，下次打开仍然保留 */
export function useStoredFlag(key: string): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => {
    try { return localStorage.getItem(key) === 'true'; } catch { return false; }
  });
  return [value, next => {
    setValue(next);
    try { localStorage.setItem(key, String(next)); } catch { /* 存储不可用时只在本次生效 */ }
  }];
}
