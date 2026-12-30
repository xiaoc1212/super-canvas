import { Trash2 } from 'lucide-react';
import React from 'react';
import { CanvasText } from './cards/CanvasText';
import { renderBoardCard } from './cards/BoardCard';
import { type ItemCardProps } from './cards/cardShared';
import { renderImageCard } from './cards/ImageCard';
import { renderLinkCard } from './cards/LinkCard';
import { renderMindmapGridCard, renderMindmapNode } from './cards/MindmapNode';
import { renderPasswordCard } from './cards/PasswordCard';
import { renderTextCard } from './cards/TextCard';
import { renderSidebarTodoCard, renderTodoCard } from './cards/TodoCard';
import { useCardEditing } from './cards/useCardEditing';

import {
  CARD_FRAME_MARGIN_TOTAL
} from '../boardLayout';

const ItemCardInner: React.FC<ItemCardProps> = ({ item, onCopy, onDelete, onUpdate, onUpdateSilent, isGridView, isCanvasView, isSimplifiedLod = false, onAddChild, onAddSibling, mindmapMeta, allItems, isSelected, editRequestToken, renameRequestToken, cardVisualGap = CARD_FRAME_MARGIN_TOTAL, onOpenLinkedGroup, linkedGroupInfo, sidebarTasks, onUpdateSidebarTask }) => {
    const {
      cssGapVar, cssInsetVar, isEditingLabel, inlineLabel, setInlineLabel, handleLabelSave,
      handleLabelKeyDown, surfaceBorderColor, accentColor, setIsEditingContent, isEditingContent,
      mindmapInitialSelectPendingRef, inlineValue, setInlineValue, handleInlineSave, handleInlineKeyDown,
      renderLabelEditor, newTodoText, editingTodoIdx, editingTodoText, setEditingTodoText, setEditingTodoIdx,
      setNewTodoText, setCopiedField, inlineDescription, setIsEditingDescription, isEditingDescription,
      setInlineDescription, copiedField, setIsEditingLabel, revealed, setRevealed, linkRefreshCount,
          handleRefreshLinkMeta, linkMetaStatus, pastedTableSize, handleCopy, copied,
      openTextContentEditor, handleNoteChange,
    } = useCardEditing({
      item, onUpdateSilent, onUpdate, editRequestToken, isCanvasView, isSelected, onOpenLinkedGroup,
      renameRequestToken, linkedGroupInfo, cardVisualGap, onAddChild, onAddSibling, onCopy,
    });
    const gridDeleteButton = !isCanvasView ? (
        <button
            type="button"
            onPointerDown={e => e.stopPropagation()}
            onClick={(e) => {
                e.stopPropagation();
                onDelete();
            }}
            className="card-action opacity-0 hover:text-destructive! group-hover:opacity-100 focus-visible:opacity-100"
            title="删除卡片"
        >
            <Trash2 size={14} />
        </button>
    ) : null;

    if (item.type === 'caption') {
      return <CanvasText item={item} canvas={isCanvasView} selected={isSelected} editing={isEditingContent}
        value={inlineValue} setValue={setInlineValue} edit={openTextContentEditor}
        save={handleInlineSave} cancel={() => { setInlineValue(item.value); setIsEditingContent(false); }}
        remove={onDelete} update={onUpdate} measure={onUpdateSilent} gridDelete={gridDeleteButton}
        gap={cssGapVar} inset={cssInsetVar} />;
    }

    // ========== BOARD / SUB-FOLDER CARD (Milanote Spatial Folder) ==========
    if (item.type === 'board') {
        return renderBoardCard({
          item, linkedGroupInfo, isCanvasView, cssGapVar, cssInsetVar, isEditingLabel, onOpenLinkedGroup,
          inlineLabel, setInlineLabel, handleLabelSave, handleLabelKeyDown, isGridView, surfaceBorderColor,
          gridDeleteButton,
        });
    }

    // ========== MINDMAP NODE ==========
    if (item.type === 'mindmap' && isCanvasView) {
        return renderMindmapNode({
          item, mindmapMeta, cssGapVar, cssInsetVar, setIsEditingContent, isSelected,
          isEditingContent, mindmapInitialSelectPendingRef, inlineValue, setInlineValue,
          handleInlineSave, handleInlineKeyDown, onUpdate, onAddChild, onAddSibling,
        });
    }

    // ========== MINDMAP NODE (GRID / LIST VIEW) ==========
    if (item.type === 'mindmap' && !isCanvasView) {
        return renderMindmapGridCard({
          item, isGridView, surfaceBorderColor, setIsEditingContent, isEditingContent,
          gridDeleteButton, inlineValue, setInlineValue, handleInlineSave, handleInlineKeyDown,
        });
    }

    // ========== IMAGE CARD ==========
    if (item.type === 'image') {
        return renderImageCard({
          item, isCanvasView, isGridView, surfaceBorderColor, cssGapVar, cssInsetVar, setIsEditingContent,
          isEditingContent, gridDeleteButton, onUpdate, inlineValue, setInlineValue, isSelected,
          isEditingLabel, renderLabelEditor,
        });
    }
    // ========== TODO CARD ==========
    if (item.sidebarTodoList) {
        return renderSidebarTodoCard({
          sidebarTasks, item, isCanvasView, cssGapVar, cssInsetVar, onOpenLinkedGroup, onUpdateSidebarTask,
        });
    }

    if (item.type === 'todo') {
        return renderTodoCard({
          inlineValue, newTodoText, setInlineValue, onUpdate, item, isCanvasView, isGridView,
          surfaceBorderColor, cssGapVar, cssInsetVar, isEditingLabel, inlineLabel,
          setInlineLabel, handleLabelSave, handleLabelKeyDown, gridDeleteButton, editingTodoIdx,
          editingTodoText, setEditingTodoText, setEditingTodoIdx, setNewTodoText,
        });
    }
    // ========== PASSWORD CARD ==========
    if (item.type === 'password') {
        return renderPasswordCard({
          setCopiedField, item, inlineDescription, onUpdate, setIsEditingDescription, isCanvasView,
          isGridView, surfaceBorderColor, cssGapVar, cssInsetVar, setIsEditingContent,
          isEditingDescription, setInlineDescription, copiedField, gridDeleteButton, isEditingLabel,
          inlineLabel, setInlineLabel, handleLabelSave, handleLabelKeyDown, isSelected, setIsEditingLabel,
          isEditingContent, inlineValue, setInlineValue, handleInlineSave, handleInlineKeyDown, revealed,
          setRevealed,
        });
    }
    // ========== LINK CARD ==========
    if (item.type === 'link') {
        return renderLinkCard({
          item, inlineValue, linkRefreshCount, setInlineValue, onUpdate, setIsEditingContent,
          isCanvasView, isGridView, surfaceBorderColor, cssGapVar, cssInsetVar,
          isEditingContent, accentColor, handleRefreshLinkMeta, linkMetaStatus, onDelete, isSelected,
          isEditingLabel, renderLabelEditor,
        });
    }

    // ========== TEXT CARD ==========
    return renderTextCard({
      isCanvasView, isSimplifiedLod, isEditingContent, isSelected, pastedTableSize, item, isGridView,
      surfaceBorderColor, cssGapVar, cssInsetVar, isEditingLabel, setIsEditingLabel, inlineLabel, setInlineLabel,
      handleLabelSave, handleLabelKeyDown, handleCopy, copied, gridDeleteButton, openTextContentEditor,
      inlineValue, handleNoteChange, handleInlineSave, setIsEditingContent,
    });
};

