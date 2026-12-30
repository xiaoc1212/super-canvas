import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { Bold, CheckSquare, Code, Heading1, Heading2, Heading3, Italic, List, ListOrdered, SquareTerminal, Strikethrough, TextQuote, type LucideIcon } from 'lucide-react';
import { common, createLowlight } from 'lowlight';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Markdown } from 'tiptap-markdown';
import { openExternalUrl } from '../../utils/openExternalUrl';

const lowlight = createLowlight(common);

interface MarkdownButtonProps {
  icon: LucideIcon;
  onClick: () => void;
  title: string;
  active?: boolean;
}

interface TiptapTextEditorProps {
  value: string;
  onChange: (value: string, pasted: boolean) => void;
  onBlur: () => void;
  isCanvasView?: boolean;
  isGridView: boolean;
  itemHeight?: number;
  isSelected?: boolean;
  isEditing: boolean;
  setIsEditing: (isEditing: boolean) => void;
}

const MarkdownButton = ({ icon: Icon, onClick, title, active }: MarkdownButtonProps) => (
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
    className={`p-1 rounded-md transition-colors flex items-center justify-center shrink-0 ${active ? 'bg-primary/20 text-primary' : 'text-th-secondary hover:text-th hover:bg-accent'}`}
    title={title}
  >
    <Icon size={14} />
  </button>
);

export const TiptapTextEditor = ({
  value, onChange, onBlur, isCanvasView, isGridView, itemHeight, isSelected, isEditing, setIsEditing,
}: TiptapTextEditorProps) => {
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scrollPosRef = useRef<number>(0);
  const [editorCreated, setEditorCreated] = useState(false);

  useEffect(() => {
    if (isEditing && !editorCreated) setEditorCreated(true);
  }, [isEditing, editorCreated]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: { openOnClick: false, autolink: false, linkOnPaste: false },
      }),
      CodeBlockLowlight.configure({
        lowlight,
        defaultLanguage: 'plaintext',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit,
      Placeholder.configure({ placeholder: '点击输入内容...' }),
      Markdown.configure({ transformPastedText: true }),
    ],
    content: editorCreated ? value : undefined,
    editable: isEditing,
    immediatelyRender: editorCreated,
    onUpdate: ({ editor, transaction }) => {
      onChange((editor.storage as any).markdown.getMarkdown(), transaction.getMeta('paste') === true);
    },
    onBlur: () => {
      onBlur();
    }
  }, [editorCreated]);

  useEffect(() => {
    if (!editor) return;

    if (scrollContainerRef.current) {
      scrollPosRef.current = scrollContainerRef.current.scrollTop;
    }
    editor.setEditable(isEditing);
    if (isEditing) {
      editor.commands.focus(null, { scrollIntoView: false });
    }
    setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollPosRef.current;
      }
    }, 0);
  }, [isEditing, editor]);

  useEffect(() => {
    if (editor && value !== (editor.storage as any).markdown.getMarkdown()) {
      editor.commands.setContent(value);
    }
  }, [value, editor]);

  useEffect(() => {
    const container = editorContainerRef.current;
    if (!container) return;

    const injectCopyButtons = () => {
      container.querySelectorAll('pre').forEach(pre => {
        if (pre.querySelector('.code-copy-btn')) return;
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
        pre.style.position = 'relative';
        pre.appendChild(btn);
      });
    };

    injectCopyButtons();
    const observer = new MutationObserver(injectCopyButtons);
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [editor]);

  const handleNoteClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = event.target instanceof Element && event.target.closest('a[href]');
    if (anchor) {
      if (isEditing && !(event.ctrlKey || event.metaKey)) return;
      const href = anchor.getAttribute('href');
      if (href && /^https?:\/\//i.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        openExternalUrl(href);
      }
      return;
    }
    if (isSelected && !isEditing) {
      event.stopPropagation();
      setIsEditing(true);
    }
  };

  if (!editorCreated || !editor) {
    return (
      <div
        className={`w-full flex-1 flex flex-col ${isCanvasView ? 'min-h-0' : 'min-h-[60px]'} ${!isCanvasView && isGridView ? 'max-h-48' : ''}`}
        onClick={handleNoteClick}
      >
        <div
          className={`flex-1 markdown-prose w-full cursor-default ${isCanvasView ? 'min-h-0 overflow-y-auto pb-3.5 custom-scrollbar-mac' : ''}`}
          style={{ overscrollBehavior: isCanvasView ? 'contain' : undefined }}
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{value || ''}</ReactMarkdown>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={editorContainerRef}
      data-editing-card={isEditing ? 'true' : undefined}
      className={`w-full flex-1 flex flex-col ${isCanvasView ? 'min-h-0' : 'min-h-[60px]'} ${!isCanvasView && isGridView ? 'max-h-48' : ''}`}
      onClick={handleNoteClick}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          onBlur();
          editor.commands.blur();
        }
      }}
    >
      <div className={`flex flex-wrap items-center gap-0.5 pb-2 mb-2 border-b select-none z-10 transition-opacity duration-200 ${isEditing ? 'opacity-100' : 'opacity-60 hover:opacity-100'} border-border`}>
        <MarkdownButton icon={Bold} onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive('bold')} title="加粗" />
        <MarkdownButton icon={Italic} onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive('italic')} title="斜体" />
        <MarkdownButton icon={Strikethrough} onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive('strike')} title="删除线" />
        <div className="w-[1px] h-3 bg-border mx-1"></div>
        <MarkdownButton icon={Heading1} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })} title="一级标题" />
        <MarkdownButton icon={Heading2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })} title="二级标题" />
        <MarkdownButton icon={Heading3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })} title="三级标题" />
        <div className="w-[1px] h-3 bg-border mx-1"></div>
        <MarkdownButton icon={List} onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive('bulletList')} title="无序列表" />
        <MarkdownButton icon={ListOrdered} onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive('orderedList')} title="有序列表" />
        <MarkdownButton icon={CheckSquare} onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive('taskList')} title="任务列表" />
        <div className="w-[1px] h-3 bg-border mx-1"></div>
        <MarkdownButton icon={TextQuote} onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive('blockquote')} title="引用" />
        <MarkdownButton icon={Code} onClick={() => editor.chain().focus().toggleCode().run()} active={editor.isActive('code')} title="行内代码" />
        <MarkdownButton icon={SquareTerminal} onClick={() => editor.chain().focus().toggleCodeBlock().run()} active={editor.isActive('codeBlock')} title="代码块" />
      </div>
      <div
        ref={scrollContainerRef}
        className={`flex-1 markdown-prose w-full ${isEditing ? 'cursor-text' : 'cursor-default'} ${isCanvasView ? 'min-h-0 overflow-y-auto pb-3.5 custom-scrollbar-mac' : ''}`}
        style={{ overscrollBehavior: isCanvasView ? 'contain' : undefined }}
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
