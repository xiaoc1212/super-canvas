import React, { useState } from 'react';
import { Project, ProjectGroup } from '../types';
import { DynamicIcon } from './Icons';
import { ThemeSwitcher } from './ThemeSwitcher';
import { Plus, Trash2, FolderOpen, Folder, ChevronDown, ChevronRight, Layers } from 'lucide-react';

interface SidebarProjectsProps {
  projects: Project[];
  activeProjectId: string | null;
  activeGroupId: string | null;
  onSelectProject: (id: string) => void;
  onAddProject: (name: string) => void;
  onDeleteProject: (id: string) => void;
  onUpdateProject: (id: string, name: string) => void;
  onSelectGroup: (projectId: string, groupId: string) => void;
  onAddGroup: (projectId: string, name: string) => void;
  onDeleteGroup: (projectId: string, groupId: string) => void;
  onUpdateGroup: (projectId: string, groupId: string, name: string) => void;
}

export const SidebarProjects: React.FC<SidebarProjectsProps> = ({
  projects,
  activeProjectId,
  activeGroupId,
  onSelectProject,
  onAddProject,
  onDeleteProject,
  onUpdateProject,
  onSelectGroup,
  onAddGroup,
  onDeleteGroup,
  onUpdateGroup
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const handleAdd = () => {
    onAddProject('未命名新项目');
  };

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded(prev => ({ ...prev, [id]: prev[id] === undefined ? false : !prev[id] }));
  };

  return (
    <div className="flex flex-col h-full border-r w-64 flex-shrink-0" style={{ backgroundColor: 'var(--color-surface2)', borderColor: 'var(--color-border)' }}>
      <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--color-border)' }}>
        <h2 className="text-sm font-semibold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>项目资源管理器</h2>
        <button 
          onClick={handleAdd}
          className="p-1 rounded transition-colors hover:text-white"
          style={{ color: 'var(--color-text-muted)' }}
          title="新建项目"
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {projects.length === 0 && (
            <div className="text-center p-4 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                暂无项目，请点击右上角添加。
            </div>
        )}

        {projects.map((proj) => {
          // Default expand active project
          const isExpanded = expanded[proj.id] !== undefined ? expanded[proj.id] : (activeProjectId === proj.id);
          const isProjActive = activeProjectId === proj.id && !activeGroupId;

          return (
          <div key={proj.id} className="flex flex-col">
              {/* Project Row */}
              <div
                className={`group flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer transition-all`}
                style={{
                  backgroundColor: isProjActive ? 'var(--color-surface)' : 'transparent',
                  color: isProjActive ? 'var(--color-text)' : 'var(--color-text-muted)',
                }}
                onClick={() => {
                    if (isProjActive) {
                        setEditingId(proj.id);
                    } else {
                        onSelectProject(proj.id);
                        setExpanded(prev => ({ ...prev, [proj.id]: true })); // Auto expand when clicking project
                    }
                }}
              >
                <div className="flex items-center gap-1.5 overflow-hidden flex-1">
                  <div onClick={(e) => toggleExpand(proj.id, e)} className="p-0.5 hover:bg-black/10 rounded cursor-pointer transition-colors" style={{ color: 'var(--color-text-muted)' }}>
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </div>
                  <DynamicIcon name={proj.icon} size={15} className="flex-shrink-0" style={isProjActive ? { color: 'var(--color-primary)' } : undefined} />
                  {editingId === proj.id ? (
                      <input
                          autoFocus
                          className="w-full border text-sm px-1 py-0 rounded focus:outline-none"
                          style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' }}
                          defaultValue={proj.name}
                          onBlur={(e) => {
                              const val = e.target.value.trim();
                              if (val && val !== proj.name) onUpdateProject(proj.id, val);
                              setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                  const val = e.currentTarget.value.trim();
                                  if (val && val !== proj.name) onUpdateProject(proj.id, val);
                                  setEditingId(null);
                              }
                              if (e.key === 'Escape') setEditingId(null);
                          }}
                          onClick={e => e.stopPropagation()}
                      />
                  ) : (
                      <span className="text-[13px] font-medium truncate leading-normal" title={proj.name}>{proj.name}</span>
                  )}
                </div>
                
                {!editingId && (
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddGroup(proj.id, '新分组');
                        setExpanded(prev => ({ ...prev, [proj.id]: true })); // Auto expand
                      }}
                      className="p-1 hover:text-white transition-colors"
                      title="添加子分组"
                    >
                      <Plus size={13} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if(confirm(`确定要删除项目 "${proj.name}" 及所有子分组吗?`)) onDeleteProject(proj.id);
                      }}
                      className="p-1 hover:text-red-400 transition-colors"
                      title="删除项目"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>

              {/* Groups (Children) */}
              {isExpanded && (
                <div className="flex flex-col relative mt-0.5 mb-1 pl-4 before:absolute before:left-[14px] before:top-0 before:bottom-[10px] before:w-px before:bg-white/10">
                  {proj.groups.length === 0 && (
                      <div className="pl-6 py-1 text-[11px] italic" style={{ color: 'var(--color-text-muted)' }}>
                          空分组...
                      </div>
                  )}
                  {proj.groups.map(group => {
                     const isGrpActive = activeGroupId === group.id;
                     return (
                      <div
                        key={group.id}
                        className={`group/grp relative flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer transition-all ml-2`}
                        style={{
                          backgroundColor: isGrpActive ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)' : 'transparent',
                          color: isGrpActive ? 'var(--color-primary)' : 'opacity-80',
                        }}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (isGrpActive) {
                                setEditingGroupId(group.id);
                            } else {
                                onSelectGroup(proj.id, group.id);
                            }
                        }}
                      >
                         <div className="flex items-center gap-2 overflow-hidden flex-1">
                          <Layers size={14} className="flex-shrink-0 opacity-70" />
                          {editingGroupId === group.id ? (
                              <input
                                  autoFocus
                                  className="w-full border text-sm px-1 py-0 rounded focus:outline-none"
                                  style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' }}
                                  defaultValue={group.name}
                                  onBlur={(e) => {
                                      const val = e.target.value.trim();
                                      if (val && val !== group.name) onUpdateGroup(proj.id, group.id, val);
                                      setEditingGroupId(null);
                                  }}
                                  onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                          const val = e.currentTarget.value.trim();
                                          if (val && val !== group.name) onUpdateGroup(proj.id, group.id, val);
                                          setEditingGroupId(null);
                                      }
                                      if (e.key === 'Escape') setEditingGroupId(null);
                                  }}
                                  onClick={e => e.stopPropagation()}
                              />
                          ) : (
                              <span className="text-[13px] font-medium truncate leading-normal" style={!isGrpActive ? { color: 'var(--color-text-muted)'} : undefined} title={group.name}>{group.name}</span>
                          )}
                        </div>

                        {!editingGroupId && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if(confirm(`确定要删除分组 "${group.name}" 吗?`)) onDeleteGroup(proj.id, group.id);
                            }}
                            className="opacity-0 group-hover/grp:opacity-100 p-1 hover:text-red-400 transition-opacity ml-2 flex-shrink-0"
                            style={{ color: 'var(--color-text-muted)' }}
                            title="删除分组"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                     );
                  })}
                </div>
              )}
          </div>
        )})}
      </div>
      
      <div className="p-3 border-t flex flex-col gap-3" style={{ borderColor: 'var(--color-border)' }}>
         <ThemeSwitcher />
         <div className="text-xs flex items-center gap-2" style={{ color: 'var(--color-text-muted)' }}>
            <FolderOpen size={14} />
            <span>本地存储模式 (LocalStorage)</span>
         </div>
      </div>
    </div>
  );
};
