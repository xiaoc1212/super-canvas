import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const STACK_ID = 'notice-stack';

/** 所有提示条共用的位置，避免彼此遮挡 */
export function NoticeStack() {
  return <div id={STACK_ID} className="pointer-events-none fixed inset-x-0 top-14 z-50 flex flex-col items-center gap-2 px-4" />;
}

interface NoticeProps {
  children: ReactNode;
  actions?: { label: string; onSelect: () => void }[];
  tone?: 'default' | 'danger';
  onDismiss?: () => void;
}

export function Notice({ children, actions = [], tone = 'default', onDismiss }: NoticeProps) {
  const stack = document.getElementById(STACK_ID);
  if (!stack) return null;
  return createPortal(
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`pointer-events-auto flex max-w-full items-center gap-3 panel py-2 pl-4 pr-2 text-sm ${tone === 'danger' ? 'outline-2 outline-destructive' : ''}`}
    >
      <span className="min-w-0 truncate">{children}</span>
      <span className="flex shrink-0 items-center gap-1">
        {actions.map(action => (
          <button key={action.label} type="button" onClick={action.onSelect} className="rounded-md px-2 py-1 font-medium text-primary hover:bg-accent">
            {action.label}
          </button>
        ))}
        {onDismiss && (
          <button type="button" onClick={onDismiss} aria-label="关闭提示" className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
            <X size={14} />
          </button>
        )}
      </span>
    </div>,
    stack
  );
}
