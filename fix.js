const fs = require('fs');
let code = fs.readFileSync('components/ItemCard.tsx', 'utf8');

// 1. DraggableItem pointerup to block onClick if dragging happened
const dragUpTarget = `                if (isSelected && selectedIds && selectedIds.size > 1 && onUpdateMultiple) {
                    onUpdateMultiple(finalX - dragStartRef.current.ix, finalY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: finalX, y: finalY });
                }
            }

            isDraggingRef.current = false;`;

const dragUpRepl = `                if (isSelected && selectedIds && selectedIds.size > 1 && onUpdateMultiple) {
                    onUpdateMultiple(finalX - dragStartRef.current.ix, finalY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: finalX, y: finalY });
                }
                
                // Block the upcoming click event since we dragged
                const captureClick = (e) => {
                    e.stopPropagation();
                    window.removeEventListener('click', captureClick, true);
                };
                window.addEventListener('click', captureClick, true);
                setTimeout(() => window.removeEventListener('click', captureClick, true), 50);

            }

            isDraggingRef.current = false;`;

code = code.replace(dragUpTarget, dragUpRepl);

// 2. TEXT CARD: replace textarea wrapper with conditional
const textCardTarget = `            <div 
                className={\`relative p-3 bg-transparent flex flex-col \${isCanvasView ? 'flex-1 overflow-hidden min-h-0' : 'flex-1'}\`} 
                onClick={() => { if (textareaRef.current) textareaRef.current.focus(); }}
                onPointerDownCapture={e => e.stopPropagation()}
            >
                <textarea
                    ref={textareaRef}
                    value={inlineValue}
                    onChange={e => { setInlineValue(e.target.value); syncTextareaLayout(e.target); }}
                    onBlur={handleContentBlur}
                    onKeyDown={handleTextKeyDown}
                    placeholder="点击输入文本..."
                    className={\`w-full flex-1 \${isCanvasView ? 'min-h-0' : 'min-h-[60px]'} bg-transparent text-[13px] leading-relaxed focus:outline-none resize-none placeholder:italic \${
                        !isCanvasView && isGridView ? 'max-h-48 overflow-y-auto' : ''
                    }\`}
                    style={{ color: 'var(--color-card-text-secondary)', overscrollBehavior: isCanvasView && item.height ? 'contain' : undefined }}
                    rows={2}
                />
            </div>`;

const textCardRepl = `            <div 
                className={\`relative p-3 bg-transparent flex flex-col \${isCanvasView ? 'flex-1 overflow-hidden min-h-0' : 'flex-1'}\`} 
            >
                {isEditingContent ? (
                  <textarea
                      ref={textareaRef}
                      autoFocus
                      value={inlineValue}
                      onChange={e => { setInlineValue(e.target.value); syncTextareaLayout(e.target); }}
                      onBlur={handleContentBlur}
                      onKeyDown={handleTextKeyDown}
                      placeholder="点击输入文本..."
                      className={\`w-full flex-1 \${isCanvasView ? 'min-h-0' : 'min-h-[60px]'} bg-transparent text-[13px] leading-relaxed focus:outline-none resize-none placeholder:italic \${
                          !isCanvasView && isGridView ? 'max-h-48 overflow-y-auto' : ''
                      }\`}
                      style={{ color: 'var(--color-card-text-secondary)', overscrollBehavior: isCanvasView && item.height ? 'contain' : undefined }}
                      rows={2}
                      onPointerDownCapture={e => e.stopPropagation()}
                  />
                ) : (
                  <div
                      className={\`w-full flex-1 \${isCanvasView ? 'min-h-0 overflow-hidden' : 'min-h-[60px]'} whitespace-pre-wrap text-[13px] leading-relaxed cursor-text\`}
                      style={{ color: 'var(--color-card-text-secondary)' }}
                      onClick={() => { if (isSelected) setIsEditingContent(true); }}
                  >
                      {inlineValue || <span className="italic opacity-50">点击输入文本...</span>}
                  </div>
                )}
            </div>`;

code = code.replace(textCardTarget, textCardRepl);

// 3. TODO CARD content wrapper: remove onPointerDownCapture={e => e.stopPropagation()}
const todoTarget = `                {/* 清单列表区 */}
                <div 
                    className="flex flex-col flex-1 bg-transparent p-1.5" 
                    onPointerDownCapture={e => e.stopPropagation()}
                >`;
const todoRepl = `                {/* 清单列表区 */}
                <div 
                    className="flex flex-col flex-1 bg-transparent p-1.5" 
                >`;
code = code.replace(todoTarget, todoRepl);

fs.writeFileSync('components/ItemCard.tsx', code);
console.log('Patched ItemCard.tsx successfully.');
