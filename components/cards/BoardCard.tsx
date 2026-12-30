import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { FOLDER_ICON_SIZE } from '../../boardLayout';
import { SecretItem as Card } from '../../types';
import { BoardFolderIcon, CARD_STYLES, LinkedGroupSummary } from './cardShared';

export interface RenderBoardCardOptions {
    item: Card;
    linkedGroupInfo: LinkedGroupSummary;
    isCanvasView: boolean;
    cssGapVar: string;
    cssInsetVar: string;
    isEditingLabel: boolean;
    onOpenLinkedGroup: (groupId: string) => void;
    inlineLabel: string;
    setInlineLabel: React.Dispatch<React.SetStateAction<string>>;
    handleLabelSave: () => void;
    handleLabelKeyDown: (e: React.KeyboardEvent) => void;
    isGridView: boolean;
    surfaceBorderColor: string;
    gridDeleteButton: JSX.Element;
}

export function renderBoardCard({
  item, linkedGroupInfo, isCanvasView, cssGapVar, cssInsetVar, isEditingLabel, onOpenLinkedGroup,
  inlineLabel, setInlineLabel, handleLabelSave, handleLabelKeyDown, isGridView, surfaceBorderColor,
  gridDeleteButton,
}: RenderBoardCardOptions) {
    const displayName = item.label || linkedGroupInfo?.name || '未命名文件夹';
    const cardCount = linkedGroupInfo?.cardCount ?? 0;
    const subGroupCount = linkedGroupInfo?.subGroupCount ?? 0;
    const previewLabels = linkedGroupInfo?.previewLabels ?? [];

    if (isCanvasView) {
        const linkedId = item.linkedGroupId;
        return (
            <div
                data-board-drop-target={linkedId}
                data-board-drop-name={displayName}
                className="flex select-none flex-col items-center justify-center gap-1 rounded-xl px-1.5"
                style={{
                    width: `calc(${FOLDER_ICON_SIZE.w}px - ${cssGapVar})`,
                    height: `calc(${FOLDER_ICON_SIZE.h}px - ${cssGapVar})`,
                    margin: cssInsetVar,
                }}
                onDoubleClick={e => {
                    e.stopPropagation();
                    if (!isEditingLabel && linkedId) onOpenLinkedGroup?.(linkedId);
                }}
                title={`${displayName} · 双击打开`}
            >
                <BoardFolderIcon count={cardCount + subGroupCount} tint={linkedGroupInfo?.color} />
                {isEditingLabel ? (
                    <input
                        autoFocus
                        value={inlineLabel}
                        onChange={e => setInlineLabel(e.target.value)}
                        onBlur={handleLabelSave}
                        onKeyDown={handleLabelKeyDown}
                        onPointerDown={e => e.stopPropagation()}
                        aria-label="文件夹名称"
                        className="w-full rounded-md border border-primary/60 bg-background px-1.5 text-center text-sm text-foreground"
                    />
                ) : (
                    <span className="line-clamp-2 max-w-full break-all rounded-md bg-background/90 px-1 text-center text-xs font-medium leading-tight text-foreground">
                        {displayName}
                    </span>
                )}
            </div>
        );
    }

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            data-board-drop-target={item.linkedGroupId || undefined}
            data-board-drop-name={displayName}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} relative flex flex-col justify-between overflow-hidden transition-all`}
            style={{
                borderRadius: CARD_STYLES.borderRadius,
                borderWidth: CARD_STYLES.borderWidth,
                borderStyle: 'solid',
                backgroundColor: CARD_STYLES.bg,
                borderColor: surfaceBorderColor,
                ...(isCanvasView
                    ? {
                          width: `calc(${item.width || 260}px - ${cssGapVar})`,
                          height: `calc(${item.height || 140}px - ${cssGapVar})`,
                          margin: cssInsetVar,
                      }
                    : {}),
            }}
            onDoubleClick={(e) => {
                e.stopPropagation();
                if (!isEditingLabel && item.linkedGroupId && onOpenLinkedGroup) {
                    onOpenLinkedGroup(item.linkedGroupId);
                }
            }}
        >

            <div className="flex flex-1 flex-col justify-between p-3.5 select-none">
                {/* 主体：圆角文件夹徽标 + 名称 + 操作按钮 */}
                <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <BoardFolderIcon count={0} tint={linkedGroupInfo?.color} />

                        <div className="min-w-0 flex-1" onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                            {isEditingLabel ? (
                                <input
                                    autoFocus
                                    value={inlineLabel}
                                    onChange={e => setInlineLabel(e.target.value)}
                                    onBlur={handleLabelSave}
                                    onKeyDown={handleLabelKeyDown}
                                    className="w-full rounded-md border border-primary/60 bg-background px-1.5 py-0.5 text-sm font-semibold text-foreground focus:outline-none"
                                    placeholder="输入文件夹名称..."
                                />
                            ) : (
                                <div className="truncate text-sm font-semibold text-card-foreground" title={`${displayName} · 双击打开`}>
                                    {displayName}
                                </div>
                            )}
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <span>
                                    {cardCount} 项卡片{subGroupCount > 0 ? ` · ${subGroupCount} 个子文件夹` : ''}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 删除及打开按钮 */}
                    <div className="flex shrink-0 items-center gap-1" onPointerDown={e => e.stopPropagation()}>
                        {gridDeleteButton}
                        {item.linkedGroupId && onOpenLinkedGroup && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenLinkedGroup(item.linkedGroupId!);
                                }}
                                className="flex h-6 items-center gap-1 rounded-md bg-primary/12 px-2 text-xs font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                                title="打开此空间文件夹 (或双击卡片)"
                            >
                                <span>进入</span>
                                <ArrowRight size={14} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Milanote 风格内容缩略胶囊 / 拖入归档提示 */}
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs text-muted-foreground/80">
                    {previewLabels.length > 0 ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
                            {previewLabels.slice(0, 2).map((lbl, idx) => (
                                <span
                                    key={idx}
                                    className="max-w-[96px] truncate rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                                >
                                    {lbl}
                                </span>
                            ))}
                            {cardCount > 2 && (
                                <span className="shrink-0 text-xs text-muted-foreground/70">+{cardCount - 2}</span>
                            )}
                        </div>
                    ) : (
                        <span className="truncate text-xs text-muted-foreground/70">
                            {item.description || '拖入卡片归档 · 双击打开画板'}
                        </span>
                    )}
                    <span className="shrink-0 text-xs font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
                        双击打开
                    </span>
                </div>
            </div>
        </motion.div>
    );
}
