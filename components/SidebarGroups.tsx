import React, { useState } from 'react';
import { Project, ProjectGroup } from '../types';
import { Plus, Trash2, Folder, Layers } from 'lucide-react';

interface SidebarGroupsProps {
  activeProject: Project | null;
  activeGroupId: string | null;
  onSelectGroup: (id: string) => void;
  onAddGroup: (name: string) => void;
  onDeleteGroup: (projectId: string, groupId: string) => void;
  onUpdateGroup: (projectId: string, groupId: string, name: string) => void;
}

export const SidebarGroups: React.FC<SidebarGroupsProps> = ({
  activeProject,
  activeGroupId,
  onSelectGroup,
  onAddGroup,
  onDeleteGroup,
  onUpdateGroup
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);

  if (!activeProject) {
    return (
      <div className="flex flex-col h-full border-r w-64 flex-shrink-0 items-center justify-center p-6 text-center" style={{ backgroundColor: 'var(--color-surface2)', borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>
        <Layers size={48} className="mb-4 opacity-20" />
        <p className="text-sm">请选择一个项目以查看配置组</p>
      </div>
    );
  }

  const handleAdd = () => {
    onAddGroup('未命名新分组');
  };

  return (
    <div className="flex flex-col h-full border-r w-64 flex-shrink-0" style={{ backgroundColor: 'var(--color-surface2)', borderColor: 'var(--color-border)' }}>
      <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--color-border)' }}>
        <div className="truncate pr-2">
            <h2 className="text-xs font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--color-primary)' }}>分组</h2>
            <div className="text-sm font-semibold truncate" style={{ color: 'var(--color-text)' }}>{activeProject.name}</div>
        </div>
        <button 
          onClick={handleAdd}
          className="p-1 rounded transition-colors"
          style={{ color: 'var(--color-text-muted)' }}
          title="添加分组"
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">


        {activeProject.groups.length === 0 && (
            <div className="text-center p-4 text-xs italic" style={{ color: 'var(--color-text-muted)' }}>
                暂无分组。请添加一个，例如"API密钥"或"数据库"。
            </div>
        )}

        {activeProject.groups.map((group) => (
          <div
            key={group.id}
            className={`group flex items-center justify-between px-3 py-2 rounded-md cursor-pointer transition-all`}
            style={{
              backgroundColor: activeGroupId === group.id ? 'color-mix(in srgb, var(--color-primary) 10%, transparent)' : 'transparent',
              color: activeGroupId === group.id ? 'var(--color-primary)' : 'var(--color-text-muted)',
              border: activeGroupId === group.id ? '1px solid color-mix(in srgb, var(--color-primary) 20%, transparent)' : '1px solid transparent',
            }}
            onClick={() => {
                if (activeGroupId === group.id) {
                    setEditingId(group.id);
                } else {
                    onSelectGroup(group.id);
                }
            }}
          >
             <div className="flex items-center gap-3 overflow-hidden flex-1">
              <Folder size={16} className={activeGroupId === group.id ? 'flex-shrink-0' : 'flex-shrink-0'} style={activeGroupId === group.id ? { fill: 'color-mix(in srgb, var(--color-primary) 20%, transparent)' } : undefined} />
              {editingId === group.id ? (
                  <input
                      autoFocus
                      className="w-full border text-sm px-1 py-0.5 rounded focus:outline-none"
                      style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' }}
                      defaultValue={group.name}
                      onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== group.name) onUpdateGroup(activeProject.id, group.id, val);
                          setEditingId(null);
                      }}
                      onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                              const val = e.currentTarget.value.trim();
                              if (val && val !== group.name) onUpdateGroup(activeProject.id, group.id, val);
                              setEditingId(null);
                          }
                          if (e.key === 'Escape') setEditingId(null);
                      }}
                      onClick={e => e.stopPropagation()}
                  />
              ) : (
                  <span className="text-sm font-medium truncate flex-1 leading-normal" title={group.name}>{group.name}</span>
              )}
            </div>

            {!editingId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if(confirm(`确定要删除分组 "${group.name}" 吗?`)) onDeleteGroup(activeProject.id, group.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 transition-opacity ml-2 flex-shrink-0"
                style={{ color: 'var(--color-text-muted)' }}
                title="删除"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
