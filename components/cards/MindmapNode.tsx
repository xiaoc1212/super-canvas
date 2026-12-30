import { Plus } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { getMindmapNodeSize } from '../../boardLayout';
import { SecretItem as Card } from '../../types';
import { MindmapNodeVisualMeta } from '../canvas/mindmapEngine';
import { ObjectIcon } from '../ObjectIcon';
import { CARD_STYLES, CardTitle } from './cardShared';

export interface RenderMindmapNodeOptions {
    item: Card;
    mindmapMeta: MindmapNodeVisualMeta;
    cssGapVar: string;
    cssInsetVar: string;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
    isSelected: boolean;
    isEditingContent: boolean;
    mindmapInitialSelectPendingRef: React.RefObject<boolean>;
    inlineValue: string;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    handleInlineSave: () => void;
    handleInlineKeyDown: (e: React.KeyboardEvent) => void;
    onUpdate: (updates: Partial<Card>) => void;
    onAddChild: (pendingValue?: string) => void;
    onAddSibling: (pendingValue?: string) => void;
}

export function renderMindmapNode({
  item, mindmapMeta, cssGapVar, cssInsetVar, setIsEditingContent, isSelected,
  isEditingContent, mindmapInitialSelectPendingRef, inlineValue, setInlineValue,
  handleInlineSave, handleInlineKeyDown, onUpdate, onAddChild, onAddSibling,
}: RenderMindmapNodeOptions) {
    const nodeSize = getMindmapNodeSize(item);
    const mmDepth = mindmapMeta?.depth ?? (item.parentId ? 1 : 0);
    const mmSide = mindmapMeta?.branchSide ?? item.mindmapSide ?? 'right';
    const mmDescendantCount = mindmapMeta?.descendantCount ?? 0;
    const isCollapsed = Boolean(item.mindmapCollapsed && mmDescendantCount > 0);
    const isRootNode = mmDepth === 0;
    const textToneClass = isRootNode ? 'text-card font-semibold' : 'text-sm font-medium';
    const outerEdgeClass = mmSide === 'left' ? '-left-2.5' : '-right-2.5';
    const collapseCornerClass = mmSide === 'left' ? '-left-2 -bottom-2' : '-right-2 -bottom-2';

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.12 }}
            className="relative group/mm"
            style={{ width: `calc(${nodeSize.w}px - ${cssGapVar})`, minHeight: `calc(${nodeSize.h}px - ${cssGapVar})`, margin: cssInsetVar }}
            onDoubleClick={(e) => {
                e.stopPropagation();
                setIsEditingContent(true);
            }}
        >
            <div
                data-mindmap-surface="true"
                data-mindmap-drop-target={item.id}
                data-mindmap-drop-name={item.value || item.label || (isRootNode ? '中心主题' : '新节点')}
                onClick={() => { if (isSelected && !isEditingContent) setIsEditingContent(true); }}
                className="canvas-card-surface flex min-h-full w-full items-center justify-center gap-2 overflow-hidden px-[13px] py-2"
                style={{
                    backgroundColor: CARD_STYLES.bg,
                    color: CARD_STYLES.text,
                    borderRadius: CARD_STYLES.borderRadius,
                    minHeight: `calc(${nodeSize.h}px - ${cssGapVar})`,
                }}
            >
                {isRootNode && <ObjectIcon kind="map" />}
                <div className={`min-w-0 ${isRootNode && !isEditingContent ? '' : 'flex-1'} text-center leading-[1.45] ${textToneClass}`}>
                    {isEditingContent ? (
                        <textarea
                            ref={(el) => {
                                if (el) {
                                    el.style.height = 'auto';
                                    el.style.height = `${el.scrollHeight}px`;
                                    if (mindmapInitialSelectPendingRef.current) {
                                        mindmapInitialSelectPendingRef.current = false;
                                        el.select();
                                    }
                                }
                            }}
                            autoFocus
                            value={inlineValue}
                            onChange={e => { setInlineValue(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }}
                            onBlur={handleInlineSave}
                            onKeyDown={handleInlineKeyDown}
                            className={`block w-full bg-transparent border-none text-center leading-[1.45] focus:outline-none resize-none text-card-foreground overflow-hidden ${textToneClass}`}
                            rows={1}
                            onPointerDownCapture={e => e.stopPropagation()}
                        />
                    ) : (
                        <div className="w-full whitespace-pre-wrap break-words text-center cursor-default text-card-foreground">
                            {item.value || <span className="text-primary/50 italic font-normal">{item.parentId ? '新节点' : '中心主题'}</span>}
                        </div>
                    )}
                </div>
            </div>

            {/* 折叠态：常驻显示 +N 后代计数徽标，点击立即展开 */}
            {isCollapsed && !isEditingContent && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onUpdate({ mindmapCollapsed: false });
                    }}
                    className={`absolute ${mmSide === 'left' ? '-left-3' : '-right-3'} top-1/2 -translate-y-1/2 min-w-[22px] h-5 px-1.5 rounded-full bg-[var(--folder)] text-xs font-semibold text-[var(--on-folder)] flex items-center justify-center z-50 cursor-pointer tabular-nums`}
                    title={`展开已折叠的 ${mmDescendantCount} 个节点`}
                >
                    +{mmDescendantCount}
                </button>
            )}

            {/* 展开态：外侧中点显示添加子节点按钮（左侧分支在左边，右侧/根节点在右边） */}
            {!isCollapsed && onAddChild && !isEditingContent && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onAddChild(); }}
                    className={`absolute ${outerEdgeClass} top-1/2 -translate-y-1/2 w-5 h-5 bg-primary text-primary-foreground rounded-full flex items-center justify-center opacity-0 group-hover/mm:opacity-100 hover:scale-110 hover:bg-primary/90 shadow-lg transition-all z-50 ring-2 cursor-pointer ring-card`}
                    title={item.parentId ? '添加子节点 (Tab)' : '添加一级分支 (Tab / Enter)'}
                ><Plus size={14} /></button>
            )}

            {/* 展开态且存在子节点：悬停显示轻量折叠按钮 */}
            {!isCollapsed && mmDescendantCount > 0 && !isEditingContent && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onUpdate({ mindmapCollapsed: true });
                    }}
                    className={`absolute ${collapseCornerClass} w-4 h-4 rounded-full bg-card border border-border text-muted-foreground hover:text-foreground hover:border-primary flex items-center justify-center text-xs leading-none opacity-0 group-hover/mm:opacity-100 shadow-sm transition-all z-50 cursor-pointer`}
                    title={`折叠下属 ${mmDescendantCount} 个节点`}
                >−</button>
            )}

            {onAddSibling && item.parentId && !isEditingContent && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onAddSibling(); }}
                    className="absolute left-1/2 -bottom-2.5 -translate-x-1/2 w-5 h-5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-full flex items-center justify-center opacity-0 group-hover/mm:opacity-100 hover:scale-110 shadow-lg transition-all z-50 ring-2 cursor-pointer ring-card"
                    title="添加同级节点 (Enter)"
                ><Plus size={14} /></button>
            )}

        </motion.div>
    );
}

