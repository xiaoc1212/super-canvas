import re
with open('components/ItemCard.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

pattern = re.compile(r'(\s*\{item\.label \|\| <span className=.italic text-white/50.>点击设置标题</span>\})[\s\S]*?onBlur=\{handleContentBlur\}[\s\S]*?<textarea[\s\S]*?placeholder=.点击输入 Markdown\.\.\..[\s\S]*?onPointerDownCapture=\{e => e\.stopPropagation\(\)\}[\s\S]*?/>\s*\)\s*:\s*\(', re.MULTILINE)

replacement = r'''\1
                        </div>
                    )}
                </div>
                <div className=\"flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2\">
                    <button onClick={handleCopy} className={\p-1 rounded-sm transition-colors \\} title=\"复制\">
                        {copied ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                </div>
            </div>
            <div 
                className={\elative p-3 bg-transparent flex flex-col \\} 
            >
                {isEditingContent ? (
                  <div className=\"flex flex-col w-full h-full min-h-0 relative\">
                      <div className=\"flex flex-wrap items-center gap-0.5 pb-2 mb-2 border-b select-none z-10\" style={{ borderColor: 'var(--color-card-border)'}}>
                          <MarkdownBtn icon={Bold} onClick={() => applyMarkdown('bold')} title=\"加粗\" />
                          <MarkdownBtn icon={Italic} onClick={() => applyMarkdown('italic')} title=\"斜体\" />
                          <MarkdownBtn icon={Strikethrough} onClick={() => applyMarkdown('strike')} title=\"删除线\" />
                          <div className=\"w-[1px] h-3 bg-gray-400/30 mx-1\"></div>
                          <MarkdownBtn icon={Heading1} onClick={() => applyMarkdown('h1')} title=\"一级标题\" />
                          <MarkdownBtn icon={Heading2} onClick={() => applyMarkdown('h2')} title=\"二级标题\" />
                          <MarkdownBtn icon={Heading3} onClick={() => applyMarkdown('h3')} title=\"三级标题\" />
                          <div className=\"w-[1px] h-3 bg-gray-400/30 mx-1\"></div>
                          <MarkdownBtn icon={List} onClick={() => applyMarkdown('ul')} title=\"无序列表\" />
                          <MarkdownBtn icon={ListOrdered} onClick={() => applyMarkdown('ol')} title=\"有序列表\" />
                          <MarkdownBtn icon={CheckSquare} onClick={() => applyMarkdown('task')} title=\"任务列表\" />
                          <div className=\"w-[1px] h-3 bg-gray-400/30 mx-1\"></div>
                          <MarkdownBtn icon={TextQuote} onClick={() => applyMarkdown('quote')} title=\"引用\" />
                          <MarkdownBtn icon={Code} onClick={() => applyMarkdown('code')} title=\"行内代码\" />
                          <MarkdownBtn icon={SquareTerminal} onClick={() => applyMarkdown('codeblock')} title=\"代码块\" />
                          <MarkdownBtn icon={Link2} onClick={() => applyMarkdown('link')} title=\"链接\" />
                      </div>
                      <textarea
                          ref={textareaRef}
                          autoFocus
                          value={inlineValue}
                          onChange={e => { setInlineValue(e.target.value); syncTextareaLayout(e.target); }}
                          onBlur={handleContentBlur}
                          onKeyDown={handleTextKeyDown}
                          placeholder=\"点击输入 Markdown...\"
                          className={\w-full flex-1 \ bg-transparent text-[13px] leading-relaxed focus:outline-none resize-none placeholder:italic \\}
                          style={{ color: 'var(--color-card-text-secondary)', overscrollBehavior: isCanvasView && item.height ? 'contain' : undefined }}
                          rows={2}
                          onPointerDownCapture={e => e.stopPropagation()}
                      />
                  </div>
                ) : ('''

new_content, count = pattern.subn(replacement, content)
if count > 0:
    with open('components/ItemCard.tsx', 'w', encoding='utf-8') as f:
        f.write(new_content)
    print(f'Successfully replaced {count} occurrences.')
else:
    print('Pattern not found!')
