text = open('components/ItemCard.tsx', 'r', encoding='utf-8').read()
target = """                      <textarea
                          ref={textareaRef}
                          autoFocus
                          value={inlineValue}
                          onChange={e => { setInlineValue(e.target.value); syncTextareaLayout(e.target); }}
                      onBlur={handleContentBlur}
                      onKeyDown={handleTextKeyDown}
                      placeholder="点击输入 Markdown..."
                          <div className="markdown-prose w-full" onClick={() => { if (isSelected) setIsEditingContent(true); }}>
                              <ReactMarkdown"""

replacement = """                      <textarea
                          ref={textareaRef}
                          autoFocus
                          value={inlineValue}
                          onChange={e => { setInlineValue(e.target.value); syncTextareaLayout(e.target); }}
                          onBlur={handleContentBlur}
                          onKeyDown={handleTextKeyDown}
                          placeholder="点击输入 Markdown..."
                          className={`w-full flex-1 ${isCanvasView ? 'min-h-0 custom-scrollbar-mac overflow-y-auto' : 'min-h-[60px]'} bg-transparent text-[13px] leading-relaxed focus:outline-none resize-none placeholder:italic ${
                              !isCanvasView && isGridView ? 'max-h-48 overflow-y-auto custom-scrollbar-mac' : 'custom-scrollbar-mac'
                          }`}
                          style={{ color: 'var(--color-card-text-secondary)', overscrollBehavior: isCanvasView && item.height ? 'contain' : undefined }}
                          rows={2}
                          onPointerDownCapture={e => e.stopPropagation()}
                      />
                  </div>
                ) : (
                  <div
                      className={`w-full flex-1 flex flex-col ${isCanvasView ? 'min-h-0 overflow-hidden' : 'min-h-[60px]'} cursor-default`}
                  >
                      {inlineValue ? (
                          <div className="markdown-prose w-full" onClick={() => { if (isSelected) setIsEditingContent(true); }}>
                              <ReactMarkdown"""

if target in text:
    text = text.replace(target, replacement)
    with open('components/ItemCard.tsx', 'w', encoding='utf-8') as out:
        out.write(text)
    print("Replaced Successfully!")
else:
    print("Target not found.")
