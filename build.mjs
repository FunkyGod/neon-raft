import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const src = (name) => fs.readFileSync(path.join(root, 'src', name), 'utf8');
const dataUri = (svg, mime = 'image/svg+xml') =>
  `data:${mime};base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
const glbBase64 = (rel) => {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) throw new Error(`缺少 Sculta 3D 资产: ${rel}`);
  return fs.readFileSync(p).toString('base64');
};

const html = src('index.html');
const css = [src('style.css'), src('theme-v2.css'), src('theme-v3.css'), src('theme-v4.css')].join('\n');
const audio = src('audio.js');
const game = src('game.js');
const threeBundle = src('three-bundle.min.js');
const achIconsSvg = src('ach-icons.svg');
const stampsSvg = src('stamps.svg');
const appIconPath = path.join(root, 'src', 'app-icon.svg');
const appIconSvg = fs.existsSync(appIconPath) ? fs.readFileSync(appIconPath, 'utf8') : '';
const iconUri = dataUri(appIconSvg);

const jellyB64 = glbBase64('sculta-output/jellyfish_v2_1798100224024_b44b6f3d/model.glb');
const crystalB64 = glbBase64('sculta-output/crystal_cluster_v2_1798100896207_d412c70c/model.glb');
const gateB64 = glbBase64('sculta-output/finish_gate_v2_1798100944299_951456aa/model.glb');

if (!html.includes('/*__STYLE__*/') || !html.includes('/*__SCRIPT__*/')) {
  throw new Error('index.html 缺少注入占位符');
}
for (const key of ["'__GLB_JELLY__'", "'__GLB_CRYSTAL__'", "'__GLB_GATE__'"]) {
  if (!game.includes(key)) throw new Error(`game.js 缺少资产占位符 ${key}`);
}

const gameInjected = game
  .replace("'__GLB_JELLY__'", () => JSON.stringify(jellyB64))
  .replace("'__GLB_CRYSTAL__'", () => JSON.stringify(crystalB64))
  .replace("'__GLB_GATE__'", () => JSON.stringify(gateB64))
  .replace(/<\/script/gi, '<\\/script');

const bundleScript = [
  '/* ===== Three.js r160 + GLTFLoader (bundled offline) ===== */',
  threeBundle.replace(/<\/script/gi, '<\\/script'),
  '',
  '/* ===== NRSound (src/audio.js) ===== */',
  audio.replace(/<\/script/gi, '<\\/script'),
  '',
  '/* ===== Game (src/game.js) ===== */',
  gameInjected
].join('\n');

let out = html
  .replace('__FAVICON__', iconUri)
  .replace('<!--__SVG_SPRITE__-->', () => `<div class="svg-sprite" aria-hidden="true">${achIconsSvg}${stampsSvg}</div>`)
  .replace('/*__STYLE__*/', () => css.replace(/<\/style/gi, '<\\/style'))
  .replace('/*__SCRIPT__*/', () => bundleScript);

const outPath = path.join(root, '霓虹疯流.html');
fs.writeFileSync(outPath, out, 'utf8');
const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
console.log(`built ${outPath} (${kb} KB)`);
