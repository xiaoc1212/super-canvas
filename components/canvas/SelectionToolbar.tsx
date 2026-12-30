import { AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDownAZ, Columns3, Group, LayoutGrid, Palette, Rows3, Trash2 } from 'lucide-react';
import React from 'react';
import { SecretItem as Card } from '../../types';
import { selectionActionClass } from '../ContentArea';

export interface RenderSelectionToolbarOptions {
    selectionToolbarElRef: React.RefObject<HTMLDivElement>;
    selectionCount: number;
    selectedCards: Card[];
    selectedDrawingCount: number;
    showBrushSettings: boolean;
    onToggleBrushSettings: () => void;
    createCanvasFrame: (cardIds: string[]) => void;
    handleAlignLeft: () => void;
    handleAlignRight: () => void;
    handleAlignTop: () => void;
    handleAlignBottom: () => void;
    handleArrangeHorizontal: () => void;
    handleArrangeVertical: () => void;
    handleArrangeGridSelected: (sortBy?: "position" | "name" | "count") => void;
    handleDeleteSelection: () => void;
}

export function renderSelectionToolbar({
  selectionToolbarElRef, selectionCount, selectedCards, selectedDrawingCount, showBrushSettings,
  onToggleBrushSettings, createCanvasFrame, handleAlignLeft, handleAlignRight,
  handleAlignTop, handleAlignBottom, handleArrangeHorizontal, handleArrangeVertical,
  handleArrangeGridSelected, handleDeleteSelection,
}: RenderSelectionToolbarOptions) {
    return (
        <div
          ref={selectionToolbarElRef}
          role="toolbar"
          aria-label="选区操作"
          className="toolbar-container absolute left-0 top-0 z-40 flex w-max panel items-center gap-0.5 p-[5px]"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="whitespace-nowrap px-1.5 text-xs font-medium text-muted-foreground select-none">已选 {selectionCount} 项</span>
          {selectedCards.length === selectionCount && (
            <>
              <button onClick={() => createCanvasFrame(selectedCards.map(item => item.id))} className={selectionActionClass} title="成组" aria-label="成组"><Group size={16} /></button>
              <div className="mx-0.5 h-4 w-px bg-border" />
              <button onClick={handleAlignLeft} className={selectionActionClass} title="左对齐" aria-label="左对齐"><AlignStartVertical size={14} /></button>
              <button onClick={handleAlignRight} className={selectionActionClass} title="右对齐" aria-label="右对齐"><AlignEndVertical size={14} /></button>
              <button onClick={handleAlignTop} className={selectionActionClass} title="顶对齐" aria-label="顶对齐"><AlignStartHorizontal size={14} /></button>
              <button onClick={handleAlignBottom} className={selectionActionClass} title="底对齐" aria-label="底对齐"><AlignEndHorizontal size={14} /></button>
              <div className="mx-0.5 h-4 w-px bg-border" />
              <button onClick={handleArrangeHorizontal} className={selectionActionClass} title="横向排列" aria-label="横向排列"><Columns3 size={14} /></button>
              <button onClick={handleArrangeVertical} className={selectionActionClass} title="纵向排列" aria-label="纵向排列"><Rows3 size={14} /></button>
              <button onClick={() => handleArrangeGridSelected('position')} className={selectionActionClass} title="整理为网格（Fences 阵列）" aria-label="整理为网格"><LayoutGrid size={14} /></button>
              <button onClick={() => handleArrangeGridSelected('name')} className={selectionActionClass} title="按名称排序整理" aria-label="按名称排序整理"><ArrowDownAZ size={14} /></button>
            </>
          )}
          {selectedDrawingCount > 0 && (
            <button
              type="button"
              onClick={onToggleBrushSettings}
              aria-pressed={showBrushSettings}
              className={`${selectionActionClass} ${showBrushSettings ? 'is-selected' : ''}`}
              title="笔迹/图形属性"
              aria-label="笔迹属性"
            ><Palette size={14} /></button>
          )}
          <button
            onClick={handleDeleteSelection}
            className={selectionActionClass}
            title="删除选中对象"
            aria-label="删除选中对象"
          ><Trash2 size={14} /></button>
        </div>
    );
}
