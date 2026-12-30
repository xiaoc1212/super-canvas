import React, { useCallback, useEffect, useRef, useState } from 'react';
import { type DraftPatch, releaseDraft, setDraft } from '../../store/drafts';
import { SecretItem as Card } from '../../types';
import { measureMarkdownTableCard } from '../canvas/clipboardUtils';
import { useLinkPreview } from './useLinkPreview';
import { appendTodo, CARD_STYLES, LinkedGroupSummary } from './cardShared';

export interface UseCardEditingOptions {
    item: Card;
    onUpdateSilent: (updates: Partial<Card>) => void;
    onUpdate: (updates: Partial<Card>) => void;
    editRequestToken: number;
    isCanvasView: boolean;
    isSelected: boolean;
    onOpenLinkedGroup: (groupId: string) => void;
    renameRequestToken: number;
    linkedGroupInfo: LinkedGroupSummary;
    cardVisualGap: number;
    onAddChild: (pendingValue?: string) => void;
    onAddSibling: (pendingValue?: string) => void;
    onCopy: (val: string) => void;
}

export function useCardEditing({
  item, onUpdateSilent, onUpdate, editRequestToken, isCanvasView, isSelected, onOpenLinkedGroup,
  renameRequestToken, linkedGroupInfo, cardVisualGap, onAddChild, onAddSibling, onCopy,
}: UseCardEditingOptions) {
    const [revealed, setRevealed] = useState(false);
    const [copied, setCopied] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [isEditingContent, setIsEditingContent] = useState(() => !!item.isNew);
    const [inlineValue, setInlineValue] = useState(item.value);
    const [pastedTableSize, setPastedTableSize] = useState<{ width: number; height: number }>();
    const [isEditingLabel, setIsEditingLabel] = useState(false);
    const [inlineLabel, setInlineLabel] = useState(item.label || '');
    const [isEditingDescription, setIsEditingDescription] = useState(false);
    const [inlineDescription, setInlineDescription] = useState(item.description || '');
    const [editingTodoIdx, setEditingTodoIdx] = useState<number | null>(null);
    const [editingTodoText, setEditingTodoText] = useState('');
    // 正在输入的新待办；提交前不写入清单，因此一条待办只占一步撤销
    const [newTodoText, setNewTodoText] = useState<string | null>(null);
    const handledEditRequest = useRef<number>(undefined);
    const handledRenameRequest = useRef<number>(undefined);
    const skipNextBlurSaveRef = useRef(false);
    const mindmapInitialSelectPendingRef = useRef(Boolean(item.type === 'mindmap' && item.isNew));

    useEffect(() => {
        setInlineValue(item.value);
    }, [item.value]);

    useEffect(() => {
        setInlineDescription(item.description || '');
    }, [item.description]);

    useEffect(() => {
        setInlineLabel(item.label || '');
    }, [item.label]);

    // 登记尚未提交的编辑内容，让自动保存与关窗兜底都能带上它
    useEffect(() => {
        const patch: DraftPatch = {};
        if (isEditingContent && inlineValue !== item.value) Object.assign(patch, { value: inlineValue }, pastedTableSize);
        if (isEditingLabel && inlineLabel !== (item.label || '')) patch.label = inlineLabel;
        if (isEditingDescription && inlineDescription !== (item.description || '')) patch.description = inlineDescription;
        if (item.type === 'todo' && editingTodoIdx !== null) {
            const lines = (inlineValue || '').split('\n');
            const isChecked = /^(- )?\[x\] /.test(lines[editingTodoIdx] ?? '');
            const value = lines.map((line, index) => index === editingTodoIdx ? (isChecked ? '- [x] ' : '- [ ] ') + editingTodoText : line).join('\n');
            if (value !== item.value) patch.value = value;
        } else if (item.type === 'todo' && newTodoText?.trim()) {
            patch.value = appendTodo(item.value, newTodoText);
        }
        setDraft(item.id, patch);
    }, [item, isEditingContent, inlineValue, pastedTableSize, isEditingLabel, inlineLabel, isEditingDescription, inlineDescription, editingTodoIdx, editingTodoText, newTodoText]);

    useEffect(() => () => releaseDraft(item.id), [item.id]);

    useEffect(() => {
        if (item.isNew) {
            // 静默清除 isNew 标识，避免消耗 Ctrl+Z 撤销栈
            (onUpdateSilent ?? onUpdate)({ isNew: false });
        }
    }, [item.isNew, onUpdateSilent, onUpdate]);

    const { status: linkMetaStatus, refresh: handleRefreshLinkMeta, refreshCount: linkRefreshCount } = useLinkPreview(item, onUpdateSilent ?? onUpdate);

    const openTextContentEditor = useCallback(() => {
        setInlineValue(item.value);
        setIsEditingContent(true);
    }, [item.value]);

    useEffect(() => {
        if (!editRequestToken || !isCanvasView || !isSelected || item.sidebarTodoList || handledEditRequest.current === editRequestToken) return;
        handledEditRequest.current = editRequestToken;
        if (item.type === 'board') {
            if (item.linkedGroupId) onOpenLinkedGroup?.(item.linkedGroupId);
            return;
        }
        if (item.type === 'todo') {
            if (!item.value) {
                setNewTodoText('');
                return;
            }
            setEditingTodoIdx(0);
            const firstLine = item.value.split('\n')[0];
            setEditingTodoText(firstLine.replace(/^[-]?[ ]?\[[ x]\] /, ''));
            return;
        }
        openTextContentEditor();
    }, [editRequestToken, item.type, item.value, item.linkedGroupId, item.sidebarTodoList, isCanvasView, isSelected, onOpenLinkedGroup, openTextContentEditor]);

    useEffect(() => {
        if (!renameRequestToken || handledRenameRequest.current === renameRequestToken) return;
        handledRenameRequest.current = renameRequestToken;
        if (item.type === 'caption') {
            openTextContentEditor();
        } else if (item.type === 'password') {
            setInlineDescription(item.description || '');
            setIsEditingDescription(true);
        } else {
            setInlineLabel(item.label || (item.type === 'board' ? linkedGroupInfo?.name : '') || '');
            setIsEditingLabel(true);
        }
    }, [renameRequestToken, item.type, item.label, item.description, linkedGroupInfo?.name]);

    // 失焦时自动保存并退出编辑态
    const handleInlineSave = () => {
        if (skipNextBlurSaveRef.current) {
            skipNextBlurSaveRef.current = false;
            return;
        }
        if (inlineValue !== item.value) {
            // Creating and filling a new text box should form a single undo step.
            const commit = item.type === 'caption' && !item.value ? onUpdateSilent ?? onUpdate : onUpdate;
            commit({ value: inlineValue, ...pastedTableSize });
        }
        setPastedTableSize(undefined);
        setIsEditingContent(false);
    };

    const handleNoteChange = (value: string, pasted: boolean) => {
        setInlineValue(value);
        if (!pasted || !isCanvasView) return;

        const fitted = measureMarkdownTableCard(value, {
            width: Math.max(item.width ?? 280, pastedTableSize?.width ?? 0),
            height: Math.max(item.height ?? 180, pastedTableSize?.height ?? 0),
            gap: cardVisualGap,
            toolbar: 42,
        });
        if (fitted) setPastedTableSize(fitted);
    };

    // XMind / 幕布速记流：编辑态 Tab 建子、Enter 建同级（根节点建一级分支）、Shift+Enter 换行、Esc 保存退出
    const handleInlineKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return;
        if (item.type === 'mindmap' && isCanvasView) {
            if (e.key === 'Tab' && !e.shiftKey && onAddChild) {
                e.preventDefault();
                e.stopPropagation();
                skipNextBlurSaveRef.current = true;
                setIsEditingContent(false);
                onAddChild(inlineValue !== item.value ? inlineValue : undefined);
                return;
            }
            if (e.key === 'Enter' && !e.shiftKey && onAddSibling) {
                e.preventDefault();
                e.stopPropagation();
                skipNextBlurSaveRef.current = true;
                setIsEditingContent(false);
                onAddSibling(inlineValue !== item.value ? inlineValue : undefined);
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                handleInlineSave();
                return;
            }
            return;
        }

        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleInlineSave();
        } else if (e.key === 'Escape') {
            setInlineValue(item.value);
            setIsEditingContent(false);
        }
    };

    const handleLabelSave = () => {
        if (inlineLabel !== item.label) {
            onUpdate({ label: inlineLabel });
        }
        setIsEditingLabel(false);
    };

    const handleLabelKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleLabelSave();
        } else if (e.key === 'Escape') {
            setInlineLabel(item.label || '');
            setIsEditingLabel(false);
        }
    };

    const renderLabelEditor = (className: string) => (
        <input
            autoFocus
            aria-label="卡片名称"
            value={inlineLabel}
            onChange={e => setInlineLabel(e.target.value)}
            onBlur={handleLabelSave}
            onKeyDown={handleLabelKeyDown}
            onPointerDown={e => e.stopPropagation()}
            onDoubleClick={e => e.stopPropagation()}
            className={className}
        />
    );

    const handleCopy = () => {
        onCopy(item.value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const accentColor = 'var(--folder)';
    const surfaceBorderColor = isSelected && !isCanvasView ? 'var(--primary)' : CARD_STYLES.border;
    const cardFrameMarginTotal = Math.max(0, cardVisualGap);
    const cardFrameMargin = cardFrameMarginTotal / 2;
    const cssGapVar = `var(--canvas-card-gap, ${cardFrameMarginTotal}px)`;
    const cssInsetVar = `var(--canvas-card-inset, ${cardFrameMargin}px)`;

    return {
      cssGapVar, cssInsetVar, isEditingLabel, inlineLabel, setInlineLabel, handleLabelSave,
      handleLabelKeyDown, surfaceBorderColor, accentColor, setIsEditingContent, isEditingContent,
      mindmapInitialSelectPendingRef, inlineValue, setInlineValue, handleInlineSave, handleInlineKeyDown,
      renderLabelEditor, newTodoText, editingTodoIdx, editingTodoText, setEditingTodoText, setEditingTodoIdx,
      setNewTodoText, setCopiedField, inlineDescription, setIsEditingDescription, isEditingDescription,
      setInlineDescription, copiedField, setIsEditingLabel, revealed, setRevealed, linkRefreshCount, handleRefreshLinkMeta, linkMetaStatus, pastedTableSize, handleCopy, copied,
      openTextContentEditor, handleNoteChange,
    };
}
