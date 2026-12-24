import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, '霓虹疯流.html');
const outDir = path.join(root, 'platforms', 'taptap-play');
if (!fs.existsSync(src)) throw new Error('缺少成品 霓虹疯流.html，请先运行 node build.mjs');
const inject = `
<style id="tap-play-safe">
:root{--tap-t:0px;--tap-b:0px;--tap-r:0px;--tap-l:0px}
.hud{padding-top:calc(10px + env(safe-area-inset-top) + var(--tap-t));padding-right:calc(14px + var(--tap-r));padding-left:calc(14px + var(--tap-l))}
.boost-btn{right:calc(18px + var(--tap-r));bottom:calc(22px + env(safe-area-inset-bottom) + var(--tap-b))}
.cover{padding-top:calc(13px + env(safe-area-inset-top) + var(--tap-t));padding-bottom:calc(14px + env(safe-area-inset-bottom) + var(--tap-b));padding-right:calc(20px + var(--tap-r));padding-left:calc(20px + var(--tap-l))}
*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
</style>
<script src="./tap-host-bridge.js"></script>`;
let html = fs.readFileSync(src, 'utf8');
if (!html.includes('<head>')) throw new Error('成品缺少 <head>');
html = html.replace('<head>', '<head>' + inject);
fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log('TapTap Play project ready:', path.join(outDir, 'index.html'));
