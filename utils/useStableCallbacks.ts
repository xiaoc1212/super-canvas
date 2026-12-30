import { useRef } from 'react';

type Callbacks = Record<string, ((...args: any[]) => any) | undefined>;

/** 返回引用不变、但始终调用最新实现的回调，让大块界面可以安全缓存 */
export function useStableCallbacks<T extends Callbacks>(callbacks: T): T {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const stable = useRef<T | null>(null);
  stable.current ??= Object.fromEntries(Object.entries(callbacks).map(([name, callback]) => [
    name,
    callback && ((...args: any[]) => latest.current[name]?.(...args)),
  ])) as T;
  return stable.current;
}
