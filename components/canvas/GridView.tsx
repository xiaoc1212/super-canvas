import { FolderKanban } from 'lucide-react';
import { SecretItem as Card, ProjectGroup } from '../../types';
import { ItemCard } from '../ItemCard';
import { LinkedGroupSummary } from '../cards/cardShared';

export interface RenderGridViewOptions {
    viewMode: "grid" | "canvas";
    group: ProjectGroup;
    isAdding: boolean;
    canvasItems: Card[];
    handleCopy: (text: string) => void;
    confirmFolderDelete: (ids: string[], confirm: () => void) => void;
    onDeleteItem: (itemId: string) => void;
    onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
    onUpdateItemSilent: (itemId: string, updates: Partial<Card>) => void;
    onSetActiveGroup: (groupId: string) => void;
    linkedGroupSummaryMap: Map<string, LinkedGroupSummary>;
    sidebarTasks: ProjectGroup[];
    onUpdateGroupProps: (groupId: string, props: Record<string, any>) => void;
}

export function renderGridView({
    viewMode,
    group,
    isAdding,
    canvasItems,
    handleCopy,
    confirmFolderDelete,
    onDeleteItem,
    onUpdateItem,
    onUpdateItemSilent,
    onSetActiveGroup,
    linkedGroupSummaryMap,
    sidebarTasks,
    onUpdateGroupProps,
}: RenderGridViewOptions) {
    return (
        <div className={viewMode === 'grid' ? "board-grid grid gap-5" : "space-y-2"}>
          {group.items.length === 0 && !isAdding && (
            <div className={`flex flex-col items-center justify-center py-14 text-muted-foreground border-2 border-dashed border-border rounded-xl ${viewMode === 'grid' ? 'col-span-full' : ''}`}>
              <FolderKanban size={24} className="mb-3 opacity-25 text-primary" />
              <p className="text-sm">点击「新建卡片」开始记录</p>
            </div>
          )}

          {canvasItems.map(item => (
            <ItemCard
              key={item.id}
              item={item}
              onCopy={handleCopy}
              onDelete={() => confirmFolderDelete([item.id], () => onDeleteItem(item.id))}
              onUpdate={(updates) => onUpdateItem(item.id, updates)}
              onUpdateSilent={(updates) => (onUpdateItemSilent ?? onUpdateItem)(item.id, updates)}
              isGridView={viewMode === 'grid'}
              onOpenLinkedGroup={onSetActiveGroup}
              linkedGroupInfo={item.linkedGroupId ? linkedGroupSummaryMap.get(item.linkedGroupId) : undefined}
              sidebarTasks={item.sidebarTodoList ? sidebarTasks : undefined}
              onUpdateSidebarTask={onUpdateGroupProps}
            />
          ))}
        </div>
    );
}
