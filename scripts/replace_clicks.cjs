const fs = require('fs');

const file = 'components/ItemCard.tsx';
let content = fs.readFileSync(file, 'utf8');

// Replace standard onDoubleClick setter calls
content = content.replace(/onDoubleClick=\{\(\) => (!isEditingContent && )?setIsEditing(\w+)\(true\)\}/g, (match, prefix, type) => {
    return `onClick={(e) => { if (isSelected) setIsEditing${type}(true); }}`;
});

content = content.replace(/onDoubleClick=\{\(\) => \{\n\s+setInlineLabel\(item.label \|\| ''\);\n\s+setInlineValue\(item.value\);\n\s+setIsEditingContent\(true\);\n\s+\}\}/g, (match) => {
    return `onClick={(e) => { if (isSelected) { setInlineLabel(item.label || ''); setInlineValue(item.value); setIsEditingContent(true); } }}`;
});

// Also fix text-area pointer-events-none if !isSelected for Note class
// Find the Note card's textarea and div wrappers.
content = content.replace(/className=\{`px-3 pb-4 pt-1 flex flex-col gap-1.5 overflow-y-auto custom-scrollbar-mac/, function(m) {
    return `style={{ pointerEvents: isSelected ? 'auto' : 'none' }}\n                    ` + m;
});


fs.writeFileSync(file, content);
console.log('Replaced successfully');
