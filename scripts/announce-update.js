/**
 * 新版文件就位、测试通过后运行，通知正在运行的软件：
 *   node scripts/announce-update.js "更新内容一" "更新内容二"
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
const target = path.join(root, '.update-ready.json');
fs.writeFileSync(`${target}.tmp`, JSON.stringify({ version, notes: process.argv.slice(2) }, null, 2));
fs.renameSync(`${target}.tmp`, target);
process.stdout.write(`Announced ${version}\n`);
