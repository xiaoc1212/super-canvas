import { useEffect, useState } from 'react';
import { Folder, Layers, RotateCcw, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { Button } from '../ui/button';
import type { TrashEntry } from '../../store/trash';

interface TrashDialogProps {
  open: boolean;
  entries: TrashEntry[];
  onOpenChange: (open: boolean) => void;
  onRestore: (ids: string[]) => void;
  onDeleteForever: (ids: string[]) => void;
}

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function countCards(entry: TrashEntry): number {
  return (entry.project?.groups ?? entry.groups)
    .reduce((sum, group) => sum + group.items.filter(item => item.type !== 'board' && !item.sidebarTodoList).length, 0);
}

export function TrashDialog({ open, entries, onOpenChange, onRestore, onDeleteForever }: TrashDialogProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  useEffect(() => { if (!open) setConfirmingId(null); }, [open]);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>回收站</AlertDialogTitle>
          <AlertDialogDescription>删除的文件夹和项目保留 30 天，最多 50 项。单张卡片请用 Ctrl+Z 找回。</AlertDialogDescription>
        </AlertDialogHeader>
        {entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">回收站是空的</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto custom-scrollbar-mac">
            {entries.map(entry => {
              const Icon = entry.kind === 'project' ? Layers : Folder;
              return (
                <li key={entry.id} className="flex items-center gap-3 py-2.5">
                  <Icon size={16} className="shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground" title={entry.name}>{entry.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {entry.kind === 'project' ? '项目' : entry.projectName} · {countCards(entry)} 张卡片 · {formatTime(entry.deletedAt)} 删除
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => onRestore([entry.id])}><RotateCcw size={14} />恢复</Button>
                  <Button
                    variant={confirmingId === entry.id ? 'destructive' : 'ghost'}
                    size="sm"
                    aria-label={`彻底删除 ${entry.name}`}
                    onClick={() => confirmingId === entry.id ? onDeleteForever([entry.id]) : setConfirmingId(entry.id)}
                  >
                    {confirmingId === entry.id ? '确认彻底删除' : <Trash2 size={14} />}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <AlertDialogFooter><AlertDialogCancel>关闭</AlertDialogCancel></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
