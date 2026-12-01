// Packs src/ and assets/ into one self-contained index.html.
//   node build.mjs        -> index.html (minified)
//   node build.mjs dev    -> index.html (readable, same content)
//   node build.mjs dev test.html   -> the same, written to another file, for trying things out
import { build } from 'esbuild';
import fs from 'node:fs';

const dev = process.argv.includes('dev'), outFile = process.argv.find(a => a.endsWith('.html')) || 'index.html';
const r = await build({
  entryPoints: ['src/main.js'], bundle: true, format: 'esm', minify: !dev, write: false,
  target: 'es2022', legalComments: 'none', logLevel: 'warning',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const mimes = { glb: 'model/gltf-binary', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg' };
let assets = '', n = 0, bytes = 0;
for (const f of fs.readdirSync('assets').sort()) {
  const ext = f.split('.').pop(); if (!mimes[ext]) continue;
  const b = fs.readFileSync('assets/' + f); n++; bytes += b.length;
  assets += `<script type="application/octet-stream" data-a="${f}" data-m="${mimes[ext]}">${b.toString('base64')}</script>\n`;
}
// the interface typeface (Rajdhani, SIL Open Font Licence), embedded so the page needs nothing else
let fonts = '';
for (const w of [500, 600, 700]) { const f = `node_modules/@fontsource/rajdhani/files/rajdhani-latin-${w}-normal.woff2`; if (fs.existsSync(f)) fonts += `@font-face{font-family:"Hud";font-weight:${w};font-style:normal;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format("woff2");}\n`; }
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('<!--ASSETS-->', () => assets).replace('/*JS*/', () => js);
fs.writeFileSync(outFile, html);
console.log(`${outFile} ${(html.length / 1048576).toFixed(2)} MB  (js ${(js.length / 1024).toFixed(0)} KB, ${n} assets ${(bytes / 1048576).toFixed(2)} MB)`);
