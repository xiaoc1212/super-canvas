
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SecretItem as Card, ItemType } from '../types';
import { Copy, Eye, EyeOff, Plus, Trash2, Check, Key, Type, Save, LayoutGrid, List, Sparkles, X, ArrowRight, Image as ImageIcon, StickyNote, MousePointer2, Network, GripVertical, Link2, ExternalLink, Palette, Globe, GripHorizontal, CheckSquare, Square, Calendar, Circle, CheckCircle2, Edit2, Bold, Italic, Strikethrough, Heading1, Heading2, Heading3, TextQuote, Code, SquareTerminal, ListOrdered } from 'lucide-react';

import { motion, useMotionValue } from 'motion/react';

import { Highlight, themes } from 'prism-react-renderer';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { Markdown } from 'tiptap-markdown';
import { playThock } from '../utils/audio';
import {
    CARD_COLLISION_GAP,
    CARD_FRAME_MARGIN,
    CARD_FRAME_MARGIN_TOTAL,
    GRID_STEP,
    getCanvasCardShellSize,
    getDefaultCardSize,
    getMindmapNodeSize,
    getRectsBounds,
    rectsOverlapWithGap,
    resolveCardMovement,
    snapToGrid,
    type Rect,
    type SnapGuide,
} from '../boardLayout';

const CANVAS_SIZE = 6400;
const CANVAS_EDGE_PADDING = 200;

// ===== 共享卡片样式常量 =====
// 所有卡片类型（包括思维导图节点）统一引用这些值，
// 修改一处即可全局生效，避免重复维护。
const CARD_STYLES = {
    borderRadius: '7px',      // 卡片圆角
    borderWidth: '2px',       // 边框宽度
    bg: 'var(--color-card-bg)',
    border: 'var(--color-card-border)',
    text: 'var(--color-card-text)',
    textSecondary: 'var(--color-card-text-secondary)',
} as const;

// Language mapping for prism-react-renderer
const LANG_MAP: Record<string, string> = {
    js: 'javascript', ts: 'typescript', py: 'python', rb: 'ruby',
    json: 'json', css: 'css', html: 'markup', xml: 'markup',
    jsx: 'jsx', tsx: 'tsx', sql: 'sql', sh: 'bash', bash: 'bash',
    java: 'java', cpp: 'cpp', c: 'c', go: 'go', rust: 'rust',
    yaml: 'yaml', yml: 'yaml', md: 'markdown', markdown: 'markdown',
};

// 创建 lowlight 实例（用于代码块语法高亮）
const lowlight = createLowlight(common);

// Note color presets
const NOTE_COLORS = [
    { name: '默认', bg: 'bg-surface', border: 'border-border', text: 'text-gray-300' },
    { name: '黄色', bg: 'bg-yellow-900/40', border: 'border-yellow-700/50', text: 'text-yellow-100' },
    { name: '绿色', bg: 'bg-green-900/40', border: 'border-green-700/50', text: 'text-green-100' },
    { name: '蓝色', bg: 'bg-blue-900/40', border: 'border-blue-700/50', text: 'text-blue-100' },
    { name: '紫色', bg: 'bg-purple-900/40', border: 'border-purple-700/50', text: 'text-purple-100' },
    { name: '粉色', bg: 'bg-pink-900/40', border: 'border-pink-700/50', text: 'text-pink-100' },
    { name: '橙色', bg: 'bg-orange-900/40', border: 'border-orange-700/50', text: 'text-orange-100' },
];

const NOTE_COLOR_DOTS = [
    '#475569', '#ca8a04', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#ea580c'
];

// Type-specific left accent colors
const TYPE_ACCENT: Record<string, string> = {
    text: '#3b82f6',
    password: '#ef4444',
    image: '#a855f7',
    todo: '#eab308',
    mindmap: '#14b8a6',
};


interface ItemCardProps {
    item: Card;
    onCopy: (val: string) => void;
    onDelete: () => void;
    onUpdate: (updates: Partial<Card>) => void;
    isGridView: boolean;
    isCanvasView?: boolean;
    onAddChild?: () => void;
    onAddSibling?: () => void;
    allItems?: Card[];
    isSelected?: boolean;
    editRequestToken?: number;
}

const MarkdownBtn = ({ icon: Icon, onClick, title, active }: any) => (
    <button
        type="button"
        onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
        }}
        onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClick();
        }}
        className={`p-1 rounded transition-colors flex items-center justify-center shrink-0 ${active ? 'bg-blue-500/20 text-blue-400' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`}
        title={title}
    >
        <Icon size={14} />
    </button>
);

const TiptapTextEditor = ({ value, onChange, onBlur, isCanvasView, isGridView, itemHeight, isSelected, isEditing, setIsEditing }: any) => {
    const editorContainerRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const scrollPosRef = useRef<number>(0);
    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                codeBlock: false, // 禁用默认代码块，使用 CodeBlockLowlight 替代
                link: false, // tiptap-markdown 已提供 link 标记，避免重复注册
            }),
            CodeBlockLowlight.configure({
                lowlight,
                defaultLanguage: 'plaintext',
            }),
            TaskList,
            TaskItem.configure({ nested: true }),
            Placeholder.configure({ placeholder: '点击输入内容...' }),
            Markdown,
        ],
        content: value,
        editable: isEditing,
        onUpdate: ({ editor }) => {
            onChange((editor.storage as any).markdown.getMarkdown());
        },
        onBlur: () => {
            onBlur();
        }
    });

    useEffect(() => {
        if (editor) {
            if (isEditing) {
                // 进入编辑前记录当前滚动位置
                if (scrollContainerRef.current) {
                    scrollPosRef.current = scrollContainerRef.current.scrollTop;
                }
                editor.setEditable(true);
                // 防止进入编辑模式时滚动条位置跳动
                editor.commands.focus(null, { scrollIntoView: false });
                // 恢复滚动位置
                setTimeout(() => {
                    if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTop = scrollPosRef.current;
                    }
                }, 0);
            } else {
                // 退出编辑前也记录一下
                if (scrollContainerRef.current) {
                    scrollPosRef.current = scrollContainerRef.current.scrollTop;
                }
                editor.setEditable(false);
                // 恢复滚动位置
                setTimeout(() => {
                    if (scrollContainerRef.current) {
                        scrollContainerRef.current.scrollTop = scrollPosRef.current;
                    }
                }, 0);
            }
        }
    }, [isEditing, editor]);

    useEffect(() => {
        if (editor && value !== (editor.storage as any).markdown.getMarkdown()) {
            editor.commands.setContent(value);
        }
    }, [value, editor]);

    // ── 为每个代码块注入复制按钮 ──
    useEffect(() => {
        const container = editorContainerRef.current;
        if (!container) return;

        const injectCopyButtons = () => {
            container.querySelectorAll('pre').forEach(pre => {
                if (pre.querySelector('.code-copy-btn')) return; // 已有
                const btn = document.createElement('button');
                btn.className = 'code-copy-btn';
                btn.textContent = '复制';
                btn.title = '复制代码';
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const code = pre.querySelector('code');
                    const text = code ? code.textContent || '' : pre.textContent || '';
                    navigator.clipboard.writeText(text).then(() => {
                        btn.textContent = '已复制!';
                        btn.classList.add('copied');
                        setTimeout(() => {
                            btn.textContent = '复制';
                            btn.classList.remove('copied');
                        }, 2000);
                    });
                });
                // 确保 pre 是 relative 定位
                pre.style.position = 'relative';
                pre.appendChild(btn);
            });
        };

        // 初始注入 + 监听 DOM 变化（编辑时可能新增代码块）
        injectCopyButtons();
        const observer = new MutationObserver(injectCopyButtons);
        observer.observe(container, { childList: true, subtree: true });
        return () => observer.disconnect();
    }, [editor]);

    if (!editor) return null;

    return (
        <div 
            ref={editorContainerRef}
            data-editing-card={isEditing ? 'true' : undefined}
            className={`w-full flex-1 flex flex-col ${isCanvasView ? 'min-h-0' : 'min-h-[60px]'} ${!isCanvasView && isGridView ? 'max-h-48' : ''}`}
            onClick={(e) => {
                if (isSelected && !isEditing) {
                    e.stopPropagation();
                    setIsEditing(true);
                }
            }}
            onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    onBlur();
                    editor.commands.blur();
                }
            }}
        >
            <div className={`flex flex-wrap items-center gap-0.5 pb-2 mb-2 border-b select-none z-10 transition-opacity duration-200 ${isEditing ? 'opacity-100' : 'opacity-60 hover:opacity-100'}`} style={{ borderColor: 'var(--color-card-border)' }}>
                <MarkdownBtn icon={Bold} onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="加粗" />
                <MarkdownBtn icon={Italic} onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="斜体" />
                <MarkdownBtn icon={Strikethrough} onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="删除线" />
                <div className="w-[1px] h-3 bg-gray-400/30 mx-1"></div>
                <MarkdownBtn icon={Heading1} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title="一级标题" />
                <MarkdownBtn icon={Heading2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="二级标题" />
                <MarkdownBtn icon={Heading3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="三级标题" />
                <div className="w-[1px] h-3 bg-gray-400/30 mx-1"></div>
                <MarkdownBtn icon={List} onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="无序列表" />
                <MarkdownBtn icon={ListOrdered} onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="有序列表" />
                <MarkdownBtn icon={CheckSquare} onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive('taskList')} title="任务列表" />
                <div className="w-[1px] h-3 bg-gray-400/30 mx-1"></div>
                <MarkdownBtn icon={TextQuote} onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="引用" />
                <MarkdownBtn icon={Code} onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="行内代码" />
                <MarkdownBtn icon={SquareTerminal} onClick={() => editor.chain().focus().toggleCodeBlock().run()} active={editor.isActive('codeBlock')} title="代码块" />
            </div>
            <div 
                ref={scrollContainerRef}
                className={`flex-1 markdown-prose w-full ${isEditing ? 'cursor-text' : 'cursor-default'} ${isCanvasView ? 'overflow-y-auto custom-scrollbar-mac' : ''}`} 
                style={{ overscrollBehavior: isCanvasView && itemHeight ? 'contain' : undefined }}
                onPointerDownCapture={e => {
                    if (isEditing) {
                        e.stopPropagation();
                    }
                }}
            >
                <EditorContent editor={editor} className="outline-none focus:outline-none min-h-full [&_.ProseMirror]:outline-none [&_.ProseMirror]:focus:outline-none [&_.ProseMirror]:border-none" />
            </div>
        </div>
    );
};

