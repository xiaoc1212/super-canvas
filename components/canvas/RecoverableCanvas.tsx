import React, { useEffect, useRef, useState } from 'react';

const RETRY_MS = 400;
const MAX_RETRY_MS = 10000;

/**
 * 显卡程序出错后，画布会永久失去绘图能力并显示成白底。
 * 发现后重新创建里面的画布；连续出错时逐渐拉长间隔，直到恢复。
 */
export function RecoverableCanvas({ children }: { children: React.ReactNode }) {
  const [generation, setGeneration] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const delayRef = useRef(RETRY_MS);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const recreate = () => {
      if (timer) return;
      timer = setTimeout(() => setGeneration(value => value + 1), delayRef.current);
      delayRef.current = Math.min(delayRef.current * 2, MAX_RETRY_MS);
    };
    // contextlost 不冒泡，但在捕获阶段可以由外层收到
    host.addEventListener('contextlost', recreate, true);
    const settled = setTimeout(() => { delayRef.current = RETRY_MS; }, MAX_RETRY_MS * 2);
    return () => {
      host.removeEventListener('contextlost', recreate, true);
      clearTimeout(timer);
      clearTimeout(settled);
    };
  }, [generation]);

  return (
    <div ref={hostRef} className="contents">
      <React.Fragment key={generation}>{children}</React.Fragment>
    </div>
  );
}
