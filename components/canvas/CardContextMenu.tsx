import { Copy, Edit2, FolderKanban, Network, Plus, Trash2, X } from 'lucide-react';
import React from 'react';

export interface RenderCardContextMenuOptions {
    contextMenuPos: { x: number; y: number; };
    item: any;
    onOpenLinkedGroup: any;
    setContextMenuPos: React.Dispatch<React.SetStateAction<{ x: number; y: number; }>>;
    onRelayoutMindmap: any;
    mindmapMeta: any;
    onUpdate: any;
    onExportMindmapMarkdown: any;
    onConvertTextToMindmap: any;
    isSelected: any;
    onSelect: any;
    setLocalRenameToken: React.Dispatch<React.SetStateAction<number>>;
    setLocalEditToken: React.Dispatch<React.SetStateAction<number>>;
    handleCopy: any;
    onDuplicate: any;
    onDeleteItem: any;
}

export function renderCardContextMenu({
  contextMenuPos, item, onOpenLinkedGroup, setContextMenuPos, onRelayoutMindmap, mindmapMeta, onUpdate,
  onExportMindmapMarkdown, onConvertTextToMindmap, isSelected, onSelect, setLocalRenameToken,
  setLocalEditToken, handleCopy, onDuplicate, onDeleteItem,
}: RenderCardContextMenuOptions) {
    return (
        <div
            className="fixed z-[10000] panel max-h-[calc(100vh-16px)] min-w-[208px] overflow-y-auto p-[5px] select-none"
            style={{ left: contextMenuPos.x, top: contextMenuPos.y }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
            {item.type === 'board' && item.linkedGroupId && onOpenLinkedGroup && (
                <>
                    <button
                        type="button"
                        onClick={() => {
                            setContextMenuPos(null);
                            onOpenLinkedGroup(item.linkedGroupId!);
                        }}
                        className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent transition-colors"
                    >
                        <span className="flex items-center gap-2"><FolderKanban size={16} />进入此子画板</span>
                        <span className="text-xs opacity-80">双击</span>
                    </button>
                    <div className="my-1 h-px bg-border" />
                </>
            )}
            {item.type === 'mindmap' && (
                <>
                    {onRelayoutMindmap && (
                        <button
                            type="button"
                            onClick={() => {
                                setContextMenuPos(null);
                                onRelayoutMindmap();
                            }}
                            className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent transition-colors"
                        >
                            <span className="flex items-center gap-2"><Network size={16} />重新整理导图</span>
                        </button>
                    )}
                    {(mindmapMeta?.descendantCount ?? 0) > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setContextMenuPos(null);
                                onUpdate({ mindmapCollapsed: !item.mindmapCollapsed });
                            }}
                            className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                        >
                            <span>{item.mindmapCollapsed ? `展开分支 (+${mindmapMeta?.descendantCount})` : `折叠分支 (${mindmapMeta?.descendantCount})`}</span>
                        </button>
                    )}
                    {mindmapMeta?.depth === 1 && (
                        <button
                            type="button"
                            onClick={() => {
                                setContextMenuPos(null);
                                const nextSide = (mindmapMeta.branchSide === 'left') ? 'right' : 'left';
                                onUpdate({ mindmapSide: nextSide });
                            }}
                            className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                        >
                            <span>{mindmapMeta.branchSide === 'left' ? '移至右侧分支' : '移至左侧分支'}</span>
                        </button>
                    )}
                    {onExportMindmapMarkdown && (
                        <button
                            type="button"
                            onClick={() => {
                                setContextMenuPos(null);
                                onExportMindmapMarkdown();
                            }}
                            className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                        >
                            <span className="flex items-center gap-2"><Copy size={16} />复制为 Markdown 大纲</span>
                        </button>
                    )}
                    <div className="my-1 h-px bg-border" />
                </>
            )}
            {(item.type === 'text' || item.type === 'todo') && onConvertTextToMindmap && (
                <>
                    <button
                        type="button"
                        onClick={() => {
                            setContextMenuPos(null);
                            onConvertTextToMindmap();
                        }}
                        className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent transition-colors"
                    >
                        <span className="flex items-center gap-2"><Network size={16} />转为思维导图</span>
                    </button>
                    <div className="my-1 h-px bg-border" />
                </>
            )}
            <button
                type="button"
                onClick={() => {
                    setContextMenuPos(null);
                    if (!isSelected) onSelect(item.id, false);
                    setLocalRenameToken(Date.now());
                }}
                className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
            >
                <span className="flex items-center gap-2"><Edit2 size={16} />{item.type === 'caption' ? '编辑文字' : '重命名'}</span>
            </button>
            {item.type !== 'board' && item.type !== 'caption' && (
                <button type="button" onClick={() => {
                    setContextMenuPos(null);
                    setLocalEditToken(Date.now());
                }} className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors">
                    <span>编辑内容</span>
                    <span className="text-xs text-muted-foreground">Enter</span>
                </button>
            )}
            <button
                type="button"
                onClick={() => {
                    setContextMenuPos(null);
                    handleCopy(item.value || '');
                }}
                className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
            >
                <span className="flex items-center gap-2"><Copy size={16} />复制文本内容</span>
                <span className="text-xs text-muted-foreground">Ctrl+C</span>
            </button>
            {onDuplicate && (
                <button
                    type="button"
                    onClick={() => {
                        setContextMenuPos(null);
                        onDuplicate();
                    }}
                    className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                    <span className="flex items-center gap-2"><Plus size={16} />创建卡片副本</span>
                    <span className="text-xs text-muted-foreground">Ctrl+D</span>
                </button>
            )}
            <div className="my-1 h-px bg-border" />
            <div className="px-2.5 py-1 text-xs font-medium text-muted-foreground">四象限待办标记</div>
            <div className="grid grid-cols-4 gap-1 px-2 py-1">
                {([
                    { q: 1 as const, label: 'Q1', color: '#ef4444', title: '重要且紧急' },
                    { q: 2 as const, label: 'Q2', color: '#3b82f6', title: '重要不紧急' },
                    { q: 3 as const, label: 'Q3', color: '#eab308', title: '紧急不重要' },
                    { q: 4 as const, label: 'Q4', color: '#22c55e', title: '不重要不紧急' },
                ]).map(({ q, label, color, title }) => {
                    const active = item.quadrant === q;
                    return (
                        <button
                            key={q}
                            type="button"
                            title={title}
                            onClick={() => {
                                setContextMenuPos(null);
                                if (active) {
                                    onUpdate({ quadrant: undefined, todoStatus: undefined });
                                } else {
                                    onUpdate({ quadrant: q, todoStatus: item.todoStatus || 'todo' });
                                }
                            }}
                            className={`flex h-6 items-center justify-center rounded-md text-xs font-bold transition-transform hover:scale-105 ${active ? 'ring-2 ring-ring text-white' : 'text-white/90 opacity-80 hover:opacity-100'}`}
                            style={{ backgroundColor: color }}
                        >
                            {label}
                        </button>
                    );
                })}
            </div>
            {item.quadrant !== undefined && (
                <button
                    type="button"
                    onClick={() => {
                        setContextMenuPos(null);
                        onUpdate({ quadrant: undefined, todoStatus: undefined });
                    }}
                    className="flex w-full h-8 items-center gap-2 rounded-md px-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                    <X size={16} />移出四象限待办
                </button>
            )}
            <div className="my-1 h-px bg-border" />
            <button
                type="button"
                onClick={() => {
                    setContextMenuPos(null);
                    onDeleteItem(item.id);
                }}
                className="flex w-full items-center h-8 justify-between rounded-md px-2.5 text-sm text-destructive hover:bg-destructive/10 transition-colors"
            >
                <span className="flex items-center gap-2"><Trash2 size={16} />删除卡片</span>
                <span className="text-xs opacity-70">Del</span>
            </button>
        </div>
    );
}
