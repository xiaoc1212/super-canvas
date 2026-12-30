import { ArrowUp, ChevronRight, Grid2X2, LayoutGrid, PanelLeftClose, PanelLeftOpen, PanelsTopLeft, Plus, Redo2, Undo2 } from 'lucide-react';
import React from 'react';
import type { ItemType, ProjectGroup } from '../../types';
import { UpdateButton } from '../workspace/UpdateButton';
import { CanvasPreferences, type CanvasPreferencesProps } from './CanvasPreferences';

export interface RenderWorkspaceHeaderOptions extends CanvasPreferencesProps {
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
  group: ProjectGroup;
  onSetActiveGroup?: (groupId: string) => void;
  breadcrumbTrail: ProjectGroup[];
  projectName: string;
  handleQuickAdd: (type: ItemType) => void;
  viewMode: 'grid' | 'canvas';
  setViewMode: (mode: 'grid' | 'canvas') => void;
  setIsTodoMatrixOpen: (open: boolean) => void;
  isTodoMatrixOpen: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export function renderWorkspaceHeader({
  sidebarHidden, onToggleSidebar, group, onSetActiveGroup, breadcrumbTrail, projectName, handleQuickAdd,
  viewMode, setViewMode, setIsTodoMatrixOpen, isTodoMatrixOpen, canUndo, canRedo, onUndo, onRedo, ...preferences
}: RenderWorkspaceHeaderOptions) {
  const parent = breadcrumbTrail.at(-2);
  const views = [
    { label: '画板', Icon: PanelsTopLeft, active: !isTodoMatrixOpen && viewMode === 'canvas', open: () => { setViewMode('canvas'); setIsTodoMatrixOpen(false); } },
    { label: '网格', Icon: LayoutGrid, active: !isTodoMatrixOpen && viewMode === 'grid', open: () => { setViewMode('grid'); setIsTodoMatrixOpen(false); } },
    { label: '四象限', Icon: Grid2X2, active: isTodoMatrixOpen, open: () => setIsTodoMatrixOpen(true) },
  ];

  return (
    <header className="workspace-header panel relative z-40 mx-3 mt-3 flex h-11 shrink-0 select-none items-center justify-between gap-3 px-1.5">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        <button type="button" className="chrome-action hidden md:flex" title={sidebarHidden ? '展开侧栏' : '收起侧栏'} aria-expanded={!sidebarHidden} onClick={onToggleSidebar}>
          {sidebarHidden ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        {group.parentId && onSetActiveGroup && (
          <button
            type="button"
            data-board-drop-target={group.parentId}
            data-board-drop-name={parent?.name ?? '上级文件夹'}
            onClick={() => onSetActiveGroup(group.parentId!)}
            className="chrome-action"
            title="返回上一级（也可以把卡片拖到这里）"
          >
            <ArrowUp size={16} />
          </button>
        )}

        <nav aria-label="当前位置" className="board-path ml-1 flex min-w-0 items-center gap-1 overflow-hidden text-sm">
          <span className="board-project max-w-44 shrink-0 truncate text-muted-foreground">{projectName}</span>
          {breadcrumbTrail.map((crumb, index) => (
            <React.Fragment key={crumb.id}>
              <ChevronRight size={14} className="shrink-0 text-muted-foreground/60" />
              {index === breadcrumbTrail.length - 1 ? (
                <div className="flex min-w-0 px-1">
                  <h1 title={crumb.name} className="truncate font-semibold text-foreground">{crumb.name}</h1>
                </div>
              ) : (
                <button
                  type="button"
                  data-board-drop-target={crumb.id}
                  data-board-drop-name={crumb.name}
                  onClick={() => onSetActiveGroup?.(crumb.id)}
                  className="max-w-40 truncate rounded-md px-1 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  title={`打开「${crumb.name}」（也可以把卡片拖到这里）`}
                >
                  {crumb.name}
                </button>
              )}
            </React.Fragment>
          ))}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <UpdateButton />
        {viewMode === 'grid' && !isTodoMatrixOpen && (
          <button type="button" onClick={() => handleQuickAdd('text')} className="flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90" title="新建笔记卡片">
            <Plus size={16} />
            <span className="hidden sm:inline">新建卡片</span>
          </button>
        )}
        <div className="flex items-center gap-0.5">
          <button type="button" className="chrome-action" onClick={onUndo} disabled={!canUndo} title="撤销 (Ctrl+Z)" aria-label="撤销 (Ctrl+Z)"><Undo2 size={16} /></button>
          <button type="button" className="chrome-action" onClick={onRedo} disabled={!canRedo} title="重做 (Ctrl+Y)" aria-label="重做 (Ctrl+Y)"><Redo2 size={16} /></button>
        </div>
        <div className="h-5 w-px bg-border" />
        <div className="view-switch flex items-center gap-0.5" role="group" aria-label="视图">
          {views.map(({ label, Icon, active, open }) => (
            <button key={label} type="button" onClick={open} className="view-option" aria-label={label} aria-pressed={active} title={label}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </div>
        <CanvasPreferences {...preferences} />
      </div>
    </header>
  );
}
