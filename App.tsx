import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SidebarProjects } from './components/SidebarProjects';
import { SidebarGroups } from './components/SidebarGroups';
import { ContentArea } from './components/ContentArea';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { Project, ProjectGroup, SecretItem, normalizeProjectData, normalizeSecretItem } from './types';
import { INITIAL_DATA } from './constants';
import { Menu, X } from 'lucide-react';

const LOCAL_STORAGE_KEY = 'config-vault-data-v1';

export default function App() {
  // 惰性初始化：直接从 localStorage 读取初始数据，避免空数组→加载的竞态
  const [projects, setProjectsRaw] = useState<Project[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved && saved !== 'undefined' && saved !== 'null') {
      try {
        return normalizeProjectData(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to parse saved data", e);
        return normalizeProjectData(INITIAL_DATA);
      }
    }
    return normalizeProjectData(INITIAL_DATA);
  });
  const [history, setHistory] = useState<Project[][]>([]);
  const [future, setFuture] = useState<Project[][]>([]);

  const setProjects = useCallback((valOrFunc: React.SetStateAction<Project[]>) => {
      setProjectsRaw(prev => {
          const next = typeof valOrFunc === 'function' ? valOrFunc(prev) : valOrFunc;
          if (next !== prev) {
              setHistory(h => [...h, prev].slice(-50));
              setFuture([]);
          }
          return next;
      });
  }, []);

  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          const target = e.target as HTMLElement;
          if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
              return;
          }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              if (e.shiftKey) {
                  document.dispatchEvent(new Event('app-redo'));
              } else {
                  document.dispatchEvent(new Event('app-undo'));
              }
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
              e.preventDefault();
              document.dispatchEvent(new Event('app-redo'));
          }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
      const handleUndo = () => {
          setHistory(h => {
              if (h.length === 0) return h;
              const prev = h[h.length - 1];
              setProjectsRaw(cur => {
                  setFuture(f => [cur, ...f]);
                  return prev;
              });
              return h.slice(0, -1);
          });
      };
      const handleRedo = () => {
          setFuture(f => {
              if (f.length === 0) return f;
              const next = f[0];
              setProjectsRaw(cur => {
                  setHistory(h => [...h, cur]);
                  return next;
              });
              return f.slice(1);
          });
      };
      document.addEventListener('app-undo', handleUndo);
      document.addEventListener('app-redo', handleRedo);
      return () => {
          document.removeEventListener('app-undo', handleUndo);
          document.removeEventListener('app-redo', handleRedo);
      };
  }, []);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  
  // Mobile nav state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Save Data — 防抖延迟写入 localStorage，避免每次 state 变化都阻塞主线程
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects));
    }, 500);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [projects]);

  // Set initial active states if data exists and nothing selected
  useEffect(() => {
    if (projects.length > 0 && !activeProjectId) {
      setActiveProjectId(projects[0].id);
    }
  }, [projects, activeProjectId]);

  useEffect(() => {
    const activeProj = projects.find(p => p.id === activeProjectId);
    if (activeProj && activeProj.groups.length > 0 && !activeGroupId) {
      setActiveGroupId(activeProj.groups[0].id);
    } else if (activeProj && activeProj.groups.length === 0) {
        setActiveGroupId(null);
    }
  }, [activeProjectId, projects]); // Depend on projects to auto-select new groups

  // --- Actions ---

  const addProject = (name: string) => {
    const newProject: Project = {
      id: crypto.randomUUID(),
      name,
      icon: 'Box', // Default icon
      groups: [{ id: crypto.randomUUID(), name: '默认分组', items: [] }]
    };
    setProjects(prev => [...prev, newProject]);
    setActiveProjectId(newProject.id);
    setActiveGroupId(newProject.groups[0].id);
  };

  const deleteProject = (id: string) => {
    setProjects(prev => prev.filter(p => p.id !== id));
    if (activeProjectId === id) {
        setActiveProjectId(null);
        setActiveGroupId(null);
    }
  };

  const updateProject = (id: string, name: string) => {
    setProjects(prev => prev.map(p => p.id === id ? { ...p, name } : p));
  };

  const addGroup = (projectId: string, name: string) => {
    const newGroup: ProjectGroup = {
      id: crypto.randomUUID(),
      name,
      items: []
    };
    setProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        return { ...p, groups: [...p.groups, newGroup] };
      }
      return p;
    }));
    setActiveProjectId(projectId);
    setActiveGroupId(newGroup.id);
  };

  const deleteGroup = (projectId: string, groupId: string) => {
    setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
            return { ...p, groups: p.groups.filter(g => g.id !== groupId) };
        }
        return p;
    }));
    if (activeGroupId === groupId) setActiveGroupId(null);
  };

  const updateGroup = (projectId: string, groupId: string, name: string) => {
    setProjects(prev => prev.map(p => {
        if (p.id === projectId) {
            return { ...p, groups: p.groups.map(g => g.id === groupId ? { ...g, name } : g) };
        }
        return p;
    }));
  };

  const addItem = useCallback((item: SecretItem) => {
    if (!activeProjectId || !activeGroupId) return;
    const normalizedItem = normalizeSecretItem(item);
    setProjects(prev => prev.map(p => {
      if (p.id === activeProjectId) {
        const updatedGroups = p.groups.map(g => {
          if (g.id === activeGroupId) {
            return { ...g, items: [...g.items, normalizedItem] };
          }
          return g;
        });
        return { ...p, groups: updatedGroups };
      }
      return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const deleteItem = useCallback((itemId: string) => {
    if (!activeProjectId || !activeGroupId) return;
    setProjects(prev => prev.map(p => {
        if (p.id === activeProjectId) {
            const updatedGroups = p.groups.map(g => {
                if (g.id === activeGroupId) {
                    // 递归收集所有子孙节点 ID
                    const idsToDelete = new Set<string>();
                    const collectDescendants = (parentId: string) => {
                        idsToDelete.add(parentId);
                        g.items.forEach(i => {
                            if (i.parentId === parentId && !idsToDelete.has(i.id)) {
                                collectDescendants(i.id);
                            }
                        });
                    };
                    collectDescendants(itemId);
                    return { ...g, items: g.items.filter(i => !idsToDelete.has(i.id)) };
                }
                return g;
            });
            return { ...p, groups: updatedGroups };
        }
        return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const updateItem = useCallback((itemId: string, updates: Partial<SecretItem>) => {
    if (!activeProjectId || !activeGroupId) return;
    setProjects(prev => prev.map(p => {
        if (p.id === activeProjectId) {
            const updatedGroups = p.groups.map(g => {
                if (g.id === activeGroupId) {
                    const newItems = g.items.map(i => i.id === itemId ? { ...i, ...updates } : i);
                    return { ...g, items: newItems };
                }
                return g;
            });
            return { ...p, groups: updatedGroups };
        }
        return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const updateItems = useCallback((updatesList: { id: string, updates: Partial<SecretItem> }[]) => {
    if (!activeProjectId || !activeGroupId || updatesList.length === 0) return;
    setProjects(prev => prev.map(p => {
        if (p.id === activeProjectId) {
            const updatedGroups = p.groups.map(g => {
                if (g.id === activeGroupId) {
                    const updatesMap = new Map(updatesList.map(u => [u.id, u.updates]));
                    const newItems = g.items.map(i => updatesMap.has(i.id) ? { ...i, ...updatesMap.get(i.id) } : i);
                    return { ...g, items: newItems };
                }
                return g;
            });
            return { ...p, groups: updatedGroups };
        }
        return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  const addItems = useCallback((items: SecretItem[]) => {
    if (!activeProjectId || !activeGroupId || items.length === 0) return;
    const normalizedItems = items.map(normalizeSecretItem);
    setProjects(prev => prev.map(p => {
        if (p.id === activeProjectId) {
            const updatedGroups = p.groups.map(g => {
                if (g.id === activeGroupId) {
                    return { ...g, items: [...g.items, ...normalizedItems] };
                }
                return g;
            });
            return { ...p, groups: updatedGroups };
        }
        return p;
    }));
  }, [activeProjectId, activeGroupId, setProjects]);

  // --- Derived State ---
  const activeProject = projects.find(p => p.id === activeProjectId) || null;
  const activeGroup = activeProject?.groups.find(g => g.id === activeGroupId) || null;

  return (
    <div className="flex flex-col md:flex-row h-screen w-full overflow-hidden" style={{ backgroundColor: 'var(--color-background)', color: 'var(--color-text)' }}>
      
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 border-b" style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}>
        <span className="font-bold text-lg">超级画板</span>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="p-2">
             {mobileMenuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>

      {/* Main Layout Area */}
      <div className={`
        fixed inset-0 z-40 bg-th-background md:relative md:flex md:w-auto
        transform transition-transform duration-300 ease-in-out
        ${mobileMenuOpen ? 'translate-x-0 pt-16' : '-translate-x-full pt-0'}
        md:translate-x-0 md:pt-0
        flex flex-col md:flex-row
      `}>
          <SidebarProjects 
            projects={projects} 
            activeProjectId={activeProjectId} 
            activeGroupId={activeGroupId}
            onSelectProject={(id) => { setActiveProjectId(id); setActiveGroupId(null); if(window.innerWidth < 768) setMobileMenuOpen(false); }}
            onAddProject={addProject}
            onDeleteProject={deleteProject}
            onUpdateProject={updateProject}
            onSelectGroup={(projId, groupId) => { setActiveProjectId(projId); setActiveGroupId(groupId); if(window.innerWidth < 768) setMobileMenuOpen(false); }}
            onAddGroup={addGroup}
            onDeleteGroup={deleteGroup}
            onUpdateGroup={updateGroup}
          />
      </div>

      {/* Content Area (Always visible on desktop, visible under menu on mobile) */}
      <div className="flex-1 h-full overflow-hidden relative z-0">
          <ContentArea 
            group={activeGroup} 
            onAddItem={addItem}
            onAddItems={addItems}
            onDeleteItem={deleteItem}
            onUpdateItem={updateItem}
            onUpdateItems={updateItems}
          />
      </div>

    </div>
  );
}