export interface RenderMindmapGridCardOptions {
    item: Card;
    isGridView: boolean;
    surfaceBorderColor: string;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
    isEditingContent: boolean;
    gridDeleteButton: JSX.Element;
    inlineValue: string;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    handleInlineSave: () => void;
    handleInlineKeyDown: (e: React.KeyboardEvent) => void;
}

export function renderMindmapGridCard({
  item, isGridView, surfaceBorderColor, setIsEditingContent, isEditingContent, gridDeleteButton,
  inlineValue, setInlineValue, handleInlineSave, handleInlineKeyDown,
}: RenderMindmapGridCardOptions) {
    const isRoot = !item.parentId;
    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, y: 0 }}
            className={`canvas-card-surface group relative flex flex-col overflow-hidden ${isGridView ? 'h-full' : 'mb-3'}`}
            style={{
                backgroundColor: CARD_STYLES.bg,
                borderColor: surfaceBorderColor,
                color: CARD_STYLES.text,
                borderWidth: CARD_STYLES.borderWidth,
                borderStyle: 'solid',
                borderRadius: CARD_STYLES.borderRadius,
            }}
            onDoubleClick={(e) => {
                e.stopPropagation();
                setIsEditingContent(true);
            }}
        >
            <CardTitle kind="map" className="px-[15px] pt-[11px]" aside={!isEditingContent && gridDeleteButton}>{isRoot ? '中心主题' : '导图节点'}</CardTitle>
            <div className="px-[15px] pb-3.5 pt-1.5 text-sm">
                {isEditingContent ? (
                    <textarea
                        ref={(el) => {
                            if (el) {
                                el.style.height = 'auto';
                                el.style.height = `${el.scrollHeight}px`;
                            }
                        }}
                        autoFocus
                        value={inlineValue}
                        onChange={e => { setInlineValue(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }}
                        onBlur={handleInlineSave}
                        onKeyDown={handleInlineKeyDown}
                        className="w-full bg-transparent border-none focus:outline-none resize-none font-medium text-card-foreground overflow-hidden"
                        rows={1}
                        onPointerDownCapture={e => e.stopPropagation()}
                    />
                ) : (
                    <div className="whitespace-pre-wrap break-words font-medium text-card-foreground">
                        {item.value || <span className="text-muted-foreground italic font-normal">未填写</span>}
                    </div>
                )}
            </div>
        </motion.div>
    );
}
