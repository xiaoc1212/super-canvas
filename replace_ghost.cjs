const fs = require('fs');
let code = fs.readFileSync('components/ContentArea.tsx', 'utf8');

const target = `              {/* Ghost drag card overlay */}
              {ghostDrag && (
                <div className="fixed pointer-events-none z-[9999]" style={{ left: ghostDrag.x + 12, top: ghostDrag.y - 24 }}>
                  <motion.div
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.15 }}
                    className="w-28 rounded-lg shadow-xl border px-3 py-3 flex flex-col items-center gap-1.5 bg-[#27272a] border-white/10"
                  >
                    {(() => { const t = TOOL_ITEMS.find(i => i.type === ghostDrag.type); const Icon = t?.icon || Type; return <Icon size={20} className="text-gray-300" />; })()}
                    <span className="text-xs text-gray-300 font-medium">{TOOL_ITEMS.find(i => i.type === ghostDrag.type)?.label}</span>
                  </motion.div>
                </div>
              )}`;

const replacement = `              {/* Ghost drag card overlay */}
              {ghostDrag && (
                <div className="fixed pointer-events-none z-[9999]" style={{ left: ghostDrag.x, top: ghostDrag.y }}>
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: canvasScale * 0.9, opacity: 0.8 }}
                    style={{ originX: 0, originY: 0 }}
                    transition={{ duration: 0.15 }}
                  >
                    <ItemCard 
                        item={{ id: 'ghost', type: ghostDrag.type || 'note', label: ghostDrag.type === 'mindmap' ? '中心主题' : '', value: '', x: 0, y: 0 }} 
                        onCopy={() => {}} 
                        onDelete={() => {}} 
                        onUpdate={() => {}} 
                        isGridView={false} 
                        isCanvasView={true} 
                    />
                  </motion.div>
                </div>
              )}`;

if (code.includes(target)) {
    code = code.replace(target, replacement);
    fs.writeFileSync('components/ContentArea.tsx', code);
    console.log("Success");
} else {
    // try regex ignoring whitespace if exact match fails
    const regex = /\{\/\* Ghost drag card overlay \*\/\}[\s\S]*?<\/div>\s*\)\}/;
    if (regex.test(code)) {
        code = code.replace(regex, replacement);
        fs.writeFileSync('components/ContentArea.tsx', code);
        console.log("Regex Fallback Success");
    } else {
        console.log("Failure");
    }
}
