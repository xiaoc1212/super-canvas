import React from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';
import { type DeleteRequest } from './sidebarTree';

export interface RenderDeleteDialogOptions {
    deleteConfirm: DeleteRequest | null;
    setDeleteConfirm: React.Dispatch<React.SetStateAction<DeleteRequest | null>>;
    onDeleteSelection: () => void;
    onDeleteProject: (id: string) => void;
    onDeleteGroup: (projectId: string, groupId: string) => void;
}

export function renderDeleteDialog({ deleteConfirm, setDeleteConfirm, onDeleteProject, onDeleteGroup, onDeleteSelection }: RenderDeleteDialogOptions) {
    return (
        <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确认删除{deleteConfirm?.type === 'project' ? '空间项目' : deleteConfirm?.type === 'bulk' ? '选中的内容' : '文件夹'}</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div>
                  <p className="mb-2">即将删除 <span className="font-semibold text-foreground">{deleteConfirm?.type === 'bulk' ? deleteConfirm.name : `「${deleteConfirm?.name ?? ''}」`}</span></p>
                  {deleteConfirm?.type === 'project' ? (
                    <div className="mt-4 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
                      <p className="mb-1 font-medium">该项目包含的所有文件夹画板将一并移除。</p>
                      <p>删除后会进入回收站，30 天内可以找回。</p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
                      <p className="mb-1 font-medium">注意：子文件夹与画板卡片会一起移除。</p>
                      <p>{deleteConfirm?.type === 'bulk' ? '文件夹会进入回收站；单张卡片可以用 Ctrl+Z 找回。' : '删除后会进入回收站，30 天内可以找回。'}</p>
                    </div>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (deleteConfirm?.type === 'bulk') {
                    onDeleteSelection();
                  } else if (deleteConfirm?.type === 'project') {
                    onDeleteProject(deleteConfirm.projId);
                  } else if (deleteConfirm?.groupId) {
                    onDeleteGroup(deleteConfirm.projId, deleteConfirm.groupId);
                  }
                  setDeleteConfirm(null);
                }}
              >
                确认删除
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
    );
}
