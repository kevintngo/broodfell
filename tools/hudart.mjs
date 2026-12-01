// gen/h_*/images_0.png -> assets/hud_*.webp, plus a check sheet on a mid-grey so the cut-outs show.
import fs from 'node:fs'; import sharp from 'sharp';
const S = { bar: [1280, 226], ring: [416, 416], plate: [640, 480], badge: [224, 224] }; const tiles = []; let y = 0;
for (const [k, [w, h]] of Object.entries(S)) {
  const f = `gen/h_${k}/images_0.png`; if (!fs.existsSync(f)) { console.log('missing', k); continue; }
  const t = await sharp(f).trim({ threshold: 8 }).toBuffer(); const m = await sharp(t).metadata();
  await sharp(t).resize(w, h, { fit: 'fill' }).webp({ quality: 88, alphaQuality: 92 }).toFile(`assets/hud_${k}.webp`);
  console.log(k, 'trimmed to', m.width + 'x' + m.height, '->', w + 'x' + h, (fs.statSync(`assets/hud_${k}.webp`).size / 1024 | 0) + ' KB');
  const tw = k === 'bar' ? 900 : 300, th = Math.round(tw * m.height / m.width);
  tiles.push({ input: await sharp(t).resize(tw, th).toBuffer(), left: k === 'bar' ? 10 : 10 + (tiles.length - 1) * 310, top: k === 'bar' ? 10 : 260 });
}
await sharp({ create: { width: 960, height: 580, channels: 3, background: '#5a6068' } }).composite(tiles).jpeg({ quality: 84 }).toFile('gen/sheet_hud.jpg');
