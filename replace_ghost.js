const fs = require('fs');
let code = fs.readFileSync('components/ContentArea.tsx', 'utf8');

const regex = /\{\/\* Ghost drag card overlay \*\/\}[\s\S]*?\{\/\* Zoom Controls \*\/\}/;
const replacement = {/* Ghost drag card overlay */}
              {ghostDrag && (
                <div className="fixed pointer-events-none z-[9999]" style={{ left: ghostDrag.x, top: ghostDrag.y }}>
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: canvasScale * 0.9, opacity: 0.8 }}
                    style={{ originX: 0, originY: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <ItemCard 
                        item={{ id: 'ghost', type: ghostDrag.type, label: ghostDrag.type === 'mindmap' ? '中心主题' : '', value: '', x: 0, y: 0 }} 
                        onCopy={() => {}} 
                        onDelete={() => {}} 
                        onUpdate={() => {}} 
                        isGridView={false} 
                        isCanvasView={true} 
                    />
                  </motion.div>
                </div>
              )}
              
              {/* Zoom Controls */};

code = code.replace(regex, replacement);
fs.writeFileSync('components/ContentArea.tsx', code);
