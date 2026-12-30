import type { LucideIcon } from 'lucide-react';
import React from 'react';
import type { ItemType } from '../types';

/**
 * 实心图标代表“东西”，全部沿用文件夹的画法：深色背板 b、白纸 w、浅色前片 f、受光边 l。
 * 颜色来自 --tint（用户选的颜色）或 --folder。动作类按钮使用 Lucide 线性图标。
 */
export type ObjectKind = 'caption' | 'folder' | 'note' | 'todo' | 'image' | 'link' | 'map' | 'lock' | 'select' | 'pen' | 'marker' | 'eraser' | 'shape';

const SHAPES: Record<ObjectKind, React.ReactNode> = {
  folder: <>
    <path className="b" d="M3 8a5 5 0 0 1 5-5h12a5 5 0 0 1 3.6 1.6L26.4 7.4A5 5 0 0 0 30 9h18a5 5 0 0 1 5 5v6H3Z" />
    <rect className="w" x="8" y="11.5" width="40" height="12" rx="2" />
    <path className="f" d="M3 17h50v21a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Z" />
    <path className="l" d="M3 17h50v1.2H3Z" />
  </>,
  caption: <><path className="b" d="M8 4h40v11h-7v-4H32v28h6v4H18v-4h6V11h-9v4H8Z" /><path className="f" d="M8 7h40v9h-7v-3H32v26h6v4H18v-4h6V13h-9v3H8Z" /></>,
  note: <>
    <rect className="b" x="14" y="2" width="33" height="38" rx="5" />
    <rect className="w" x="11" y="5" width="33" height="38" rx="3" />
    <path className="f" d="M9 13a5 5 0 0 1 5-5h20l9 9v21a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5Z" />
    <path className="b" d="M34 8l9 9h-6a3 3 0 0 1-3-3Z" />
    <rect className="w" x="16" y="23" width="20" height="3.6" rx="1.8" />
    <rect className="w" x="16" y="31" width="13" height="3.6" rx="1.8" />
  </>,
  todo: <>
    <rect className="b" x="9" y="4" width="38" height="16" rx="5" />
    <rect className="w" x="12" y="8" width="32" height="14" rx="2" />
    <path className="f" d="M7 14h42v24a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5Z" />
    <path className="l" d="M7 14h42v1.2H7Z" />
    <rect className="w" x="13" y="20" width="16" height="16" rx="4" />
    <path className="s" d="M17 28l3.4 3.4L26 25" />
    <rect className="w" x="34" y="22" width="10" height="3.6" rx="1.8" />
    <rect className="w" x="34" y="30.5" width="10" height="3.6" rx="1.8" />
  </>,
  image: <>
    <rect className="b" x="4" y="4" width="48" height="38" rx="5" />
    <rect className="w" x="8" y="8" width="40" height="30" rx="2" />
    <circle className="b" cx="37" cy="17" r="4" />
    <path className="f" d="M8 34l11-13a2 2 0 0 1 3 0l8 9 4-4a2 2 0 0 1 3 0l11 11v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-2Z" />
  </>,
  link: <>
    <path className="b" d="M4 9a5 5 0 0 1 5-5h38a5 5 0 0 1 5 5v8H4Z" />
    <circle className="w" cx="11" cy="9.5" r="2" />
    <circle className="w" cx="18" cy="9.5" r="2" />
    <rect className="w" x="7" y="14" width="42" height="12" rx="2" />
    <path className="f" d="M4 19h48v19a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z" />
    <path className="l" d="M4 19h48v1.2H4Z" />
    <path className="a" d="M24 35l9-9m-7-1h8v8" />
  </>,
  map: <>
    <path className="s front" d="M22 23h8m0 0V10h6M30 23v13h6" />
    <rect className="b" x="3" y="13" width="22" height="20" rx="5" />
    <rect className="w" x="8" y="21.2" width="12" height="3.6" rx="1.8" />
    <rect className="f" x="34" y="3" width="19" height="15" rx="4" />
    <rect className="w" x="38.5" y="8.8" width="10" height="3.4" rx="1.7" />
    <rect className="f" x="34" y="28" width="19" height="15" rx="4" />
    <rect className="w" x="38.5" y="33.8" width="10" height="3.4" rx="1.7" />
  </>,
  lock: <>
    <path className="shackle" d="M18 22v-7a10 10 0 0 1 20 0v7" />
    <rect className="w" x="12" y="15" width="32" height="12" rx="2" />
    <path className="f" d="M8 20h40v18a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5Z" />
    <path className="l" d="M8 20h40v1.2H8Z" />
    <circle className="w" cx="19" cy="31.5" r="2.6" />
    <circle className="w" cx="28" cy="31.5" r="2.6" />
    <circle className="w" cx="37" cy="31.5" r="2.6" />
  </>,
  select: <>
    <path className="b" d="M18 5l28 16.500-12.400 3.200L27 36Z" />
    <path className="f" d="M12 5.500a2 2 0 0 1 3-1.700l27 15.700a2 2 0 0 1-.5 3.600L29.800 26.300l7 11.600-6 3.600-7-11.700-7.900 8.600a2 2 0 0 1-3.500-1.300Z" />
  </>,
  pen: <>
    <path className="b" d="M8 43l3-13 10 10Z" />
    <path className="w" d="M11 30l4-4 10 10-4 4Z" />
    <path className="f" d="M15 26L36 5a5 5 0 0 1 7 0l3 3a5 5 0 0 1 0 7L25 36Z" />
    <path className="b" d="M33 8l3-3a5 5 0 0 1 7 0l3 3a5 5 0 0 1 0 7l-3 3Z" />
  </>,
  marker: <>
    <path className="b" d="M12 32l12 0 0 6-4 5H8l4-6Z" />
    <path className="w" d="M12 26l12 12 4-4-12-12Z" />
    <path className="f" d="M16 22L34 4a5 5 0 0 1 7 0l5 5a5 5 0 0 1 0 7L28 34Z" />
    <rect className="b" x="30" y="39" width="20" height="4" rx="2" />
  </>,
  eraser: <>
    <path className="b" d="M7 32a5 5 0 0 1 0-7l9-9 17 17-8 8a6 6 0 0 1-8 0Z" />
    <path className="w" d="M16 16l4-4 17 17-4 4Z" />
    <path className="f" d="M20 12l7-7a5 5 0 0 1 7 0l10 10a5 5 0 0 1 0 7l-7 7Z" />
    <rect className="b" x="32" y="39" width="18" height="4" rx="2" />
  </>,
  shape: <>
    <circle className="b" cx="36" cy="16" r="13" />
    <rect className="w" x="9" y="15" width="28" height="28" rx="4" />
    <rect className="f" x="5" y="18" width="27" height="25" rx="5" />
    <path className="l" d="M9 18h19v1.2H9Z" />
  </>,
};

export const CARD_OBJECT: Record<ItemType, ObjectKind> = {
  caption: 'caption', text: 'note', todo: 'todo', link: 'link', image: 'image', password: 'lock', mindmap: 'map', board: 'folder',
};

interface ObjectIconProps {
  kind: ObjectKind;
  className?: string;
  tint?: string;
}

const tinted = (tint?: string) => (tint ? { '--tint': tint } as React.CSSProperties : undefined);

export function ObjectIcon({ kind, className = '', tint }: ObjectIconProps) {
  return <svg className={`obj ${className}`} style={tinted(tint)} viewBox="0 0 56 46" aria-hidden="true">{SHAPES[kind]}</svg>;
}

/** 用户自己选的图标：放进同样画法的小方块里 */
export function TileIcon({ icon: Icon, tint }: { icon: LucideIcon; tint?: string }) {
  return (
    <svg className="obj" style={tinted(tint)} viewBox="0 0 56 46" aria-hidden="true">
      <rect className="b" x="6" y="2" width="44" height="30" rx="8" />
      <rect className="f" x="6" y="5" width="44" height="39" rx="8" />
      <Icon x={13} y={9.5} width={30} height={30} />
    </svg>
  );
}
