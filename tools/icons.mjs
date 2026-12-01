// gen/i_*/images_0.png -> assets/ic_*.webp (112 px) and a contact sheet for checking.
import fs from 'node:fs'; import sharp from 'sharp';
const names = fs.readdirSync('gen').filter(d => d.startsWith('i_') && fs.existsSync(`gen/${d}/images_0.png`));
for (const d of names) await sharp(`gen/${d}/images_0.png`).resize(112, 112).webp({ quality: 86 }).toFile(`assets/ic_${d.slice(2)}.webp`);
const tiles = await Promise.all(names.map(async (d, i) => ({ input: await sharp(`gen/${d}/images_0.png`).resize(150, 150).toBuffer(), left: (i % 7) * 150, top: Math.floor(i / 7) * 150 })));
await sharp({ create: { width: 1050, height: 450, channels: 3, background: '#111' } }).composite(tiles).jpeg({ quality: 82 }).toFile('gen/sheet_icons.jpg');
console.log(names.length, 'icons', names.map(n => n.slice(2)).join(' '));
