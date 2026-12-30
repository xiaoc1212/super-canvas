import React from 'react';
import { Notice } from '../workspace/Notice';

export interface RenderFolderMoveToastOptions {
  folderMoveToast: { count: number; targetGroupId: string; targetName: string };
  onSetActiveGroup?: (groupId: string) => void;
  setFolderMoveToast: React.Dispatch<React.SetStateAction<{ count: number; targetGroupId: string; targetName: string } | null>>;
}

export function renderFolderMoveToast({ folderMoveToast, onSetActiveGroup, setFolderMoveToast }: RenderFolderMoveToastOptions) {
  const close = () => setFolderMoveToast(null);
  return (
    <Notice
      onDismiss={close}
      actions={[
        { label: '打开', onSelect: () => { onSetActiveGroup?.(folderMoveToast.targetGroupId); close(); } },
        { label: '撤回', onSelect: () => { document.dispatchEvent(new Event('app-undo')); close(); } },
      ]}
    >
      已将 {folderMoveToast.count} 项移入「{folderMoveToast.targetName}」
    </Notice>
  );
}
