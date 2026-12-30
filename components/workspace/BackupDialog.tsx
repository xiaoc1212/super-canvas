import { useEffect, useState } from 'react';
import { FolderOpen, RotateCcw } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { Button } from '../ui/button';

export interface WorkspaceBackup {
  name: string;
  savedAt: number;
  projects: number;
  cards: number;
}

export interface WorkspaceDamage {
  error: string;
  preservedPath: string | null;
}

interface BackupDialogProps {
  open: boolean;
  /** 有值表示存档无法读取，此时必须先恢复或重新开始 */
  damage: WorkspaceDamage | null;
  onOpenChange: (open: boolean) => void;
}

const START_FRESH = '__start-fresh__';

export function BackupDialog({ open, damage, onOpenChange }: BackupDialogProps) {
  const [backups, setBackups] = useState<WorkspaceBackup[] | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setConfirming(null);
    setError('');
    window.electronAPI?.listBackups?.()
      .then(setBackups)
      .catch((err: Error) => {
        setBackups([]);
        setError(`读取备份失败：${err.message}`);
      });
  }, [open]);

  const run = async (key: string, action: () => Promise<void> | undefined) => {
    if (confirming !== key) {
      setConfirming(key);
      return;
    }
    try {
      await action();
      window.location.reload();
    } catch (err) {
      setConfirming(null);
      setError(`操作失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={next => { if (!damage) onOpenChange(next); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{damage ? '存档无法读取' : '备份与恢复'}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              {damage ? (
                <>
                  <p>已停止自动保存，原文件不会被覆盖。请选择一份备份恢复。</p>
                  <p className="break-all text-xs">原因：{damage.error}</p>
                  {damage.preservedPath && <p className="break-all text-xs">原文件另存于：{damage.preservedPath}</p>}
                </>
              ) : (
                <p>每天自动备份一次，保留最近 14 天。恢复会替换当前全部内容，当前内容会先另存一份。</p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {backups === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">正在读取备份…</p>
        ) : backups.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">还没有可用的备份</p>
        ) : (
          <ul className="max-h-72 divide-y divide-border overflow-y-auto custom-scrollbar-mac">
            {backups.map(backup => (
              <li key={backup.name} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-foreground">
                    {new Date(backup.savedAt).toLocaleString('zh-CN')}{backup.name.startsWith('before-restore') ? '（恢复前留底）' : ''}
                  </div>
                  <div className="text-xs text-muted-foreground">{backup.projects} 个项目 · {backup.cards} 张卡片</div>
                </div>
                <Button
                  size="sm"
                  variant={confirming === backup.name ? 'default' : 'ghost'}
                  onClick={() => run(backup.name, () => window.electronAPI?.restoreBackup?.(backup.name))}
                >
                  <RotateCcw size={14} />{confirming === backup.name ? '确认恢复' : '恢复'}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <AlertDialogFooter>
          <Button variant="outline" onClick={() => window.electronAPI?.openDataFolder?.()}><FolderOpen size={14} />打开数据文件夹</Button>
          {damage ? (
            <Button variant="outline" onClick={() => run(START_FRESH, () => window.electronAPI?.startFresh?.())}>
              {confirming === START_FRESH ? '确认重新开始' : '不恢复，重新开始'}
            </Button>
          ) : <AlertDialogCancel>关闭</AlertDialogCancel>}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
