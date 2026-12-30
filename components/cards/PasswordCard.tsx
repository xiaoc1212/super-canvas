import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { SecretItem as Card } from '../../types';
import { CARD_STYLES, CardTitle } from './cardShared';

const ROW = 'grid grid-cols-[28px_minmax(0,1fr)_26px] items-center gap-1.5';
const ROW_LABEL = 'text-list text-muted-foreground select-none';
const FIELD = 'h-[30px] w-full min-w-0 rounded-md bg-muted px-2.5 text-list text-foreground';

export interface RenderPasswordCardOptions {
    setCopiedField: React.Dispatch<React.SetStateAction<string>>;
    item: Card;
    inlineDescription: string;
    onUpdate: (updates: Partial<Card>) => void;
    setIsEditingDescription: React.Dispatch<React.SetStateAction<boolean>>;
    isCanvasView: boolean;
    isGridView: boolean;
    surfaceBorderColor: string;
    cssGapVar: string;
    cssInsetVar: string;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
    isEditingDescription: boolean;
    setInlineDescription: React.Dispatch<React.SetStateAction<string>>;
    copiedField: string;
    gridDeleteButton: JSX.Element;
    isEditingLabel: boolean;
    inlineLabel: string;
    setInlineLabel: React.Dispatch<React.SetStateAction<string>>;
    handleLabelSave: () => void;
    handleLabelKeyDown: (e: React.KeyboardEvent) => void;
    isSelected: boolean;
    setIsEditingLabel: React.Dispatch<React.SetStateAction<boolean>>;
    isEditingContent: boolean;
    inlineValue: string;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    handleInlineSave: () => void;
    handleInlineKeyDown: (e: React.KeyboardEvent) => void;
    revealed: boolean;
    setRevealed: React.Dispatch<React.SetStateAction<boolean>>;
}

export function renderPasswordCard({
  setCopiedField, item, inlineDescription, onUpdate, setIsEditingDescription, isCanvasView, isGridView,
  surfaceBorderColor, cssGapVar, cssInsetVar, setIsEditingContent, isEditingDescription,
  setInlineDescription, copiedField, gridDeleteButton, isEditingLabel, inlineLabel, setInlineLabel,
  handleLabelSave, handleLabelKeyDown, isSelected, setIsEditingLabel, isEditingContent, inlineValue,
  setInlineValue, handleInlineSave, handleInlineKeyDown, revealed, setRevealed,
}: RenderPasswordCardOptions) {
    const copyField = (field: string, value: string) => {
        navigator.clipboard.writeText(value);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };
    const copyAll = () => {
        navigator.clipboard.writeText(`标题: ${item.description || '账号密码'}\n用户名: ${item.label || ''}\n密码: ${item.value}`);
        setCopiedField('all');
        setTimeout(() => setCopiedField(null), 2000);
    };

    const handleDescriptionSave = () => {
        if (inlineDescription !== item.description) {
            onUpdate({ description: inlineDescription });
        }
        setIsEditingDescription(false);
    };

    const handleDescriptionKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') handleDescriptionSave();
        if (e.key === 'Escape') setIsEditingDescription(false);
    };

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} relative flex flex-col overflow-hidden px-[15px] pb-3.5 pt-[11px]`}
            style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: surfaceBorderColor, ...(isCanvasView ? { width: `calc(${item.width || 300}px - ${cssGapVar})`, height: item.height ? `calc(${item.height}px - ${cssGapVar})` : undefined, margin: cssInsetVar } : {}) } as React.CSSProperties}
            onDoubleClick={(e) => {
                e.stopPropagation();
                if (!(e.target as Element).closest('[data-card-title]')) setIsEditingContent(true);
            }}
        >
            <CardTitle
                kind="lock"
                className="mb-2"
                onPointerDownCapture={e => { if (isEditingDescription) e.stopPropagation(); }}
                aside={<>
                    {gridDeleteButton}
                    <button type="button" className="card-action px-1.5" data-done={copiedField === 'all'} onClick={(e) => { e.stopPropagation(); copyAll(); }} title="复制全部">
                        {copiedField === 'all' ? <Check size={14} /> : <Copy size={14} />}全部
                    </button>
                </>}
            >
                {isEditingDescription ? (
                    <input
                        autoFocus
                        aria-label="账号名称"
                        value={inlineDescription}
                        onChange={e => setInlineDescription(e.target.value)}
                        onBlur={handleDescriptionSave}
                        onKeyDown={handleDescriptionKeyDown}
                    />
                ) : (
                    <div data-card-title className="truncate">{item.description || '账号密码'}</div>
                )}
            </CardTitle>

            <div className={ROW} onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                <span className={ROW_LABEL}>账号</span>
                {isEditingLabel ? (
                    <input
                        autoFocus
                        aria-label="账号"
                        value={inlineLabel}
                        onChange={e => setInlineLabel(e.target.value)}
                        onBlur={handleLabelSave}
                        onKeyDown={handleLabelKeyDown}
                        className={`${FIELD} outline-2 outline-primary`}
                    />
                ) : (
                    <div onClick={() => { if (isSelected) setIsEditingLabel(true); }} className={`${FIELD} truncate leading-[30px] cursor-default`}>
                        {item.label || <span className="text-muted-foreground">未填写</span>}
                    </div>
                )}
                <button type="button" className="card-action" data-done={copiedField === 'user'} onClick={(e) => { e.stopPropagation(); copyField('user', item.label || ''); }} title="复制用户名">
                    {copiedField === 'user' ? <Check size={14} /> : <Copy size={14} />}
                </button>
            </div>

            <div className={`${ROW} mt-1.5`} onPointerDownCapture={e => { if (isEditingContent) e.stopPropagation(); }}>
                <span className={ROW_LABEL}>密码</span>
                {isEditingContent ? (
                    <textarea
                        autoFocus
                        aria-label="密码"
                        value={inlineValue}
                        onChange={e => setInlineValue(e.target.value)}
                        onBlur={handleInlineSave}
                        onKeyDown={handleInlineKeyDown}
                        className={`${FIELD} resize-none font-mono leading-[30px] outline-2 outline-primary`}
                        rows={1}
                    />
                ) : (
                    <div onClick={() => { if (isSelected) setIsEditingContent(true); }} className={`${FIELD} flex items-center pr-0.5! cursor-default`}>
                        <code className="min-w-0 flex-1 truncate font-mono text-list select-none">
                            {!item.value ? '未填写' : revealed ? item.value : '•'.repeat(8)}
                        </code>
                        <button type="button" className="card-action" onClick={(e) => { e.stopPropagation(); setRevealed(!revealed); }} title={revealed ? '隐藏' : '显示'}>
                            {revealed ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                    </div>
                )}
                <button type="button" className="card-action" data-done={copiedField === 'pwd'} onClick={(e) => { e.stopPropagation(); copyField('pwd', item.value); }} title="复制密码">
                    {copiedField === 'pwd' ? <Check size={14} /> : <Copy size={14} />}
                </button>
            </div>
        </motion.div>
    );
}
