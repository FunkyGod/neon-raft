import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist');
const src = path.join(root, '霓虹疯流.html');
if (!fs.existsSync(src)) {
  throw new Error('缺少成品 霓虹疯流.html，请先运行 node build.mjs');
}
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(src, path.join(outDir, 'index.html'));
console.log('Pages dist ready:', path.join(outDir, 'index.html'));

// [adsense-google] Website-only Google AdSense + sitemap assets
{
  const __adsOut = path.resolve(process.cwd(), "dist");
  fs.mkdirSync(__adsOut, { recursive: true });
  fs.writeFileSync(path.join(__adsOut, 'ads.txt'), "google.com, pub-2318476626046237, DIRECT, f08c47fec0942fa0\n");
  fs.writeFileSync(path.join(__adsOut, 'sitemap.xml'), "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n  <url><loc>https://neon-raft.funkygod.vip/</loc></url>\n</urlset>\n");
  const __adsIdx = path.join(__adsOut, 'index.html');
  if (fs.existsSync(__adsIdx)) {
    let __adsHtml = fs.readFileSync(__adsIdx, 'utf8');
    if (!__adsHtml.includes('pub-2318476626046237')) {
      __adsHtml = __adsHtml.replace(/<head([^>]*)>/i, '<head$1>\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2318476626046237" crossorigin="anonymous"></script>');
      fs.writeFileSync(__adsIdx, __adsHtml);
    }
  }
}
