import fs from 'fs';

// 1. 处理 ContentArea.tsx
let content = fs.readFileSync('components/ContentArea.tsx', 'utf8');
// 移除函数定义
content = content.replace(/\s*const handleGenerateDemo = \(\) => \{\s*executeAction\(\{ type: 'generate_demo' \}, actionContext\);\s*\};/, '');
// 移除按钮UI
content = content.replace(/\s*<div className="w-6 h-px my-1\.5" style=\{\{ backgroundColor: 'var\(--color-toolbar-border\)' \}\} \/>\s*<div className="group relative">\s*<button\s*onClick=\{handleGenerateDemo\}[\s\S]*?生成演示页面\s*<\/div>\s*<\/div>/, '');
fs.writeFileSync('components/ContentArea.tsx', content);

// 2. 处理 boardActions.ts
let actions = fs.readFileSync('store/boardActions.ts', 'utf8');
// 移除 Action 类型声明
actions = actions.replace(/\s*\| \{ type: 'generate_demo' \}/, '');
// 移除对应的 case 处理逻辑
actions = actions.replace(/\s*\/\/ ── 生成演示页面 ──\s*case 'generate_demo': \{[\s\S]*?\}\s*(?=\/\/ ── 链接 \+ 总结卡片（组合） ──)/, '\n\n    ');
fs.writeFileSync('store/boardActions.ts', actions);

console.log("演示页面相关功能删除成功！");
