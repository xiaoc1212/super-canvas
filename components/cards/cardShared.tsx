import { SecretItem as Card, ProjectGroup } from '../../types';
import React from 'react';
import { type MindmapNodeVisualMeta } from '../canvas/mindmapEngine';
import { ObjectIcon, type ObjectKind } from '../ObjectIcon';

export const appendTodo = (value: string, text: string) => (value ? `${value}\n` : '') + `- [ ] ${text.trim()}`;

// ===== 所有卡片（包括思维导图节点）共用的一套骨架 =====
export const CARD_STYLES = {
    borderRadius: 'var(--radius)',
    borderWidth: '0px',
    bg: 'var(--card)',
    border: 'transparent',
    text: 'var(--card-foreground)',
    textSecondary: 'var(--muted-foreground)',
} as const;

interface CardTitleProps {
    kind: ObjectKind;
    children: React.ReactNode;
    aside?: React.ReactNode;
    className?: string;
    onPointerDownCapture?: React.PointerEventHandler;
}

/** 标题行：左边图标，中间标题，右边信息或操作 */
export function CardTitle({ kind, children, aside, className = '', onPointerDownCapture }: CardTitleProps) {
    return (
        <div className={`card-title ${className}`} onPointerDownCapture={onPointerDownCapture}>
            <ObjectIcon kind={kind} />
            <div className="min-w-0 flex-1">{children}</div>
            {aside && <div className="card-title-aside">{aside}</div>}
        </div>
    );
}

export function ChecklistProgress({ done, total }: { done: number; total: number }) {
    if (!total) return null;
    return <span title={`已完成 ${done} 项，共 ${total} 项`}>{done} / {total}</span>;
}

export function BoardFolderIcon({ count, tint }: { count: number; tint?: string }) {
    return (
        <svg className="obj board-folder" style={tint ? { '--tint': tint } as React.CSSProperties : undefined} viewBox="0 0 56 46" aria-hidden="true">
            <path className="b" d="M3 8a5 5 0 0 1 5-5h12a5 5 0 0 1 3.6 1.6L26.4 7.4A5 5 0 0 0 30 9h18a5 5 0 0 1 5 5v6H3Z" />
            {count > 0 && <rect className="w" x="8" y="11.5" width="40" height="12" rx="2" />}
            <path className="f" d="M3 17h50v21a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Z" />
            <path className="l" d="M3 17h50v1.2H3Z" />
            {count > 0 && <text x="28" y="34">{count}</text>}
        </svg>
    );
}

export interface LinkedGroupSummary {
    id: string;
    name: string;
    nodeType?: 'folder' | 'canvas';
    cardCount: number;
    subGroupCount: number;
    color?: string;
    previewLabels?: string[];
}

export interface ItemCardProps {
    item: Card;
    onCopy: (val: string) => void;
    onDelete: () => void;
    onUpdate: (updates: Partial<Card>) => void;
    onUpdateSilent?: (updates: Partial<Card>) => void;
    isGridView: boolean;
    isCanvasView?: boolean;
    isSimplifiedLod?: boolean;
    onAddChild?: (pendingValue?: string) => void;
    onAddSibling?: (pendingValue?: string) => void;
    mindmapMeta?: MindmapNodeVisualMeta;
    allItems?: Card[];
    isSelected?: boolean;
    editRequestToken?: number;
    renameRequestToken?: number;
    cardVisualGap?: number;
    autoLayout?: boolean;
    onOpenLinkedGroup?: (groupId: string) => void;
    linkedGroupInfo?: LinkedGroupSummary;
    sidebarTasks?: ProjectGroup[];
    onUpdateSidebarTask?: (id: string, props: Partial<ProjectGroup>) => void;
}
