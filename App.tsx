import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { ContentArea } from './components/ContentArea';
import { SidebarProjects } from './components/SidebarProjects';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { AppLogo } from './components/AppLogo';
import { BackupDialog } from './components/workspace/BackupDialog';
import { ShortcutsDialog } from './components/workspace/ShortcutsDialog';
import { Notice, NoticeStack } from './components/workspace/Notice';
import { takeUpdateNotice } from './components/workspace/updatedNotice';
import { TrashDialog } from './components/workspace/TrashDialog';
import { isCanvasCovered } from './utils/canvasShortcuts';
import { isBoolean, usePreference } from './utils/preferences';
import type { Project } from './types';
import { useProjectWorkspace } from './store/useProjectWorkspace';

const EMPTY_PROJECTS: Project[] = [];

export default function App() {
  const [sidebarHidden, setSidebarHidden] = usePreference('supercanvas-sidebar-hidden', false, isBoolean);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);

  useEffect(() => {
    const notice = takeUpdateNotice();
    if (notice) setUpdateNotice(notice);
  }, []);

  useEffect(() => {
    if (!updateNotice) return;
    const timer = setTimeout(() => setUpdateNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [updateNotice]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== '?' || target.closest?.('input, textarea, [contenteditable="true"]') || isCanvasCovered()) return;
      event.preventDefault();
      setShortcutsOpen(true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
  const {
    projects,
    isWorkspaceReady,
    activeProject,
    activeGroup,
    activeProjectId,
    activeGroupId,
    undoLimit,
    canUndo,
    canRedo,
    undo,
    redo,
    damage,
    saveFailed,
    retrySave,
    trash,
    deletionToast,
    historyNotice,
    dismissHistoryNotice,
    setUndoLimit,
    dismissDeletionToast,
    restoreFromTrash,
    deleteFromTrash,
    selectProject,
    selectGroup,
    addProject,
    importProject,
    appendBoards,
    deleteProject,
    updateProject,
    toggleProjectChecked,
    addGroup,
    deleteGroup,
    updateGroup,
    updateGroupProps,
    moveFrame,
    toggleGroupChecked,
    moveGroup,
    addItem,
    addItems,
    deleteItem,
    updateItem,
    updateItemSilent,
    updateItems,
    mutateItems,
    addGroupItem,
    updateGroupItem,
    deleteGroupItem,
    moveGroupItem,
    moveGroupItems,
    addGroupForAI,
    deleteGroupForAI,
    updateGroupPropsForAI,
    setActiveGroupForAI,
  } = useProjectWorkspace();

  const closeMobileMenuIfNeeded = () => {
    if (window.innerWidth < 768) setMobileMenuOpen(false);
  };

  const handleSelectProject = (id: string) => {
    selectProject(id);
    closeMobileMenuIfNeeded();
  };

  const handleSelectGroup = (projectId: string, groupId: string) => {
    selectGroup(projectId, groupId);
    closeMobileMenuIfNeeded();
  };

  return (
    <div data-sidebar={sidebarHidden && activeGroup ? 'hidden' : 'shown'} className="flex flex-col md:flex-row h-screen w-full overflow-hidden bg-background text-foreground">
      <div className="md:hidden relative z-50 flex h-12 items-center justify-between px-4 border-b border-border bg-card">
        <div className="flex items-center gap-2">
          <AppLogo size={24} />
          <span className="font-semibold text-base">超级画板</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2">
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      <div className={`
        fixed inset-0 z-40 bg-background md:relative ${sidebarHidden && activeGroup ? 'md:hidden' : 'md:flex'} md:w-auto
        transform transition-transform duration-300 ease-in-out
        ${mobileMenuOpen ? 'translate-x-0 pt-16' : '-translate-x-full pt-0'}
        md:translate-x-0 md:p-3 md:pr-0
        flex flex-col md:flex-row
      `}>
        <SidebarProjects
          projects={isWorkspaceReady ? projects : EMPTY_PROJECTS}
          activeProjectId={activeProjectId}
          activeGroupId={activeGroupId}
          undoLimit={undoLimit}
          onUpdateUndoLimit={setUndoLimit}
          trashCount={trash.length}
          onOpenTrash={() => setTrashOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenBackups={window.electronAPI?.listBackups ? () => setBackupsOpen(true) : undefined}
          onSelectProject={handleSelectProject}
          onAddProject={addProject}
          onDeleteProject={deleteProject}
          onUpdateProject={updateProject}
          onToggleProjectChecked={toggleProjectChecked}
          onSelectGroup={handleSelectGroup}
          onAddGroup={addGroup}
          onDeleteGroup={deleteGroup}
          onUpdateGroup={updateGroup}
          onUpdateGroupProps={updateGroupProps}
          onToggleGroupChecked={toggleGroupChecked}
          onMoveGroup={moveGroup}
          onAddGroupItem={addGroupItem}
          onUpdateGroupItem={updateGroupItem}
          onDeleteGroupItem={deleteGroupItem}
          onMoveGroupItem={moveGroupItem}
          onMoveGroupItems={moveGroupItems}
        />
      </div>

      <div className="flex-1 min-h-0 min-w-0 overflow-hidden relative z-0">
        <ContentArea
          sidebarHidden={sidebarHidden}
          onToggleSidebar={() => setSidebarHidden(value => !value)}
          allProjects={projects}
          isWorkspaceReady={isWorkspaceReady}
          projectName={activeProject?.name}
          group={activeGroup}
          onAddItem={addItem}
          onAddItems={addItems}
          onDeleteItem={deleteItem}
          onUpdateItem={updateItem}
          onUpdateItemSilent={updateItemSilent}
          onUpdateItems={updateItems}
          onMutateItems={mutateItems}
          onMoveItemsToGroup={(itemIds, targetGroupId) => {
            if (!activeProjectId || !activeGroupId) return 0;
            return moveGroupItems(activeProjectId, activeGroupId, itemIds, targetGroupId);
          }}
          taskTreeGroups={activeProject?.groups}
          activeProjectId={activeProjectId}
          activeGroupId={activeGroupId}
          onAddGroup={addGroupForAI}
          onCreateWorkspaceGroup={(name, parentId, nodeType, options) => {
            if (!activeProjectId) return '';
            return addGroup(activeProjectId, name, parentId, nodeType, options);
          }}
          onDeleteGroup={(groupId) => {
            if (activeProjectId) {
              deleteGroup(activeProjectId, groupId);
            } else {
              deleteGroupForAI(groupId);
            }
          }}
          onUpdateGroupProps={(groupId, props) => {
            if (activeProjectId) {
              updateGroupProps(activeProjectId, groupId, props);
            } else {
              updateGroupPropsForAI(groupId, props);
            }
          }}
          onMoveCanvasFrame={(groupId, frameId, dx, dy) => {
            if (activeProjectId) moveFrame(activeProjectId, groupId, frameId, dx, dy);
          }}
          onSetActiveGroup={setActiveGroupForAI}
          onImportProject={importProject}
          onAppendBoards={appendBoards}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
        />
      </div>

      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <TrashDialog
        open={trashOpen}
        entries={trash}
        onOpenChange={setTrashOpen}
        onRestore={restoreFromTrash}
        onDeleteForever={deleteFromTrash}
      />
      <BackupDialog open={damage !== null || backupsOpen} damage={damage} onOpenChange={setBackupsOpen} />

      <NoticeStack />
      {updateNotice && <Notice>{updateNotice}</Notice>}
      {saveFailed && (
        <Notice tone="danger" actions={[{ label: '重试', onSelect: retrySave }]}>最近的改动没有保存成功，请先不要关闭软件</Notice>
      )}
      {historyNotice && (
        <Notice
          onDismiss={dismissHistoryNotice}
          actions={[{
            label: '去看看',
            onSelect: () => {
              handleSelectGroup(historyNotice.projectId, historyNotice.groupId);
              dismissHistoryNotice();
            },
          }]}
        >
          已{historyNotice.action}画板「{historyNotice.boardName}」里的改动
        </Notice>
      )}
      {deletionToast && (
        <Notice onDismiss={dismissDeletionToast} actions={[{ label: '撤回', onSelect: () => restoreFromTrash(deletionToast.ids) }]}>
          「{deletionToast.name}」{deletionToast.count > 1 ? `等 ${deletionToast.count} 项` : ''}已移入回收站
        </Notice>
      )}
    </div>
  );
}
