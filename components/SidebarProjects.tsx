import React, { useState, useEffect } from 'react';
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
  const [deleteConfirm, setDeleteConfirm] = useState<{type: 'project' | 'group', projId: string, groupId?: string, name: string} | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    type: 'project' | 'group';
    projId: string;
    groupId?: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const handleGlobalClick = () => setContextMenu(null);
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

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
          // Default to expanded if not explicitly collapsed by the user
          const isExpanded = expanded[proj.id] !== false;
          const isProjActive = activeProjectId === proj.id && !activeGroupId;

          return (
          <div key={proj.id} className="flex flex-col">
              {/* Project Row */}
              <div
                className={`group flex items-center justify-between px-2.5 py-2 mb-1 rounded-md cursor-pointer transition-all hover:bg-[var(--color-surface)]`}
                style={{
                  backgroundColor: isProjActive ? 'var(--color-surface)' : '',
                  color: isProjActive ? 'var(--color-text)' : 'var(--color-text-muted)',
                }}
                onClick={() => {
                    onSelectProject(proj.id);
                    setExpanded(prev => ({ ...prev, [proj.id]: true })); // Auto expand when clicking project
                }}
                onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, type: 'project', projId: proj.id, name: proj.name });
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
                      <span className="text-[14px] font-bold tracking-wide truncate leading-normal" title={proj.name}>{proj.name}</span>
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
                        setDeleteConfirm({ type: 'project', projId: proj.id, name: proj.name });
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
                <div className="flex flex-col relative mt-1 mb-3 pl-8 before:absolute before:left-[22px] before:top-1 before:bottom-3 before:w-px before:bg-[var(--color-border)]">
                  {proj.groups.length === 0 && (
                      <div className="pl-2 py-1 text-[11px] italic" style={{ color: 'var(--color-text-muted)' }}>
                          空分组...
                      </div>
                  )}
                  {proj.groups.map(group => {
                     const isGrpActive = activeGroupId === group.id;
                     return (
                      <div
                        key={group.id}
                        className={`group/grp relative flex items-center justify-between px-2.5 py-1.5 mt-0.5 rounded-md cursor-pointer transition-all hover:bg-[var(--color-surface)]`}
                        style={{
                          backgroundColor: isGrpActive ? 'color-mix(in srgb, var(--color-primary) 15%, transparent)' : '',
                          color: isGrpActive ? 'var(--color-primary)' : 'var(--color-text-muted)',
                        }}
                        onClick={(e) => {
                            e.stopPropagation();
                            onSelectGroup(proj.id, group.id);
                        }}
                        onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setContextMenu({ x: e.clientX, y: e.clientY, type: 'group', projId: proj.id, groupId: group.id, name: group.name });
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
                              <span className="text-[13px] truncate leading-normal font-normal" style={!isGrpActive ? { color: 'var(--color-text-muted)'} : { fontWeight: 500 }} title={group.name}>{group.name}</span>
                          )}
                        </div>

                        {!editingGroupId && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirm({ type: 'group', projId: proj.id, groupId: group.id, name: group.name });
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

      {contextMenu && (
        <div 
          className="fixed z-50 min-w-[120px] rounded-lg shadow-xl py-1.5 text-[13px] border flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-100"
          style={{ top: contextMenu.y, left: contextMenu.x, backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)', color: 'var(--color-text)' }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            className="w-full text-left px-3.5 py-1.5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              if (contextMenu.type === 'project') setEditingId(contextMenu.projId);
              else setEditingGroupId(contextMenu.groupId!);
              setContextMenu(null);
            }}
          >
            重命名
          </button>
          <button
            className="w-full text-left px-3.5 py-1.5 hover:bg-red-500/10 text-red-500 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteConfirm({
                type: contextMenu.type,
                projId: contextMenu.projId,
                groupId: contextMenu.groupId,
                name: contextMenu.name
              });
              setContextMenu(null);
            }}
          >
            删除
          </button>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-th-surface border border-th shadow-y-xl shadow-black/20 w-full max-w-[340px] flex flex-col overflow-hidden rounded-2xl animate-in zoom-in-[0.97] duration-200 ease-out">
            <div className="px-6 pt-8 pb-6 flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center mb-5 text-red-500 shrink-0 ring-4 ring-red-500/5">
                <Trash2 size={26} strokeWidth={1.5} />
              </div>
              <h2 className="text-[17px] font-bold text-th mb-2">确认删除{deleteConfirm.type === 'project' ? '项目' : '分组'}</h2>
              <p className="text-[13px] text-th-secondary leading-relaxed">
                即将永久删除 <span className="font-semibold text-th border-b border-dashed border-th-muted pb-[1px]">"{deleteConfirm.name}"</span>
              </p>
              {deleteConfirm.type === 'project' && (
                <div className="mt-5 bg-red-500/5 border border-red-500/20 rounded-lg p-3 w-full text-center">
                  <p className="text-xs text-red-400 font-medium leading-relaxed">
                    警告：此操作不可逆！
                    <br/>
                    该项目及包含的所有数据将被清空。
                  </p>
                </div>
              )}
            </div>
            <div className="px-6 pb-6 pt-2 flex gap-3">
              <button 
                onClick={() => setDeleteConfirm(null)} 
                className="flex-1 px-4 py-2.5 text-[13px] font-medium text-th-secondary bg-th-surface2 border border-th hover:text-th hover:bg-th-border rounded-xl transition-all focus:outline-none active:scale-95"
              >
                取消
              </button>
              <button
                onClick={() => {
                  if (deleteConfirm.type === 'project') {
                    onDeleteProject(deleteConfirm.projId);
                  } else if (deleteConfirm.groupId) {
                    onDeleteGroup(deleteConfirm.projId, deleteConfirm.groupId);
                  }
                  setDeleteConfirm(null);
                }}
                className="flex-1 px-4 py-2.5 text-[13px] font-medium text-white bg-red-500 hover:bg-red-600 rounded-xl transition-all shadow-md shadow-red-500/20 focus:outline-none active:scale-95"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
