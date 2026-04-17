const fs = require('fs');
let code = fs.readFileSync('components/ContentArea.tsx', 'utf8');

const regexMouseUp = /type:\s*ghostDragTypeRef\.current!,\s*x:\s*cx\s*-\s*128,\s*y:\s*cy\s*-\s*50/;
const replaceMouseUp = "type: ghostDragTypeRef.current!, x: cx - 140, y: cy - 50";

if (regexMouseUp.test(code)) {
    code = code.replace(regexMouseUp, replaceMouseUp);
    console.log("Replaced MouseUp offset");
}

const regexGhost = /className="fixed pointer-events-none z-\[9999\]" style=\{\{ left: ghostDrag\.x, top: ghostDrag\.y \}\}>/g;
if (regexGhost.test(code)) {
    code = code.replace(regexGhost, 'className="fixed pointer-events-none z-[9999] -translate-x-1/2 -translate-y-1/2" style={{ left: ghostDrag.x, top: ghostDrag.y }}>');
    console.log("Added -translate-x-1/2 -translate-y-1/2 to Ghost UI");
}

const regexOrigin = /style=\{\{ originX: 0, originY: 0 \}\}/g;
if (regexOrigin.test(code)) {
    code = code.replace(regexOrigin, 'style={{ originX: 0.5, originY: 0.5 }}');
    console.log("Changed transformOrigin to center");
}

fs.writeFileSync('components/ContentArea.tsx', code);
console.log("Done");