const ItemCardInner: React.FC<ItemCardProps> = ({ item, onCopy, onDelete, onUpdate, isGridView, isCanvasView, onAddChild, onAddSibling, allItems, isSelected, editRequestToken }) => {
    const [revealed, setRevealed] = useState(false);
    const [copied, setCopied] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [isEditingContent, setIsEditingContent] = useState(() => !!item.isNew);
    const [inlineValue, setInlineValue] = useState(item.value);
    const [isEditingLabel, setIsEditingLabel] = useState(false);
    const [inlineLabel, setInlineLabel] = useState(item.label || '');
    const [isEditingDescription, setIsEditingDescription] = useState(false);
    const [inlineDescription, setInlineDescription] = useState(item.description || '');
    const [editingTodoIdx, setEditingTodoIdx] = useState<number | null>(null);
    const [editingTodoText, setEditingTodoText] = useState('');

    useEffect(() => {
        setInlineValue(item.value);
    }, [item.value]);

    useEffect(() => {
        setInlineDescription(item.description || '');
    }, [item.description]);

    useEffect(() => {
        setInlineLabel(item.label || '');
    }, [item.label]);

    useEffect(() => {
        if (item.isNew) {
            // 清除 isNew 标识，因为已经在初始 state 中应用了编辑状态，无需再次更新触发闪烁
            onUpdate({ isNew: false });
        }
    }, [item.isNew, onUpdate]);

    const openTextContentEditor = useCallback(() => {
        setInlineValue(item.value);
        setIsEditingContent(true);
    }, [item.value]);

    const openTextLabelEditor = useCallback(() => {
        setInlineLabel(item.label || '');
        setIsEditingLabel(true);
    }, [item.label]);

    useEffect(() => {
        if (!editRequestToken || item.type !== 'text' || !isCanvasView || !isSelected) return;
        openTextContentEditor();
    }, [editRequestToken, item.type, isCanvasView, isSelected, openTextContentEditor]);

    // 失焦时自动保存并退出编辑态
    const handleInlineSave = () => {
        if (inlineValue !== item.value) {
            onUpdate({ value: inlineValue });
        }
        setIsEditingContent(false);
    };

    // 保留旧的给思维导图节点用（Enter 保存退出）
    const handleInlineKeyDown = (e: React.KeyboardEvent) => {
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

    const handleCopy = () => {
        onCopy(item.value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const TypeIcon = item.type === 'password' ? Key : item.type === 'image' ? ImageIcon : item.type === 'text' ? StickyNote : item.type === 'link' ? Link2 : Type;

    const [noteColorIdx, setNoteColorIdx] = useState(item.noteColor || 0);
    const [showColorPicker, setShowColorPicker] = useState(false);

    const noteColor = NOTE_COLORS[noteColorIdx] || NOTE_COLORS[0];
    const accentColor = TYPE_ACCENT[item.type] || TYPE_ACCENT.text;

    // ========== MINDMAP NODE ==========
    if (item.type === 'mindmap' && isCanvasView) {
        const nodeSize = getMindmapNodeSize(item);
        const shellSize = getCanvasCardShellSize(nodeSize);
        return (
            <motion.div
                initial={{ opacity: 0, scale: item.isNew ? 1 : 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                className="relative group/mm"
                style={{ width: `${shellSize.w}px`, height: `${shellSize.h}px`, margin: `${CARD_FRAME_MARGIN}px` }}
            >
                <div
                    data-mindmap-surface="true"
                    className="transition-colors w-full h-full overflow-hidden flex flex-col"
                    style={{ backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, color: CARD_STYLES.text, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', borderRadius: CARD_STYLES.borderRadius }}
                >
                    {/* 薄彩色抬头条 */}
                    <div className="w-full shrink-0" style={{ height: '6px', backgroundColor: accentColor, borderRadius: `calc(${CARD_STYLES.borderRadius} - ${CARD_STYLES.borderWidth}) calc(${CARD_STYLES.borderRadius} - ${CARD_STYLES.borderWidth}) 0 0` }} />
                    <div className="px-3 py-2 text-[14px] w-full flex-1 min-h-0 flex items-center justify-center text-center">
                        {isEditingContent ? (
                            <textarea
                                autoFocus
                                value={inlineValue}
                                onChange={e => { setInlineValue(e.target.value); e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }}
                                onBlur={handleInlineSave}
                                onKeyDown={handleInlineKeyDown}
                                className="w-full bg-transparent border-none text-center focus:outline-none resize-none font-medium"
                                style={{ color: 'var(--color-card-text)', overflow: 'hidden' }}
                                rows={1}
                                onPointerDownCapture={e => e.stopPropagation()}
                            />
                        ) : (
                            <div onClick={(e) => { if (isSelected) setIsEditingContent(true); }} className="max-w-full break-words font-medium cursor-default" style={{ color: 'var(--color-card-text)' }}>
                                {item.value || <span onClick={(e) => { if (isSelected) setIsEditingContent(true); }} className="text-blue-400/50 italic font-normal">中心主题</span>}
                            </div>
                        )}
                    </div>
                </div>

                {onAddChild && !isEditingContent && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onAddChild(); }}
                        className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 bg-teal-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover/mm:opacity-100 hover:scale-110 hover:bg-teal-400 shadow-lg transition-all z-50 ring-2 cursor-pointer"
                        style={{ '--tw-ring-color': 'var(--color-card-bg)' } as any}
                        title="添加子节点"
                    ><Plus size={12} /></button>
                )}
                {onAddSibling && !isEditingContent && (
                    <button
                        onClick={(e) => { e.stopPropagation(); onAddSibling(); }}
                        className="absolute left-1/2 -bottom-2.5 -translate-x-1/2 w-5 h-5 bg-blue-500 hover:bg-blue-400 text-white rounded-full flex items-center justify-center opacity-0 group-hover/mm:opacity-100 hover:scale-110 shadow-lg transition-all z-50 ring-2 cursor-pointer"
                        style={{ '--tw-ring-color': 'var(--color-card-bg)' } as any}
                        title="添加同级节点"
                    ><Plus size={12} /></button>
                )}

            </motion.div>
        );
    }



    // ========== IMAGE CARD ==========
    if (item.type === 'image') {
        const hasImage = !!item.value;
        return (
            <motion.div
                initial={{ opacity: 0, scale: item.isNew ? 1 : 0.95, y: item.isNew ? 0 : 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                className={`group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} overflow-hidden transition hover:-translate-y-1 relative ${!hasImage ? '' : 'bg-transparent'}`}
                style={{ borderRadius: CARD_STYLES.borderRadius, ...(!hasImage ? { backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid' } : {}), ...(isCanvasView ? { width: `calc(${item.width || 280}px - 6px)`, height: item.height ? `calc(${item.height}px - 6px)` : undefined, margin: '3px' } : {}) }}
            >
                <div className={`relative flex items-center justify-center bg-transparent ${isEditingContent ? 'min-h-[240px]' : 'min-h-[120px]'}`} onPointerDownCapture={e => { if (isEditingContent) e.stopPropagation(); }}>
                    {isEditingContent ? (
                        <div className="flex flex-col gap-3 z-20 absolute inset-0 p-4 h-full justify-center rounded-md" style={{ backgroundColor: 'var(--color-surface)' }} onPointerDownCapture={e => e.stopPropagation()}>
                            {!item.value && (
                                <div className="flex flex-col gap-2 relative w-full flex-1 justify-center items-center rounded-[7px] border-2 border-dashed transition-colors hover:border-blue-500/50 group/upload" style={{ borderColor: 'var(--color-card-border)', backgroundColor: 'var(--color-input-bg)' }}>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0];
                                            if (file) {
                                                const reader = new FileReader();
                                                reader.onloadend = () => {
                                                    onUpdate({ value: reader.result as string });
                                                    setIsEditingContent(false);
                                                };
                                                reader.readAsDataURL(file);
                                            }
                                        }}
                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                        title="点击上传本地图片"
                                    />
                                    <div className="w-10 h-10 rounded-full bg-blue-500/10 text-blue-500 flex items-center justify-center mb-1 group-hover/upload:scale-110 transition-transform">
                                        <ImageIcon size={20} />
                                    </div>
                                    <span className="text-[13px] font-medium" style={{ color: 'var(--color-text)' }}>点击上传本地图片</span>
                                </div>
                            )}

                            {!item.value && <div className="text-[11px] font-bold text-center text-th-muted uppercase tracking-widest my-1 select-none">或使用网络链接</div>}

                            {item.value && (
                                <input
                                    autoFocus
                                    value={inlineLabel}
                                    onChange={e => setInlineLabel(e.target.value)}
                                    className="w-full text-[12px] font-semibold focus:outline-none px-3 py-2 border rounded-md"
                                    style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text)' }}
                                    placeholder="输入图片标题 (可选)"
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            onUpdate({ label: inlineLabel, value: inlineValue });
                                            setIsEditingContent(false);
                                        }
                                    }}
                                />
                            )}
                            <textarea
                                value={inlineValue}
                                onChange={e => setInlineValue(e.target.value)}
                                placeholder="输入/粘贴图片 URL 后确定"
                                className={`w-full text-[12px] font-mono focus:outline-none resize-none px-3 py-2 border rounded-md ${!item.value ? 'flex-shrink-0' : ''}`}
                                style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-card-text-secondary)' }}
                                rows={item.value ? 2 : 1}
                            />
                            <button onClick={() => {
                                onUpdate({ label: inlineLabel, value: inlineValue });
                                setIsEditingContent(false);
                            }} className="w-full bg-blue-600 hover:bg-blue-500 text-white text-[13px] py-2 rounded-md mt-1 font-medium transition-colors">确定</button>
                        </div>
                    ) : null}

                    {item.value ? (
                        <div className="relative w-full h-auto flex" onClick={(e) => { if (isSelected) { setInlineLabel(item.label || ''); setInlineValue(item.value); setIsEditingContent(true); } }}>
                            <img draggable={false} src={item.value} alt={item.label} className={`w-full h-auto object-cover block select-none pointer-events-none rounded-[7px] border-2 transition-colors ${isSelected ? '' : 'border-transparent group-hover:border-blue-500/50'}`} style={isSelected ? { borderColor: 'var(--color-card-highlight)' } : {}} referrerPolicy="no-referrer" />
                            {item.label && <div data-image-caption="true" className="absolute bottom-0 left-0 right-1 mb-1 mx-1 p-2 bg-black/60 backdrop-blur-md text-[12px] text-gray-200 whitespace-pre-wrap leading-relaxed rounded-b-xl border-t border-white/10 z-0">{item.label}</div>}
                        </div>
                    ) : (
                        !isEditingContent && (
                            <div onClick={(e) => { if (isSelected) setIsEditingContent(true); }} className="py-12 flex flex-col w-full cursor-default hover:text-gray-300 items-center gap-3 text-gray-500 transition-colors">
                                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center">
                                    <ImageIcon size={24} className="opacity-60 text-blue-400" />
                                </div>
                                <span className="text-[13px] font-medium select-none">点击选中, 再次点击添加图片地址</span>
                            </div>
                        )
                    )}
                </div>
            </motion.div>
        );
    }
    // ========== TODO CARD ==========
    if (item.type === 'todo') {
        const lines = inlineValue ? inlineValue.split('\n') : [];

        return (
            <motion.div
                initial={{ opacity: 0, scale: item.isNew ? 1 : 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15 }}
                className={`group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} overflow-hidden transition-shadow flex flex-col`}
                style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, ...(isCanvasView ? { width: `calc(${item.width || 320}px - 6px)`, height: item.height ? `calc(${item.height}px - 6px)` : undefined, margin: '3px' } : {}) }}
            >
                {/* 标题控制区 */}
                <div className="flex items-center justify-between px-3 py-2 border-b select-none" style={{ backgroundColor: accentColor, borderColor: 'transparent' }} onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                    <div className="flex items-center gap-2 overflow-hidden w-full">
                        <List size={13} className="flex-shrink-0 text-white/80" />
                        {isEditingLabel ? (
                            <input
                                autoFocus
                                value={inlineLabel}
                                onChange={e => setInlineLabel(e.target.value)}
                                onBlur={handleLabelSave}
                                onKeyDown={handleLabelKeyDown}
                                className="text-[12px] font-semibold truncate focus:outline-none flex-1 min-w-0 border-b bg-transparent"
                                style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff' }}
                                placeholder="输入清单名称..."
                            />
                        ) : (
                            <div onClick={(e) => { if (isSelected) setIsEditingLabel(true); }} className={`text-[12px] font-semibold truncate cursor-default transition-colors flex-1 min-w-0 text-white`} title={item.label}>
                                {item.label || <span className="italic text-white/50">待办清单</span>}
                            </div>
                        )}
                    </div>
                </div>

                {/* 清单列表区 */}
                <div
                    className="flex flex-col flex-1 bg-transparent p-1.5"
                >
                    <div className={`flex flex-col ${isCanvasView ? 'flex-1 overflow-y-auto custom-scrollbar-mac' : 'max-h-64 overflow-y-auto'}`}>
                        {lines.map((line, idx) => {
                            const isChecked = line.startsWith('- [x] ') || line.startsWith('[x] ');
                            const isTodo = line.startsWith('- [ ] ') || line.startsWith('[ ] ') || isChecked;
                            const rawText = isTodo ? line.replace(/^[-]?[ ]?\[[ x]\] /, '') : line;

                            return (
                                <div key={idx} className="group/item relative flex items-center justify-between py-2 px-3 rounded hover:bg-black/5 dark:hover:bg-white/5 transition-colors border-b last:border-0" style={{ borderColor: 'var(--color-card-border)', color: 'var(--color-card-text)' }}>
                                    <div className="flex items-center gap-3 flex-1 min-w-0">
                                        <div
                                            className="cursor-pointer transition-colors"
                                            onClick={() => {
                                                const newLines = [...lines];
                                                newLines[idx] = (isChecked ? '- [ ] ' : '- [x] ') + rawText;
                                                const newVal = newLines.join('\n');
                                                setInlineValue(newVal);
                                                onUpdate({ value: newVal });
                                            }}
                                        >
                                            {isChecked ? <CheckSquare size={16} className="text-green-500" /> : <Square size={16} rx={3} />}
                                        </div>

                                        {editingTodoIdx === idx ? (
                                            <input
                                                autoFocus
                                                value={editingTodoText}
                                                onChange={e => setEditingTodoText(e.target.value)}
                                                onBlur={() => {
                                                    const newLines = [...lines];
                                                    // Removed auto-delete on blur so we can keep empty rows
                                                    newLines[idx] = (isChecked ? '- [x] ' : '- [ ] ') + editingTodoText;
                                                    const newVal = newLines.join('\n');
                                                    setInlineValue(newVal);
                                                    onUpdate({ value: newVal });
                                                    setEditingTodoIdx(null);
                                                }}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        e.currentTarget.blur();
                                                    }
                                                }}
                                                className="flex-1 bg-transparent border-none outline-none text-[13.5px] min-w-0"
                                            />
                                        ) : (
                                            <span
                                                className={`text-[13.5px] truncate flex-1 cursor-default ${isChecked ? 'line-through opacity-40' : ''}`}
                                                onClick={() => {
                                                    setEditingTodoIdx(idx);
                                                    setEditingTodoText(rawText);
                                                }}
                                            >
                                                {rawText || '未命名'}
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 opacity-0 group-hover/item:opacity-100 transition-opacity ml-2">
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setEditingTodoIdx(idx);
                                                setEditingTodoText(rawText);
                                            }}
                                            className="w-6 h-6 rounded-full bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.2)] flex items-center justify-center transition-transform hover:scale-110 flex-shrink-0"
                                            title="编辑"
                                        >
                                            <Edit2 size={12} strokeWidth={2.5} />
                                        </button>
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
                                            className="p-1 px-1.5 flex-shrink-0 flex items-center justify-center text-th-secondary hover:text-red-500 rounded-sm transition-colors"
                                            title="删除"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <button
                        onClick={() => {
                            const val = inlineValue ? inlineValue + '\n- [ ] ' : '- [ ] ';
                            setInlineValue(val);
                            onUpdate({
                                value: val,
                                height: snapToGrid(item.height || 160) + 40
                            });
                            const newIdx = inlineValue ? inlineValue.split('\n').length : 0;
                            setEditingTodoIdx(newIdx);
                            setEditingTodoText("");
                        }}
                        className="mt-2 mx-1 flex items-center justify-center py-2.5 bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10 border-none rounded-md transition-colors"
                        style={{ color: 'var(--color-text-muted)' }}
                    >
                        <Plus size={16} />
                    </button>
                </div>
            </motion.div>
        );
    }
    // ========== PASSWORD CARD ==========
    if (item.type === 'password') {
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
                initial={{ opacity: 0, scale: item.isNew ? 1 : 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15 }}
                className={`group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} overflow-hidden transition p-3 flex flex-col relative`}
                style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, ...(isCanvasView ? { width: `calc(${item.width || 300}px - 6px)`, height: item.height ? `calc(${item.height}px - 6px)` : undefined, margin: '3px' } : {}) }}
            >
                {/* Header (Title) */}
                <div className="flex items-center justify-between mb-3 select-none" onPointerDownCapture={e => { if (isEditingDescription) e.stopPropagation(); }}>
                    <div className="flex items-center gap-2 flex-1 min-w-0 mr-2">
                        <Key size={14} style={{ color: 'var(--color-primary)' }} className="flex-shrink-0" />
                        {isEditingDescription ? (
                            <input
                                autoFocus
                                value={inlineDescription}
                                onChange={e => setInlineDescription(e.target.value)}
                                onBlur={handleDescriptionSave}
                                onKeyDown={handleDescriptionKeyDown}
                                className="w-full text-[13px] font-semibold tracking-wide focus:outline-none border-b bg-transparent"
                                style={{ borderColor: 'var(--color-primary)', color: 'var(--color-card-text)' }}
                            />
                        ) : (
                            <div onClick={(e) => { if (isSelected) setIsEditingDescription(true); }} className="text-[13px] font-semibold tracking-wide truncate cursor-default hover:opacity-80 transition-opacity" style={{ color: 'var(--color-card-text)' }}>
                                {item.description || '账号密码'}
                            </div>
                        )}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); copyAll(); }} className={`p-1 px-2 flex-shrink-0 rounded text-[11px] transition-colors ${copiedField === 'all' ? 'text-green-500 bg-green-500/10' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`} title="复制全部">
                        {copiedField === 'all' ? <Check size={13} /> : <span className="flex items-center gap-1"><Copy size={11} />全部</span>}
                    </button>
                </div>

                {/* User Row */}
                <div className="flex items-center gap-2 mb-2" onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                    <div className="text-[10px] font-bold text-th-muted uppercase tracking-wider select-none w-10 text-right">User</div>
                    <div className="flex-1 min-w-0">
                        {isEditingLabel ? (
                            <input
                                autoFocus
                                value={inlineLabel}
                                onChange={e => setInlineLabel(e.target.value)}
                                onBlur={handleLabelSave}
                                onKeyDown={handleLabelKeyDown}
                                className="w-full text-[12px] focus:outline-none px-2 py-1 border rounded"
                                style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' }}
                            />
                        ) : (
                            <div onClick={(e) => { if (isSelected) setIsEditingLabel(true); }} className="text-[12px] font-medium truncate px-2 py-1 rounded border cursor-default transition-colors" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-card-border)', color: 'var(--color-card-text)' }}>{item.label || <span className="opacity-40 italic">空用户名</span>}</div>
                        )}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); copyField('user', item.label || ''); }} className={`p-1 rounded transition-colors flex-shrink-0 ${copiedField === 'user' ? 'text-green-500 bg-green-500/10' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`} title="复制用户名">
                        {copiedField === 'user' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                </div>

                {/* Pass Row */}
                <div className="flex items-center gap-2" onPointerDownCapture={e => { if (isEditingContent) e.stopPropagation(); }}>
                    <div className="text-[10px] font-bold text-th-muted uppercase tracking-wider select-none w-10 text-right">Pass</div>
                    <div className="flex-1 min-w-0 relative">
                        {isEditingContent ? (
                            <textarea
                                autoFocus
                                value={inlineValue}
                                onChange={e => setInlineValue(e.target.value)}
                                onBlur={handleInlineSave}
                                onKeyDown={handleInlineKeyDown}
                                className="w-full text-[12px] font-mono focus:outline-none px-2 py-1 border rounded resize-none"
                                style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' }}
                                rows={1}
                            />
                        ) : (
                            <div onClick={(e) => { if (isSelected) setIsEditingContent(true); }} className="flex items-center justify-between cursor-default border rounded px-2 py-1 transition-colors relative" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-card-border)' }}>
                                <code className="text-[12px] font-mono flex-1 truncate select-none mr-6" style={{ color: 'var(--color-card-text-secondary)' }}>
                                    {revealed ? item.value : '•'.repeat(Math.min(item.value?.length || 0, 8))}
                                </code>
                                <button onClick={(e) => { e.stopPropagation(); setRevealed(!revealed); }} className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-th-secondary hover:text-th hover:bg-th-surface2 rounded" title={revealed ? '隐藏' : '显示'}>
                                    {revealed ? <EyeOff size={11} /> : <Eye size={11} />}
                                </button>
                            </div>
                        )}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); copyField('pwd', item.value); }} className={`p-1 rounded transition-colors flex-shrink-0 ${copiedField === 'pwd' ? 'text-green-500 bg-green-500/10' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`} title="复制密码">
                        {copiedField === 'pwd' ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                </div>
            </motion.div>
        );
    }
    // ========== LINK CARD ==========
    if (item.type === 'link') {
        let urlHost = '未知链接';
        let isYoutube = false;
        let isBilibili = false;
        let isGithub = false;
        let youtubeId = '';
        let bvId = '';
        let extractedThumbnailUrl = item.thumbnailUrl || '';

        try {
            if (item.value && item.value.startsWith('http')) {
                const urlObj = new URL(item.value);
                urlHost = urlObj.hostname;

                if (urlHost.includes('youtube.com') || urlHost.includes('youtu.be')) {
                    isYoutube = true;
                    const match = item.value.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
                    if (match && match[1]) {
                        youtubeId = match[1];
                        if (!extractedThumbnailUrl) {
                            extractedThumbnailUrl = `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
                        }
                    }
                } else if (urlHost.includes('bilibili.com')) {
                    isBilibili = true;
                    const bvMatch = item.value.match(/\/(BV[a-zA-Z0-9]+)/);
                    if (bvMatch) bvId = bvMatch[1];
                } else if (urlHost.includes('github.com')) {
                    isGithub = true;
                }
            }
        } catch (e) {
            urlHost = item.value;
        }

        // Automatic Metadata Fetching Hook
        const hasFetchedMeta = useRef(false);
        useEffect(() => {
            if (!item.value || !item.value.startsWith('http')) return;
            if (item.label && item.thumbnailUrl) return;
            if (hasFetchedMeta.current) return;
            hasFetchedMeta.current = true;

            // Bilibili: 通过 Vite 本地代理获取（解决 CORS）
            try {
                const urlObj = new URL(item.value);
                if (urlObj.hostname.includes('bilibili.com')) {
                    const bvMatch = item.value.match(/(BV[a-zA-Z0-9]+)/);
                    if (bvMatch) {
                        fetch(`/api/bilibili/x/web-interface/view?bvid=${bvMatch[1]}`)
                            .then(r => r.json())
                            .then(d => {
                                if (d.code === 0 && d.data) {
                                    const updates: Partial<Card> = {};
                                    if (d.data.title && !item.label) updates.label = d.data.title;
                                    if (d.data.desc && !item.description) updates.description = d.data.desc;
                                    if (d.data.pic && !item.thumbnailUrl) {
                                        // B站封面图用 https 并通过图片代理避免防盗链
                                        const pic = d.data.pic.replace(/^http:/, 'https:');
                                        updates.thumbnailUrl = pic;
                                    }
                                    if (Object.keys(updates).length > 0) onUpdate(updates);
                                }
                            }).catch(e => console.warn('Bilibili API error:', e));
                        return;
                    }
                }
            } catch (e) { }

            // YouTube: noembed 专用（更稳定）
            try {
                const urlObj = new URL(item.value);
                if (urlObj.hostname.includes('youtube.com') || urlObj.hostname.includes('youtu.be')) {
                    fetch(`https://noembed.com/embed?url=${encodeURIComponent(item.value)}`)
                        .then(r => r.json())
                        .then(d => {
                            const updates: Partial<Card> = {};
                            if (d.title && !item.label) updates.label = d.title;
                            if (d.thumbnail_url && !item.thumbnailUrl) updates.thumbnailUrl = d.thumbnail_url;
                            if (Object.keys(updates).length > 0) onUpdate(updates);
                        }).catch(() => { });
                    return;
                }
            } catch (e) { }

            // 通用 fallback: Microlink API
            fetch(`https://api.microlink.io?url=${encodeURIComponent(item.value)}`)
                .then(res => res.json())
                .then(data => {
                    if (data.status === 'success') {
                        const updates: Partial<Card> = {};
                        if (data.data.title && !item.label) updates.label = data.data.title;
                        if (data.data.description && !item.description) updates.description = data.data.description;
                        if (data.data.image?.url && !item.thumbnailUrl) updates.thumbnailUrl = data.data.image.url;
                        else if (data.data.logo?.url && !item.thumbnailUrl) updates.thumbnailUrl = data.data.logo.url;
                        if (Object.keys(updates).length > 0) onUpdate(updates);
                    }
                }).catch(e => console.warn('Meta fetch error', e));
        }, [item.value, item.label, item.thumbnailUrl, item.description, onUpdate]);

        return (
            <motion.div
                initial={{ opacity: 0, scale: item.isNew ? 1 : 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15 }}
                className={`group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} transition-all flex flex-col relative`}
                style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, ...(isCanvasView ? { width: `calc(${item.width || 280}px - 6px)`, height: item.height ? `calc(${item.height}px - 6px)` : undefined, margin: '3px' } : {}) } as any}
                onClick={(e) => { if (isSelected) setIsEditingContent(true); }}
            >
                {/* 预览大图 - Milanote风格：图片在padding内部，带小圆角 */}
                <div className="px-3 pt-3">
                    {extractedThumbnailUrl ? (
                        <div className="relative w-full aspect-[1.6/1] bg-[#f0f0f0] rounded overflow-hidden">
                            <img src={extractedThumbnailUrl} alt="" className="w-full h-full object-cover pointer-events-none" referrerPolicy="no-referrer" draggable={false} />
                            {isYoutube && (
                                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                    <div className="w-14 h-10 bg-black/70 rounded-[7px] flex items-center justify-center group-hover:bg-[#ff0000] transition-colors duration-300">
                                        <div className="w-0 h-0 border-y-[6px] border-y-transparent border-l-[12px] border-l-white ml-1"></div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="relative w-full aspect-[1.6/1] rounded flex items-center justify-center" style={{ backgroundColor: 'color-mix(in srgb, var(--color-surface) 50%, transparent)' }}>
                            {item.value ? (
                                <Globe size={28} className="text-th-muted opacity-50" />
                            ) : (
                                <div className="flex flex-col items-center gap-1.5 text-th-muted opacity-80">
                                    <Link2 size={22} className="opacity-50" />
                                    <span className="text-[11px]">点击选中, 再次点击添加链接</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* 文字信息区 - Milanote排版: favicon+URL → 橘红标题 → 灰色描述 */}
                <div className="px-3 pb-3 pt-2.5 flex flex-col flex-1" onPointerDownCapture={e => { if (isEditingLabel || isEditingContent) e.stopPropagation(); }}>
                    {(isEditingLabel || isEditingContent) ? (
                        <div className="flex flex-col gap-3 z-20 absolute inset-0 p-4 h-full justify-center rounded-[7px] shadow-2xl" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-card-border)' }}>
                            <div className="text-[11px] font-bold text-th-muted uppercase tracking-widest pl-1">标题</div>
                            <input
                                autoFocus={isEditingLabel}
                                value={inlineLabel}
                                onChange={e => setInlineLabel(e.target.value)}
                                className="text-[13px] font-medium px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text)' }}
                                placeholder="网页标题 (可选)"
                            />
                            <div className="text-[11px] font-bold text-th-muted uppercase tracking-widest pl-1 mt-1">网址</div>
                            <textarea
                                autoFocus={isEditingContent}
                                value={inlineValue}
                                onChange={e => setInlineValue(e.target.value)}
                                className="text-[12px] font-mono leading-relaxed focus:outline-none w-full border rounded focus:ring-2 focus:ring-blue-500/30 px-3 py-2 resize-none h-16"
                                style={{ backgroundColor: 'var(--color-input-bg)', borderColor: 'var(--color-card-border)', color: 'var(--color-text)' }}
                                placeholder="输入/粘贴链接 URL"
                                onKeyDown={e => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        onUpdate({ label: inlineLabel, value: inlineValue });
                                        setIsEditingLabel(false);
                                        setIsEditingContent(false);
                                    }
                                    if (e.key === 'Escape') {
                                        setInlineLabel(item.label || '');
                                        setInlineValue(item.value);
                                        setIsEditingLabel(false);
                                        setIsEditingContent(false);
                                    }
                                }}
                            />
                            <button onClick={() => {
                                onUpdate({ label: inlineLabel, value: inlineValue });
                                setIsEditingLabel(false);
                                setIsEditingContent(false);
                            }} className="w-full bg-blue-600 hover:bg-blue-500 text-white text-[13px] font-medium py-2 rounded mt-1 transition-colors">确定</button>
                        </div>
                    ) : (
                        item.value ? (
                            <div className="flex flex-col">
                                {/* 1. Favicon + URL (灰色小字) */}
                                <div className="flex items-center gap-1.5 mb-1.5">
                                    <img src={`https://www.google.com/s2/favicons?domain=${urlHost}&sz=32`} alt="" className="w-3.5 h-3.5 rounded-sm pointer-events-none flex-shrink-0" onError={(e) => e.currentTarget.style.display = 'none'} />
                                    <span className="text-[11px] text-th-muted truncate font-sans" title={item.value}>
                                        {urlHost}
                                    </span>
                                </div>
                                {/* 2. 橘红色标题(带下划线) - Milanote标志性风格 */}
                                <div className="text-[14px] font-semibold text-[#e05a33] leading-snug line-clamp-2 underline decoration-[#e05a33]/30 underline-offset-[3px] decoration-[1px] hover:decoration-[#e05a33] transition-colors mb-1"
                                    onClick={(e) => { e.stopPropagation(); window.open(item.value, '_blank'); }}>
                                    {item.label || urlHost}
                                </div>
                                {/* 3. 灰色描述 */}
                                {item.description && (
                                    <div className="text-[12px] text-th-secondary line-clamp-3 leading-[1.5]" title={item.description}>
                                        {item.description}
                                    </div>
                                )}
                            </div>
                        ) : null
                    )}
                </div>
            </motion.div>
        );
    }

    const renderMarkdown = (val: string, fallback?: string) => (
        <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
                a({ href, children, ...props }: any) {
                    return (
                        <a
                            {...props}
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {children}
                        </a>
                    );
                },
                code({ node, inline, className, children, ...props }: any) {
                    const match = /language-(\w+)/.exec(className || '')
                    return !inline ? (
                        <div className="my-[1em] overflow-hidden rounded-md border" style={{ borderColor: 'var(--color-card-border)' }}>
                            <Highlight theme={themes.nightOwl} code={String(children).replace(/\n$/, '')} language={(match?.[1] as any) || 'text'}>
                                {({ tokens, getLineProps, getTokenProps }) => (
                                    <pre className="text-[12px] font-mono whitespace-pre overflow-auto p-3 m-0 bg-[#011627]">
                                        {tokens.map((line, i) => (
                                            <div key={i} {...getLineProps({ line })}>
                                                {line.map((token, key) => (
                                                    <span key={key} {...getTokenProps({ token })} />
                                                ))}
                                            </div>
                                        ))}
                                    </pre>
                                )}
                            </Highlight>
                        </div>
                    ) : (
                        <code className={className} {...props}>
                            {children}
                        </code>
                    )
                }
            }}
        >
            {val || fallback || ''}
        </ReactMarkdown>
    );

    // ========== TEXT CARD ==========
    return (
        <motion.div
            initial={{ opacity: 0, scale: item.isNew ? 1 : 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} overflow-hidden transition-shadow flex flex-col`}
            style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: isSelected ? 'var(--color-card-highlight)' : CARD_STYLES.border, ...(isCanvasView ? { width: `calc(${item.width || 280}px - 6px)`, height: item.height ? `calc(${item.height}px - 6px)` : undefined, maxHeight: item.height ? undefined : '400px', margin: '3px' } : {}) }}
        >
            <div className="flex items-center justify-between px-3 py-2 border-b select-none" style={{ backgroundColor: accentColor, borderColor: 'transparent' }} onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                <div className="flex items-center gap-2 overflow-hidden w-full">
                    <StickyNote size={13} className="flex-shrink-0 text-white/80" />
                    {isEditingLabel ? (
                        <input
                            autoFocus
                            value={inlineLabel}
                            onChange={e => setInlineLabel(e.target.value)}
                            onBlur={handleLabelSave}
                            onKeyDown={handleLabelKeyDown}
                            className="text-[12px] font-semibold truncate focus:outline-none flex-1 min-w-0 border-b bg-transparent"
                            style={{ borderColor: 'rgba(255,255,255,0.4)', color: '#fff' }}
                        />
                    ) : (
                        <div onClick={(e) => { if (isSelected) { e.stopPropagation(); openTextLabelEditor(); } }} className="text-[12px] font-semibold truncate cursor-default transition-colors flex-1 min-w-0 text-white" title={item.label}>
                            {item.label || <span className="italic text-white/50">点击设置标题</span>}
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2">
                    <button onPointerDown={(e) => e.stopPropagation()} onClick={handleCopy} className={`p-1 rounded-sm transition-colors ${copied ? 'text-green-500' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`} title="复制">
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                    </button>

                </div>
            </div>
            <div
                className={`relative p-3 bg-transparent flex flex-col ${isCanvasView ? 'flex-1 overflow-hidden min-h-0' : 'flex-1'}`}
            >
                <TiptapTextEditor
                    value={inlineValue}
                    onChange={setInlineValue}
                    onBlur={handleInlineSave}
                    isCanvasView={isCanvasView}
                    isGridView={isGridView}
                    itemHeight={item.height}
                    isSelected={isSelected}
                    isEditing={isEditingContent}
                    setIsEditing={setIsEditingContent}
                />
            </div>
        </motion.div>
    );
};

export const ItemCard = React.memo(ItemCardInner, (prev, next) => {
    // 只比较数据 props，忽略函数 props 的引用变化
    return (
        prev.item === next.item &&
        prev.isGridView === next.isGridView &&
        prev.isCanvasView === next.isCanvasView &&
        prev.isSelected === next.isSelected &&
        prev.editRequestToken === next.editRequestToken &&
        prev.allItems === next.allItems
    );
});

interface DragLayoutContext {
    trackedIds: string[];
    originBounds: Rect;
    otherRects: Rect[];
    minDx: number;
    maxDx: number;
    minDy: number;
    maxDy: number;
    lastBounds: Rect;
}

function clampValue(value: number, min: number, max: number): number {
    if (max < min) return min;
    return Math.max(min, Math.min(max, value));
}

function dispatchSnapGuides(guides: SnapGuide[]) {
    window.dispatchEvent(new CustomEvent('snap-guides', { detail: guides }));
}

const DraggableItemInner = ({ item, isSelected, onSelect, onUpdate, onAddChild, onAddSibling, group, hasMultipleSelection, onUpdateMultiple, handleCopy, onDeleteItem, canvasScale = 1, onDragStart, allItems, selectedIds, snapMode, editRequestToken }: any) => {
    const x = useMotionValue(item.x || 0);
    const y = useMotionValue(item.y || 0);
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ mx: number; my: number; ix: number; iy: number } | null>(null);
    const dragLayoutRef = useRef<DragLayoutContext | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isResizing, setIsResizing] = useState(false);
    const [dropRipples, setDropRipples] = useState<{ id: number }[]>([]);
    const containerRef = useRef<HTMLDivElement>(null);
    const baseXRef = useRef(item.x || 0);
    const baseYRef = useRef(item.y || 0);

    const getMeasuredItemRect = useCallback((card: Card): Rect => {
        const fallbackSize = card.type === 'mindmap' ? getMindmapNodeSize(card) : getDefaultCardSize(card.type);
        let width = card.width || fallbackSize.w;
        let height = card.height || fallbackSize.h;
        const el = document.querySelector(`[data-item-id="${card.id}"]`) as HTMLElement | null;

        if (el) {
            if (!card.width) {
                width = Math.max(fallbackSize.w, Math.ceil(el.offsetWidth + CARD_FRAME_MARGIN_TOTAL));
                if (snapMode) width = snapToGrid(width, GRID_STEP);
            }
            if (!card.height) {
                height = Math.max(fallbackSize.h, Math.ceil(el.offsetHeight + CARD_FRAME_MARGIN_TOTAL));
                if (snapMode) height = snapToGrid(height, GRID_STEP);
            }
        }

        return {
            id: card.id,
            x: card.x || 0,
            y: card.y || 0,
            w: width,
            h: height,
        };
    }, [snapMode]);

    const collectTrackedIds = useCallback(() => {
        const sourceIds = isSelected && selectedIds instanceof Set && selectedIds.size > 1
            ? Array.from(selectedIds) as string[]
            : [item.id];
        const trackedIds = new Set<string>(sourceIds);

        if (allItems) {
            let addedNew = true;
            while (addedNew) {
                addedNew = false;
                allItems.forEach((candidate: Card) => {
                    if (candidate.parentId && trackedIds.has(candidate.parentId) && !trackedIds.has(candidate.id)) {
                        trackedIds.add(candidate.id);
                        addedNew = true;
                    }
                });
            }
        }

        return trackedIds;
    }, [allItems, isSelected, item.id, selectedIds]);

    const buildDragLayout = useCallback((): DragLayoutContext => {
        const items: Card[] = allItems || [item];
        const itemMap = new Map(items.map((candidate: Card) => [candidate.id, candidate]));
        const trackedIdSet = collectTrackedIds();
        const trackedRects = Array.from(trackedIdSet)
            .map(id => itemMap.get(id))
            .filter((candidate): candidate is Card => !!candidate)
            .map(getMeasuredItemRect);

        if (trackedRects.length === 0) {
            trackedRects.push(getMeasuredItemRect(item));
            trackedIdSet.add(item.id);
        }

        const originBounds = getRectsBounds(trackedRects);
        const otherRects = items
            .filter((candidate: Card) => !trackedIdSet.has(candidate.id))
            .map(getMeasuredItemRect);

        return {
            trackedIds: Array.from(trackedIdSet),
            originBounds,
            otherRects,
            minDx: -originBounds.x,
            maxDx: CANVAS_SIZE - CANVAS_EDGE_PADDING - (originBounds.x + originBounds.w),
            minDy: -originBounds.y,
            maxDy: CANVAS_SIZE - CANVAS_EDGE_PADDING - (originBounds.y + originBounds.h),
            lastBounds: { ...originBounds },
        };
    }, [allItems, collectTrackedIds, getMeasuredItemRect, item]);

    useEffect(() => {
        if (!isDraggingRef.current) {
            baseXRef.current = item.x || 0;
            baseYRef.current = item.y || 0;
            x.set(item.x || 0);
            y.set(item.y || 0);
        }
    }, [item.x, item.y, x, y]);

    // 合并 x/y 变化到一个 rAF 批量 dispatch，避免每帧触发两次 node-moved 事件
    useEffect(() => {
        let rafId: number | null = null;
        let dirty = false;
        const scheduleDispatch = () => {
            dirty = true;
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                if (dirty) {
                    dirty = false;
                    window.dispatchEvent(new CustomEvent('node-moved', { detail: { id: item.id, x: x.get(), y: y.get() } }));
                }
            });
        };
        const unsubscribeX = x.on('change', scheduleDispatch);
        const unsubscribeY = y.on('change', scheduleDispatch);
        return () => {
            unsubscribeX();
            unsubscribeY();
            if (rafId !== null) cancelAnimationFrame(rafId);
        };
    }, [item.id, x, y]);

    // Visually drag other selected items or child nodes without triggering React updates per frame
    useEffect(() => {
        const handleGroupDrag = (e: Event) => {
            const customEvent = e as CustomEvent<{ sourceId: string; trackedIds?: string[]; dx: number; dy: number }>;
            if (customEvent.detail.sourceId === item.id) return;

            let shouldMove = isSelected;

            // Use trackedIds if provided by the new event format
            if (!shouldMove && customEvent.detail.trackedIds) {
                if (customEvent.detail.trackedIds.includes(item.id)) {
                    shouldMove = true;
                }
            } else if (!shouldMove && allItems) {
                // Fallback for older events or edge cases
                let current: any = item;
                let depth = 0;
                while (current && current.parentId && depth < 100) {
                    if (current.parentId === customEvent.detail.sourceId) {
                        shouldMove = true;
                        break;
                    }
                    current = allItems.find((i: any) => i.id === current!.parentId);
                    depth++;
                }
            }

            if (!shouldMove) return;

            x.set(baseXRef.current + customEvent.detail.dx);
            y.set(baseYRef.current + customEvent.detail.dy);
        };

        window.addEventListener('cards-drag', handleGroupDrag);
        return () => window.removeEventListener('cards-drag', handleGroupDrag);
    }, [isSelected, item, allItems, x, y]);



    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        // 只允许左键拖拽，屏蔽中键和右键
        if (e.button !== 0) return;
        const target = e.target as HTMLElement;
        const interactiveAncestor = target.closest('input, textarea, button, a, select, label, [contenteditable="true"], [data-interactive="true"]');
        if (interactiveAncestor || target.isContentEditable) return;
        // Don't start drag if resizing
        if (target.closest('[data-resize-handle]')) return;

        if (!isSelected) onSelect(item.id, e.shiftKey);
        e.stopPropagation();
        e.nativeEvent.stopPropagation();

        isDraggingRef.current = false;
        dragLayoutRef.current = null;
        dragStartRef.current = { mx: e.clientX, my: e.clientY, ix: x.get(), iy: y.get() };
        dispatchSnapGuides([]);
        if (onDragStart) onDragStart();
        document.body.style.userSelect = 'none';
        playThock('down');

        const onMove = (ev: PointerEvent) => {
            if (!dragStartRef.current) return;
            const { mx, my, ix, iy } = dragStartRef.current;
            const dx = (ev.clientX - mx) / canvasScale;
            const dy = (ev.clientY - my) / canvasScale;

            if (!isDraggingRef.current) {
                if (Math.abs(ev.clientX - mx) > 3 || Math.abs(ev.clientY - my) > 3) {
                    isDraggingRef.current = true;
                    setIsDragging(true);
                    dragLayoutRef.current = buildDragLayout();
                } else return;
            }

            const layout = dragLayoutRef.current || buildDragLayout();
            dragLayoutRef.current = layout;

            let desiredDx = dx;
            let desiredDy = dy;
            if (snapMode) {
                desiredDx = snapToGrid(ix + desiredDx) - ix;
                desiredDy = snapToGrid(iy + desiredDy) - iy;
            }

            desiredDx = clampValue(desiredDx, layout.minDx, layout.maxDx);
            desiredDy = clampValue(desiredDy, layout.minDy, layout.maxDy);

            const targetBounds: Rect = {
                ...layout.originBounds,
                x: layout.originBounds.x + desiredDx,
                y: layout.originBounds.y + desiredDy,
            };
            const resolved = resolveCardMovement(targetBounds, layout.otherRects, {
                gap: CARD_COLLISION_GAP,
                previous: layout.lastBounds,
            });

            let finalDx = clampValue(resolved.x - layout.originBounds.x, layout.minDx, layout.maxDx);
            let finalDy = clampValue(resolved.y - layout.originBounds.y, layout.minDy, layout.maxDy);
            let finalBounds: Rect = {
                ...layout.originBounds,
                x: layout.originBounds.x + finalDx,
                y: layout.originBounds.y + finalDy,
            };
            let guides = resolved.guides;

            if (layout.otherRects.some(other => rectsOverlapWithGap(finalBounds, other, CARD_COLLISION_GAP))) {
                finalDx = layout.lastBounds.x - layout.originBounds.x;
                finalDy = layout.lastBounds.y - layout.originBounds.y;
                finalBounds = { ...layout.lastBounds };
                guides = [];
            }

            const newX = ix + finalDx;
            const newY = iy + finalDy;

            layout.lastBounds = finalBounds;

            x.set(newX);
            y.set(newY);
            dispatchSnapGuides(guides);

            if (isDraggingRef.current) {
                // Dispatch cards-drag unconditionally so descendants or multi-selected items can follow
                const event = new CustomEvent('cards-drag', {
                    detail: {
                        sourceId: item.id,
                        trackedIds: layout.trackedIds,
                        dx: newX - dragStartRef.current.ix,
                        dy: newY - dragStartRef.current.iy
                    }
                });
                window.dispatchEvent(event);
            }
        };

        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            playThock('up');
            dispatchSnapGuides([]);

            // 触发波纹反馈
            setDropRipples(prev => [...prev, { id: Date.now() }]);

            if (isDraggingRef.current && dragStartRef.current) {
                const finalX = x.get();
                const finalY = y.get();

                if (onUpdateMultiple) {
                    onUpdateMultiple(finalX - dragStartRef.current.ix, finalY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: finalX, y: finalY });
                }

                // Block the upcoming click event since we dragged
                const captureClick = (e: MouseEvent) => {
                    e.stopPropagation();
                    window.removeEventListener('click', captureClick, true);
                };
                window.addEventListener('click', captureClick, true);
                setTimeout(() => window.removeEventListener('click', captureClick, true), 50);
            }

            isDraggingRef.current = false;
            dragStartRef.current = null;
            dragLayoutRef.current = null;
            setIsDragging(false);
            document.body.style.userSelect = '';
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [item, isSelected, onSelect, x, y, canvasScale, hasMultipleSelection, onUpdate, onUpdateMultiple, buildDragLayout, snapMode]);

    type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

    // Resize handle
    const getResizeHandler = useCallback((direction: ResizeDirection) => (e: React.PointerEvent) => {
        e.stopPropagation();
        e.nativeEvent.stopPropagation();
        e.preventDefault();
        setIsResizing(true);
        playThock('down');

        const startMouseX = e.clientX;
        const startMouseY = e.clientY;
        const startW = item.width || (containerRef.current?.offsetWidth || 280);
        const startH = item.height || (containerRef.current?.offsetHeight || 200);
        const startItemX = x.get();
        const startItemY = y.get();

        document.body.style.userSelect = 'none';
        document.body.style.cursor =
            (direction === 'nw' || direction === 'se') ? 'nwse-resize' :
                (direction === 'ne' || direction === 'sw') ? 'nesw-resize' :
                    (direction === 'n' || direction === 's') ? 'ns-resize' : 'ew-resize';

        const onMove = (ev: PointerEvent) => {
            const dx = (ev.clientX - startMouseX) / canvasScale;
            const dy = (ev.clientY - startMouseY) / canvasScale;

            let targetX = startItemX;
            let targetY = startItemY;
            let targetRight = startItemX + startW;
            let targetBottom = startItemY + startH;

            if (direction.includes('e')) targetRight = startItemX + startW + dx;
            if (direction.includes('w')) targetX = startItemX + dx;
            if (direction.includes('s')) targetBottom = startItemY + startH + dy;
            if (direction.includes('n')) targetY = startItemY + dy;

            if (snapMode) {
                if (direction.includes('e')) targetRight = snapToGrid(targetRight);
                if (direction.includes('w')) targetX = snapToGrid(targetX);
                if (direction.includes('s')) targetBottom = snapToGrid(targetBottom);
                if (direction.includes('n')) targetY = snapToGrid(targetY);
            }

            if (targetRight - targetX < 180) {
                if (direction.includes('e')) targetRight = targetX + 180;
                if (direction.includes('w')) targetX = targetRight - 180;
            }
            if (targetBottom - targetY < 100) {
                if (direction.includes('s')) targetBottom = targetY + 100;
                if (direction.includes('n')) targetY = targetBottom - 100;
            }

            let newW = targetRight - targetX;
            let newH = targetBottom - targetY;

            if (containerRef.current) {
                const inner = containerRef.current.firstElementChild as HTMLElement;
                if (inner) {
                    inner.style.width = (newW - 6) + 'px';
                    inner.style.height = (newH - 6) + 'px';
                }
            }
            if (direction.includes('w')) x.set(targetX);
            if (direction.includes('n')) y.set(targetY);
        };

        const onUp = (ev: PointerEvent) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            playThock('up');

            const dx = (ev.clientX - startMouseX) / canvasScale;
            const dy = (ev.clientY - startMouseY) / canvasScale;

            let targetX = startItemX;
            let targetY = startItemY;
            let targetRight = startItemX + startW;
            let targetBottom = startItemY + startH;

            if (direction.includes('e')) targetRight = startItemX + startW + dx;
            if (direction.includes('w')) targetX = startItemX + dx;
            if (direction.includes('s')) targetBottom = startItemY + startH + dy;
            if (direction.includes('n')) targetY = startItemY + dy;

            if (snapMode) {
                if (direction.includes('e')) targetRight = snapToGrid(targetRight);
                if (direction.includes('w')) targetX = snapToGrid(targetX);
                if (direction.includes('s')) targetBottom = snapToGrid(targetBottom);
                if (direction.includes('n')) targetY = snapToGrid(targetY);
            }

            if (targetRight - targetX < 180) {
                if (direction.includes('e')) targetRight = targetX + 180;
                if (direction.includes('w')) targetX = targetRight - 180;
            }
            if (targetBottom - targetY < 100) {
                if (direction.includes('s')) targetBottom = targetY + 100;
                if (direction.includes('n')) targetY = targetBottom - 100;
            }

            const updates: Partial<Card> = {
                width: Math.max(100, targetRight - targetX),
                height: Math.max(40, targetBottom - targetY)
            };

            if (direction.includes('w')) updates.x = targetX;
            if (direction.includes('n')) updates.y = targetY;

            onUpdate(updates);

            setIsResizing(false);
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [item.width, item.height, snapMode, canvasScale, onUpdate, x, y]);

    const showResizeHandle = item.type !== 'mindmap';

    return (
        <motion.div
            ref={containerRef}
            data-item-id={item.id}
            style={{ x, y, position: 'absolute', touchAction: 'none' } as any}

            onPointerDown={handlePointerDown}
            onMouseDown={(e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    return;
                }
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
            }}
            onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (item.quadrant !== undefined) {
                    onUpdate({ quadrant: undefined, todoStatus: undefined });
                } else {
                    onUpdate({ quadrant: 1, todoStatus: 'todo' });
                }
            }}
            onTouchStart={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
            className={`group/drag ${isDragging ? 'z-30' : 'z-10'} hover:z-20 nodrag`}
        >
            <ItemCard
                item={item}
                onCopy={handleCopy}
                onDelete={() => onDeleteItem(item.id)}
                onUpdate={(updates) => onUpdate(updates)}
                isGridView={false}
                isCanvasView={true}
                onAddChild={onAddChild}
                onAddSibling={onAddSibling}
                allItems={allItems}
                isSelected={isSelected}
                editRequestToken={editRequestToken}
            />

            {/* Super Todo Quadrant Badge */}
            {item.quadrant !== undefined && (
                <div 
                    className="absolute -top-3 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center rounded-full shadow text-white font-bold text-[10px] px-2 py-0.5"
                    style={{ 
                        backgroundColor: item.quadrant === 1 ? '#ef4444' : item.quadrant === 2 ? '#3b82f6' : item.quadrant === 3 ? '#eab308' : '#22c55e',
                        border: '2px solid var(--color-background)'
                    }}
                    title={`超级待办 - 第 ${item.quadrant} 象限 [${item.todoStatus || 'todo'}]`}
                >
                    {item.todoStatus === 'doing' && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse mr-1" />}
                    Q{item.quadrant}
                    {item.todoStatus === 'done' && <Check size={10} strokeWidth={3} className="ml-1" />}
                </div>
            )}

            {/* 放置反馈特效（闪光） */}
            {dropRipples.map(ripple => (
                <motion.div
                    key={ripple.id}
                    initial={{ opacity: 0.5 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                    onAnimationComplete={() => setDropRipples(prev => prev.filter(r => r.id !== ripple.id))}
                    style={{
                        position: 'absolute',
                        inset: 0,
                        backgroundColor: 'white',
                        borderRadius: CARD_STYLES.borderRadius,
                        pointerEvents: 'none',
                        zIndex: 40
                    }}
                />
            ))}

            {showResizeHandle && (
                <>
                    {/* Transparent resize handles for edges */}
                    <div data-resize-handle onPointerDown={getResizeHandler('n')} className="absolute -top-1.5 left-2 right-2 h-3 cursor-ns-resize z-50 hover:bg-blue-500/20 rounded" title="调整上方高度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('s')} className="absolute -bottom-1.5 left-2 right-2 h-3 cursor-ns-resize z-50 hover:bg-blue-500/20 rounded" title="调整下方高度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('w')} className="absolute top-2 -left-1.5 bottom-2 w-3 cursor-ew-resize z-50 hover:bg-blue-500/20 rounded" title="调整左侧宽度" />
                    <div data-resize-handle onPointerDown={getResizeHandler('e')} className="absolute top-2 -right-1.5 bottom-2 w-3 cursor-ew-resize z-50 hover:bg-blue-500/20 rounded" title="调整右侧宽度" />

                    {/* Transparent resize handles for top corners */}
                    <div data-resize-handle onPointerDown={getResizeHandler('nw')} className="absolute -top-2 -left-2 w-4 h-4 cursor-nwse-resize z-50 rounded-tl-xl" title="左上角缩放" />
                    <div data-resize-handle onPointerDown={getResizeHandler('ne')} className="absolute -top-2 -right-2 w-4 h-4 cursor-nesw-resize z-50 rounded-tr-xl" title="右上角缩放" />

                    {/* Visual corner handles for bottom corners */}
                    <div
                        data-resize-handle
                        onPointerDown={getResizeHandler('sw')}
                        className="absolute bottom-0 left-0 w-5 h-5 cursor-nesw-resize flex items-center justify-center opacity-0 group-hover/drag:opacity-60 hover:!opacity-100 transition-opacity z-50 rounded-bl-xl"
                        title="左下角缩放"
                    >
                        <GripHorizontal size={12} className="text-gray-400 rotate-[45deg]" />
                    </div>
                    <div
                        data-resize-handle
                        onPointerDown={getResizeHandler('se')}
                        className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize flex items-center justify-center opacity-0 group-hover/drag:opacity-60 hover:!opacity-100 transition-opacity z-50 rounded-br-xl"
                        title="右下角缩放"
                    >
                        <GripHorizontal size={12} className="text-gray-400 rotate-[-45deg]" />
                    </div>
                </>
            )}
        </motion.div>
    );
};

export const DraggableItem = React.memo(DraggableItemInner, (prev, next) => {
    return (
        prev.item === next.item &&
        prev.isSelected === next.isSelected &&
        prev.canvasScale === next.canvasScale &&
        prev.snapMode === next.snapMode &&
        prev.hasMultipleSelection === next.hasMultipleSelection &&
        prev.selectedIds === next.selectedIds &&
        prev.editRequestToken === next.editRequestToken &&
        prev.allItems === next.allItems &&
        prev.group === next.group
    );
});
