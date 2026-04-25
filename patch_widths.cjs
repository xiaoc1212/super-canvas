const fs = require('fs');
const path = 'e:/openhankog工作区/超级画板/--main/components/ItemCard.tsx';
let str = fs.readFileSync(path, 'utf8');
str = str.replace(/\(isCanvasView \? \{ width: item\.width \|\| (\d+)(, height: item\.height \? item\.height : undefined)? \} : \{\}\)/g, function(match, w, hChunk) {
    if (hChunk) {
        return `(isCanvasView ? { width: \`calc(\${item.width || ${w}}px - 6px)\`, height: item.height ? \`calc(\${item.height}px - 6px)\` : undefined, margin: '3px' } : {})`;
    } else {
        return `(isCanvasView ? { width: \`calc(\${item.width || ${w}}px - 6px)\`, height: item.height ? \`calc(\${item.height}px - 6px)\` : undefined, margin: '3px' } : {})`;
    }
});
fs.writeFileSync(path, str);
console.log('patched regular sizes');
