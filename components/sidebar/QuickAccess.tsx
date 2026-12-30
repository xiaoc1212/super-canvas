import { ChevronDown, ChevronRight, Star, X } from 'lucide-react';
import React from 'react';
import type { Project, ProjectGroup } from '../../types';
import { useStoredFlag } from './useStoredFlag';

interface Entry { project: Project; group: ProjectGroup; hint: string }

interface QuickAccessProps {
  projects: Project[];
  activeProjectId: string | null;
  activeGroupId: string | null;
  onOpen: (projectId: string, groupId: string) => void;
  onUnfavorite: (projectId: string, groupId: string) => void;
}

/** 左侧顶部的收藏快捷入口（已隐藏最近打开，保持目录清爽） */
export function QuickAccess({ projects, activeProjectId, activeGroupId, onOpen, onUnfavorite }: QuickAccessProps) {
  const favorites: Entry[] = projects.flatMap(project =>
    project.groups
      .filter(group => group.favorite)
      .map(group => ({
        project,
        group,
        // 同名画板靠上级名称区分；其他空间里的画板显示空间名
        hint: project.id !== activeProjectId ? project.name : project.groups.find(entry => entry.id === group.parentId)?.name ?? '',
      }))
  );
  if (favorites.length === 0) return null;

  const renderRow = ({ project, group, hint }: Entry) => (
    <div key={group.id} className="group/quick relative">
      <button
        type="button"
        data-board-drop-target={group.id}
        data-board-drop-name={group.name}
        title={hint ? `${hint} / ${group.name}` : group.name}
        aria-current={group.id === activeGroupId || undefined}
        onClick={() => onOpen(project.id, group.id)}
        className={`flex h-7 w-full items-center gap-2 rounded-md pl-[30px] pr-2 text-left text-list hover:bg-accent ${
          group.id === activeGroupId ? 'font-medium text-primary' : 'text-sidebar-foreground/80 hover:text-sidebar-foreground'}`}
      >
        <span className="truncate">{group.name}</span>
        {hint && <span className="ml-auto max-w-[45%] shrink-0 truncate text-xs text-muted-foreground group-hover/quick:invisible">{hint}</span>}
      </button>
      <button
        type="button"
        onClick={() => onUnfavorite(project.id, group.id)}
        className="absolute right-1.5 top-1 hidden size-5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-sidebar-foreground group-hover/quick:flex"
        title="取消收藏"
        aria-label={`取消收藏 ${group.name}`}
      >
        <X size={14} />
      </button>
    </div>
  );

  return (
    <div className="custom-scrollbar-mac max-h-[32%] shrink-0 overflow-y-auto border-b border-sidebar-border px-1.5 pb-1.5" data-quick-access>
      <Section title="收藏" icon={<Star size={14} />} storageKey="supercanvas-sidebar-favorites-closed" count={favorites.length}>
        {favorites.map(renderRow)}
      </Section>
    </div>
  );
}

interface SectionProps { title: string; icon: React.ReactNode; storageKey: string; count: number; children: React.ReactNode }

function Section({ title, icon, storageKey, count, children }: SectionProps) {
  const [closed, setClosed] = useStoredFlag(storageKey);
  if (count === 0) return null;
  return (
    <section>
      <button
        type="button"
        aria-expanded={!closed}
        onClick={() => setClosed(!closed)}
        className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:text-sidebar-foreground"
      >
        {icon}{title}
        <span className="text-xs tabular-nums text-muted-foreground/75">{count}</span>
        <span className="ml-auto">{closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</span>
      </button>
      {!closed && children}
    </section>
  );
}
