import { Check, FolderPlus, Plus, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { snapToGrid } from '../../boardLayout';
import { SecretItem as Card, ProjectGroup } from '../../types';
import { ObjectIcon } from '../ObjectIcon';
import { appendTodo, CARD_STYLES, CardTitle, ChecklistProgress } from './cardShared';

export interface RenderSidebarTodoCardOptions {
    sidebarTasks: ProjectGroup[];
    item: Card;
    isCanvasView: boolean;
    cssGapVar: string;
    cssInsetVar: string;
    onOpenLinkedGroup: (groupId: string) => void;
    onUpdateSidebarTask: (id: string, props: Partial<ProjectGroup>) => void;
}

export function renderSidebarTodoCard({
  sidebarTasks, item, isCanvasView, cssGapVar, cssInsetVar, onOpenLinkedGroup, onUpdateSidebarTask,
}: RenderSidebarTodoCardOptions) {
    const tasks = sidebarTasks ?? [];
    const height = item.height ?? Math.min(384, 49 + tasks.length * 35);
    return (
        <section
            aria-label="待办事项"
            className="canvas-card-surface flex flex-col overflow-hidden rounded-lg bg-card"
            style={isCanvasView ? {
                width: `calc(${item.width ?? 320}px - ${cssGapVar})`,
                height: `calc(${height}px - ${cssGapVar})`,
                margin: cssInsetVar,
            } : { maxHeight: 384 }}
        >
            <CardTitle
                kind="todo"
                className="px-[15px] pt-[11px]"
                aside={<ChecklistProgress done={tasks.filter(task => task.groupType !== 'project' && task.checked).length} total={tasks.filter(task => task.groupType !== 'project').length} />}
            >
                <span data-card-title>待办事项</span>
            </CardTitle>
            <ul className="min-h-0 flex-1 overflow-auto overscroll-contain p-1.5 custom-scrollbar-mac">
                {tasks.map(task => {
                    const isFolder = task.groupType === 'project';
                    return (
                        <li
                            key={task.id}
                            data-board-drop-target={task.id}
                            data-board-drop-name={task.name}
                            className="group/task flex min-h-[35px] items-center gap-1 rounded-md px-1.5 text-sm hover:bg-accent"
                        >
                            {isFolder && (
                                <button
                                    type="button"
                                    title={`打开 ${task.name}`}
                                    onClick={() => onOpenLinkedGroup?.(task.id)}
                                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-primary hover:bg-accent"
                                >
                                    <ObjectIcon kind="folder" />
                                </button>
                            )}
                            <input
                                type="checkbox"
                                checked={!!task.checked}
                                aria-label={task.name}
                                onChange={e => onUpdateSidebarTask?.(task.id, { checked: e.target.checked })}
                                className="ms-1 size-4 shrink-0 cursor-pointer accent-primary"
                            />
                            {isFolder ? (
                                <button type="button" onClick={() => onOpenLinkedGroup?.(task.id)} title={task.name} className={`min-w-0 truncate px-1.5 text-left hover:text-primary ${task.checked ? 'line-through opacity-60' : ''}`}>
                                    {task.name}
                                </button>
                            ) : (
                                <>
                                    <span title={task.name} className={`min-w-0 flex-1 truncate px-1.5 ${task.checked ? 'line-through opacity-60' : ''}`}>{task.name}</span>
                                    <button
                                        type="button"
                                        title="转换为文件夹"
                                        onClick={() => onUpdateSidebarTask?.(task.id, { groupType: 'project' })}
                                        className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent hover:text-primary focus-visible:opacity-100 group-hover/task:opacity-100"
                                    >
                                        <FolderPlus size={16} />
                                    </button>
                                </>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

export interface RenderTodoCardOptions {
    inlineValue: string;
    newTodoText: string;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    onUpdate: (updates: Partial<Card>) => void;
    item: Card;
    isCanvasView: boolean;
    isGridView: boolean;
    surfaceBorderColor: string;
    cssGapVar: string;
    cssInsetVar: string;
    isEditingLabel: boolean;
    inlineLabel: string;
    setInlineLabel: React.Dispatch<React.SetStateAction<string>>;
    handleLabelSave: () => void;
    handleLabelKeyDown: (e: React.KeyboardEvent) => void;
    gridDeleteButton: JSX.Element;
    editingTodoIdx: number;
    editingTodoText: string;
    setEditingTodoText: React.Dispatch<React.SetStateAction<string>>;
    setEditingTodoIdx: React.Dispatch<React.SetStateAction<number>>;
    setNewTodoText: React.Dispatch<React.SetStateAction<string>>;
}

export function renderTodoCard({
  inlineValue, newTodoText, setInlineValue, onUpdate, item, isCanvasView, isGridView, surfaceBorderColor,
  cssGapVar, cssInsetVar, isEditingLabel, inlineLabel, setInlineLabel, handleLabelSave,
  handleLabelKeyDown, gridDeleteButton, editingTodoIdx, editingTodoText, setEditingTodoText,
  setEditingTodoIdx, setNewTodoText,
}: RenderTodoCardOptions) {
    const lines = inlineValue ? inlineValue.split('\n') : [];
    const done = lines.filter(line => line.startsWith('- [x] ') || line.startsWith('[x] ')).length;
    const commitNewTodo = () => {
        if (!newTodoText?.trim()) return false;
        const value = appendTodo(inlineValue, newTodoText);
        setInlineValue(value);
        onUpdate({ value, ...(item.height ? { height: snapToGrid(item.height) + 40 } : {}) });
        return true;
    };

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} overflow-hidden flex flex-col`}
            style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: surfaceBorderColor, ...(isCanvasView ? { width: `calc(${item.width || 320}px - ${cssGapVar})`, height: item.height ? `calc(${item.height}px - ${cssGapVar})` : undefined, margin: cssInsetVar } : {}) }}
        >
            <CardTitle
                kind="todo"
                className="px-[15px] pt-[11px]"
                onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}
                aside={<>{gridDeleteButton}<ChecklistProgress done={done} total={lines.length} /></>}
            >
                {isEditingLabel ? (
                    <input
                        autoFocus
                        aria-label="清单名称"
                        value={inlineLabel}
                        onChange={e => setInlineLabel(e.target.value)}
                        onBlur={handleLabelSave}
                        onKeyDown={handleLabelKeyDown}
                        placeholder="清单名称"
                    />
                ) : (
                    <div data-card-title className="truncate" title={item.label}>{item.label || '清单'}</div>
                )}
            </CardTitle>

            {/* 清单列表区 */}
            <div
                className="flex min-h-0 flex-1 flex-col bg-transparent px-[7px] pb-1.5 pt-1"
            >
                <div className={`flex flex-col ${isCanvasView ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar-mac' : 'max-h-64 overflow-y-auto'}`}>
                    {lines.map((line, idx) => {
                        const isChecked = line.startsWith('- [x] ') || line.startsWith('[x] ');
                        const isTodo = line.startsWith('- [ ] ') || line.startsWith('[ ] ') || isChecked;
                        const rawText = isTodo ? line.replace(/^[-]?[ ]?\[[ x]\] /, '') : line;

                        return (
                            <div key={idx} className="group/item relative flex min-h-9 shrink-0 items-center justify-between py-1.5 px-2 rounded-md hover:bg-accent text-card-foreground">
                                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                                    <button type="button" role="checkbox" aria-checked={isChecked}
                                        aria-label={rawText || '未命名'}
                                        className="todo-check"
                                        onClick={() => {
                                            const newLines = [...lines];
                                            newLines[idx] = (isChecked ? '- [ ] ' : '- [x] ') + rawText;
                                            const newVal = newLines.join('\n');
                                            setInlineValue(newVal);
                                            onUpdate({ value: newVal });
                                        }}
                                    >
                                        {isChecked && <Check size={14} />}
                                    </button>

                                    {editingTodoIdx === idx ? (
                                        <input
                                            autoFocus
                                            value={editingTodoText}
                                            onChange={e => setEditingTodoText(e.target.value)}
                                            onBlur={() => {
                                                const newVal = lines.map((entry, i) => i === idx ? (isChecked ? '- [x] ' : '- [ ] ') + editingTodoText : entry).join('\n');
                                                if (newVal !== item.value) {
                                                    setInlineValue(newVal);
                                                    onUpdate({ value: newVal });
                                                }
                                                setEditingTodoIdx(null);
                                            }}
                                            onKeyDown={e => {
                                                // 输入法选词时的回车不算提交
                                                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                                                e.preventDefault();
                                                e.currentTarget.blur();
                                                if (idx === lines.length - 1 && editingTodoText.trim()) setNewTodoText('');
                                            }}
                                            className="min-w-0 flex-1 border-none bg-transparent text-sm outline-none"
                                        />
                                    ) : (
                                        <span
                                            title={rawText}
                                            className={`flex-1 cursor-text truncate text-sm ${isChecked ? 'text-muted-foreground line-through' : ''}`}
                                            onClick={() => {
                                                setEditingTodoIdx(idx);
                                                setEditingTodoText(rawText);
                                            }}
                                        >
                                            {rawText || '未命名'}
                                        </span>
                                    )}
                                </div>
                                <div className="absolute right-1 flex items-center rounded-md bg-[var(--card-raised)] opacity-0 group-hover/item:opacity-100 focus-within:opacity-100 transition-opacity">
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            const newLines = [...lines];
                                            newLines.splice(idx, 1);
                                            const newVal = newLines.join('\n');
                                            setInlineValue(newVal);
                                            onUpdate({
                                                value: newVal,
                                                height: Math.max(160, snapToGrid(item.height || 160) - 40)
                                            });
                                        }}
                                        className="flex flex-shrink-0 items-center justify-center rounded-md p-1 px-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                        title="删除该项"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                    {newTodoText !== null && (
                        <div className="flex min-h-9 shrink-0 items-center gap-2.5 rounded-md bg-muted/50 px-2 py-1.5">
                            <span className="todo-check" aria-hidden="true" />
                            <input
                                autoFocus
                                aria-label="新待办"
                                placeholder="输入待办，回车继续"
                                value={newTodoText}
                                onChange={e => setNewTodoText(e.target.value)}
                                onBlur={() => {
                                    commitNewTodo();
                                    setNewTodoText(null);
                                }}
                                onKeyDown={e => {
                                    if (e.nativeEvent.isComposing) return;
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (commitNewTodo()) setNewTodoText('');
                                        else setNewTodoText(null);
                                    } else if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setNewTodoText(null);
                                    }
                                }}
                                onPointerDown={e => e.stopPropagation()}
                                className="min-w-0 flex-1 border-none bg-transparent text-sm outline-none"
                            />
                        </div>
                    )}
                </div>

                <button
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setNewTodoText('')}
                    className="flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-list text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                    <Plus size={16} /> 添加待办
                </button>
            </div>
        </motion.div>
    );
}
