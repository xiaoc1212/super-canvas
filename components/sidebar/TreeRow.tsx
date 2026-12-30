import React from 'react';
import { useDragMark } from './sidebarDragStore';
import { type RowKey, useRowState } from './sidebarSelection';

/** 层级越深文字越淡，一眼能分清顶层和内容 */
const IDLE_TEXT = {
  root: 'text-sidebar-foreground',
  folder: 'text-sidebar-foreground/80',
  card: 'text-sidebar-foreground/65',
};

interface TreeRowProps extends React.ComponentPropsWithRef<'div'> {
  rowKey: RowKey;
  /** 可拖动或可作为落点的对象 id */
  dragId?: string;
  tone?: keyof typeof IDLE_TEXT;
}

const DROP_INSIDE: React.CSSProperties = {
  backgroundColor: 'var(--task-row-drop-bg)',
  outline: '1px dashed var(--task-row-drop-border)',
  outlineOffset: '-1px',
};

/** 树中的一行；高亮和拖动状态由自己订阅，变化时不会牵动其他行 */
export function TreeRow({ rowKey, dragId, tone = 'folder', className = '', style, ...props }: TreeRowProps) {
  const state = useRowState(rowKey);
  const mark = useDragMark(dragId);
  return (
    <div
      {...props}
      data-row-key={rowKey}
      aria-selected={state !== 'idle'}
      style={{ ...style, ...(mark === 'dragging' ? { opacity: 0.35 } : mark === 'child' ? DROP_INSIDE : {}) }}
      className={`${className} ${state === 'idle'
        ? `${IDLE_TEXT[tone]} hover:bg-accent hover:text-sidebar-foreground `
        : 'is-selected font-semibold'}`}
    />
  );
}

/** 拖放到某一行之前或之后时的横线 */
export function DropLine({ dragId }: { dragId: string }) {
  const mark = useDragMark(dragId);
  if (mark !== 'before' && mark !== 'after') return null;
  return (
    <div className={`pointer-events-none absolute left-2 right-1 z-10 h-[1.5px] rounded-full bg-primary ${mark === 'before' ? 'top-0' : 'bottom-0'}`} />
  );
}