export const ItemCard = React.memo(ItemCardInner, (prev, next) => {
    // 只比较数据 props，忽略函数 props 的引用变化
    return (
        prev.item === next.item &&
        prev.isGridView === next.isGridView &&
        prev.isCanvasView === next.isCanvasView &&
        prev.isSimplifiedLod === next.isSimplifiedLod &&
        prev.isSelected === next.isSelected &&
        prev.editRequestToken === next.editRequestToken &&
        prev.renameRequestToken === next.renameRequestToken &&
        prev.cardVisualGap === next.cardVisualGap &&
        prev.autoLayout === next.autoLayout &&
        prev.sidebarTasks === next.sidebarTasks &&
        prev.linkedGroupInfo?.name === next.linkedGroupInfo?.name &&
        prev.linkedGroupInfo?.nodeType === next.linkedGroupInfo?.nodeType &&
        prev.linkedGroupInfo?.cardCount === next.linkedGroupInfo?.cardCount &&
        prev.linkedGroupInfo?.color === next.linkedGroupInfo?.color &&
        prev.mindmapMeta?.depth === next.mindmapMeta?.depth &&
        prev.mindmapMeta?.descendantCount === next.mindmapMeta?.descendantCount &&
        prev.mindmapMeta?.branchSide === next.mindmapMeta?.branchSide &&
        prev.mindmapMeta?.accentColor === next.mindmapMeta?.accentColor &&
        prev.linkedGroupInfo?.subGroupCount === next.linkedGroupInfo?.subGroupCount &&
        (prev.linkedGroupInfo?.previewLabels?.join('\u0001') ?? '') === (next.linkedGroupInfo?.previewLabels?.join('\u0001') ?? '')
    );
});
