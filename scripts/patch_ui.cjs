const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, '../components/ItemCard.tsx');
let code = fs.readFileSync(targetPath, 'utf8');

// 1. Remove the standalone isEditing modal completely 
code = code.replace(/\/\/ ========== EDIT MODE \(all types\) ==========\n[\s\S]*?\n    \/\/ ========== IMAGE CARD ==========/g, '    // ========== IMAGE CARD ==========');

// 2. Change onClick => onDoubleClick for content editing
code = code.replace(/onClick=\{\(\) => setIsEditingContent\(true\)\}/g, 'onDoubleClick={() => setIsEditingContent(true)}');

// 3. Remove all 'T' (Type/Edit) and 'X' buttons
// We will remove any button that calls setIsEditing(true)
code = code.replace(/<button[^>]*onClick=\{\(\) => setIsEditing\(true\)\}[^>]*>[\s\S]*?<\/button>/g, '');

// 4. Update mindmap styling
// Remove the complex gradient & border radius, make it rounded-md, flat, dark
code = code.replace(/<div className="bg-gradient-to-br from-\[#1e293b\]\/90 to-\[#0f172a\]\/90 backdrop-blur-xl border border-white\/10 hover:border-white\/20 rounded-2xl shadow-xl shadow-black\/20 transition-all text-gray-200">/g, '<div className="bg-[#18181b] border border-white/10 hover:border-white/20 rounded-md shadow-[0_4px_12px_rgba(0,0,0,0.4)] transition-all text-gray-200">');

// 5. Remove mindmap X button snippet entirely
const xBtnRegex = /<div className="absolute top-\[-10px\] right-\[-10px\][^>]*>[\s\S]*?<X size=\{12\} \/><\/button>\n\s*<\/div>/g;
code = code.replace(xBtnRegex, '');

// 6. Shrink mindmap + buttons
code = code.replace(/w-6 h-6 bg-teal-500/g, 'w-5 h-5 bg-teal-500 ring-[#18181b]');
code = code.replace(/w-6 h-6 bg-blue-500/g, 'w-5 h-5 bg-blue-500 ring-[#18181b]');
code = code.replace(/<Plus size=\{14\} \/>/g, '<Plus size={12} />');
code = code.replace(/-right-3\.5/g, '-right-2.5');
code = code.replace(/-bottom-3\.5/g, '-bottom-2.5');

// 7. Make the root DraggableItem cursor-grab
code = code.replace(/className=\{\`\$\{isDragging \? 'z-30' : 'z-10'\} hover:z-20 nodrag \$\{isSelected \? 'ring-2/g, "className={`cursor-grab active:cursor-grabbing ${isDragging ? 'z-30' : 'z-10'} hover:z-20 nodrag ${isSelected ? 'ring-2");
// Make sure mindmap inner div doesn't override cursor
code = code.replace(/cursor-grab active:cursor-grabbing w-full min-h-\[44px\]/g, 'w-full min-h-[44px]');
// Remove it from Image card
code = code.replace(/flex items-center justify-center cursor-grab active:cursor-grabbing min-h-\[120px\]/g, 'flex items-center justify-center min-h-[120px]');
// Remove it from Code, Password, Link, Text
code = code.replace(/cursor-grab active:cursor-grabbing/g, '');


fs.writeFileSync(targetPath, code);
console.log('Script completed successfully.');
