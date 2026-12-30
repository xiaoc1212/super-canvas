import { Trash2, X } from 'lucide-react';
import { useSelectionCount } from './sidebarSelection';

interface SelectionBarProps {
  onClear: () => void;
  onDelete: () => void;
}

export function SelectionBar({ onClear, onDelete }: SelectionBarProps) {
  const count = useSelectionCount();
  if (count < 2) return null;
  return (
    <div role="status" className="flex h-10 shrink-0 items-center gap-1 border-t border-sidebar-border bg-[var(--task-row-root-active-bg)] pl-4 pr-2 text-sm">
      <span className="min-w-0 flex-1 truncate">已选 {count} 项，可拖动或右键移动</span>
      <button type="button" onClick={onDelete} className="chrome-action hover:text-destructive" title="删除选中" aria-label="删除选中"><Trash2 size={16} /></button>
      <button type="button" onClick={onClear} className="chrome-action" title="取消选择 (Esc)" aria-label="取消选择"><X size={16} /></button>
    </div>
  );
}
