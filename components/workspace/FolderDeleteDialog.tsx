import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import type { FolderContents } from '../../store/trash';

interface FolderDeleteDialogProps {
  request: { names: string[]; contents: FolderContents } | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/** 画布与网格中删除非空文件夹前的确认 */
export function FolderDeleteDialog({ request, onCancel, onConfirm }: FolderDeleteDialogProps) {
  const parts = request ? [
    request.contents.folders > 0 && `${request.contents.folders} 个子文件夹`,
    request.contents.cards > 0 && `${request.contents.cards} 张卡片`,
    request.contents.drawings > 0 && `${request.contents.drawings} 处手绘`,
  ].filter(Boolean) : [];

  return (
    <AlertDialog open={request !== null} onOpenChange={open => { if (!open) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {request && request.names.length > 1 ? `删除 ${request.names.length} 个文件夹？` : `删除文件夹「${request?.names[0] ?? ''}」？`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            里面的 {parts.join('、')} 会一起移入回收站，30 天内可以找回。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onConfirm}>
            移入回收站
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
