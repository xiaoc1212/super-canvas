import { ChevronDown, ChevronRight, Group } from 'lucide-react';
import React from 'react';
import { type CanvasFrame, type Project, type ProjectGroup } from '../../types';
import { frameKey } from './sidebarSelection';
import { TREE_BASE_OFFSET, TREE_INDENT } from './sidebarTree';
import { TreeRow } from './TreeRow';

export interface RenderFrameRowOptions {
    frame: CanvasFrame;
    normalizedQuery: string;
    expanded: Record<string, boolean>;
    board: ProjectGroup;
    editingFrameId: string;
    openFrame: (projectId: string, groupId: string, frameId: string) => void;
    project: Project;
    setEditingFrameId: React.Dispatch<React.SetStateAction<string>>;
    projectsRef: React.RefObject<Project[]>;
    onUpdateGroupProps: (projectId: string, groupId: string, props: Partial<ProjectGroup>) => void;
    depth: number;
    members: React.ReactNode[];
    toggleNodeExpanded: (id: string) => void;
}

export function renderFrameRow({
  frame, normalizedQuery, expanded, board, editingFrameId, openFrame,
  project, setEditingFrameId, projectsRef, onUpdateGroupProps, depth, members,
  toggleNodeExpanded,
}: RenderFrameRowOptions) {
    const expandKey = `frame:${frame.id}`;
    const isExpanded = Boolean(normalizedQuery) || expanded[expandKey] !== false;
    const isEditing = editingFrameId === frame.id;
    const saveTitle = (rawValue: string) => {
      const title = rawValue.trim();
      setEditingFrameId(null);
      const frames = projectsRef.current
        .find(entry => entry.id === project.id)?.groups
        .find(entry => entry.id === board.id)?.canvasFrames;
      const current = frames?.find(entry => entry.id === frame.id);
      if (!title || !frames || !current || title === current.title) return;
      const canvasFrames = frames.map(entry => entry.id === frame.id ? { ...entry, title } : entry);
      onUpdateGroupProps(project.id, board.id, { canvasFrames });
    };
    return (
      <div key={frame.id} data-sidebar-frame-id={frame.id}>
            <TreeRow
              rowKey={frameKey(board.id, frame.id)}
              tone="card"
              className={`grid h-8 grid-cols-[18px_20px_minmax(0,1fr)] items-center gap-1.5 rounded-md pr-2 text-list`}
              style={{ paddingLeft: TREE_BASE_OFFSET + depth * TREE_INDENT }}
            >
              {members.length > 0 ? (
                <button
                  type="button"
                  aria-label={isExpanded ? '收起组成员' : '展开组成员'}
                  aria-expanded={isExpanded}
                  onClick={() => toggleNodeExpanded(expandKey)}
                  className="flex size-[18px] cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
                >
                  {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              ) : <span />}
              <span className="flex size-5 items-center justify-center text-primary/80">
                <Group size={14} />
              </span>
              {isEditing ? (
                <input
                  autoFocus
                  aria-label="组名称"
                  defaultValue={frame.title}
                  className="h-5.5 w-full rounded-md border border-primary/70 bg-background px-1.5 text-foreground outline-none"
                  onBlur={e => saveTitle(e.currentTarget.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      saveTitle(e.currentTarget.value);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingFrameId(null);
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="w-full cursor-pointer truncate text-left"
                  title={`${frame.title}（点击在画板中定位，双击重命名）`}
                  onClick={() => openFrame(project.id, board.id, frame.id)}
                  onDoubleClick={() => setEditingFrameId(frame.id)}
                >
                  {frame.title}
                </button>
              )}
            </TreeRow>
        {isExpanded && members.length > 0 && <div className="space-y-px">{members}</div>}
      </div>
    );
}
