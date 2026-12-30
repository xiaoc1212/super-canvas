import { Check, Copy, Type } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { SecretItem as Card } from '../../types';
import { CARD_STYLES, CardTitle } from './cardShared';
import { TiptapTextEditor } from './TiptapTextEditor';

export interface RenderTextCardOptions {
    isCanvasView: boolean;
    isSimplifiedLod: boolean;
    isEditingContent: boolean;
    isSelected: boolean;
    pastedTableSize: { width: number; height: number; };
    item: Card;
    isGridView: boolean;
    surfaceBorderColor: string;
    cssGapVar: string;
    cssInsetVar: string;
    isEditingLabel: boolean;
    setIsEditingLabel: React.Dispatch<React.SetStateAction<boolean>>;
    inlineLabel: string;
    setInlineLabel: React.Dispatch<React.SetStateAction<string>>;
    handleLabelSave: () => void;
    handleLabelKeyDown: (e: React.KeyboardEvent) => void;
    handleCopy: () => void;
    copied: boolean;
    gridDeleteButton: JSX.Element;
    openTextContentEditor: () => void;
    inlineValue: string;
    handleNoteChange: (value: string, pasted: boolean) => void;
    handleInlineSave: () => void;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
}

export function renderTextCard({
  isCanvasView, isSimplifiedLod, isEditingContent, isSelected, pastedTableSize, item, isGridView,
  surfaceBorderColor, cssGapVar, cssInsetVar, isEditingLabel, setIsEditingLabel, inlineLabel, setInlineLabel,
  handleLabelSave, handleLabelKeyDown, handleCopy, copied, gridDeleteButton, openTextContentEditor,
  inlineValue, handleNoteChange, handleInlineSave, setIsEditingContent,
}: RenderTextCardOptions) {
    const useLodFastText = Boolean(isCanvasView && isSimplifiedLod && !isEditingContent && !isSelected);
    // 没写标题就不占标题行
    const hasTitle = Boolean(item.label) || isEditingLabel;
    const noteWidth = pastedTableSize?.width ?? (item.width || 280);
    const noteHeight = pastedTableSize?.height ?? item.height;

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} relative overflow-hidden flex flex-col`}
            style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: surfaceBorderColor, ...(isCanvasView ? { width: `calc(${noteWidth}px - ${cssGapVar})`, height: noteHeight ? `calc(${noteHeight}px - ${cssGapVar})` : undefined, maxHeight: noteHeight ? undefined : '400px', margin: cssInsetVar } : {}) }}
        >
            {hasTitle && (
                <CardTitle
                    kind="note"
                    className="px-[15px] pt-[11px]"
                    onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}
                >
                    {isEditingLabel ? (
                        <input
                            autoFocus
                            aria-label="笔记标题"
                            placeholder="标题"
                            value={inlineLabel}
                            onChange={e => setInlineLabel(e.target.value)}
                            onBlur={handleLabelSave}
                            onKeyDown={handleLabelKeyDown}
                        />
                    ) : (
                        <div data-card-title className="truncate" title={item.label}>{item.label}</div>
                    )}
                </CardTitle>
            )}
            {!isEditingLabel && (
                <div className="absolute right-1.5 top-2 z-10 flex rounded-md bg-[var(--card-raised)] opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                    {!item.label && (
                        <button type="button" className="card-action" onPointerDown={e => e.stopPropagation()} onClick={() => { setInlineLabel(''); setIsEditingLabel(true); }} title="添加标题">
                            <Type size={16} />
                        </button>
                    )}
                    <button type="button" className="card-action" data-done={copied} onPointerDown={(e) => e.stopPropagation()} onClick={handleCopy} title="复制">
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                    {gridDeleteButton}
                </div>
            )}
            <div
                className={`relative flex flex-1 flex-col bg-transparent px-[15px] ${hasTitle ? 'pt-1.5' : 'pt-[13px]'} ${isCanvasView ? 'min-h-0 overflow-hidden' : 'pb-3.5'}`}
                onDoubleClick={e => {
                    e.stopPropagation();
                    if (!isEditingContent && !(e.target as Element).closest('button, a')) openTextContentEditor();
                }}
            >
                {useLodFastText ? (
                    <div className="line-clamp-8 whitespace-pre-wrap break-words text-sm leading-relaxed text-card-foreground/80 select-none">
                        {inlineValue || '空白笔记'}
                    </div>
                ) : (
                    <TiptapTextEditor
                        value={inlineValue}
                        onChange={handleNoteChange}
                        onBlur={handleInlineSave}
                        isCanvasView={isCanvasView}
                        isGridView={isGridView}
                        itemHeight={noteHeight}
                        isSelected={isSelected}
                        isEditing={isEditingContent}
                        setIsEditing={setIsEditingContent}
                    />
                )}
            </div>
        </motion.div>
    );
}
