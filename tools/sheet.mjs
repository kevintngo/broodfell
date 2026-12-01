// Contact sheet: node tools/sheet.mjs out.jpg cell cols file1 file2 ...
import sharp from 'sharp';
const [out, cell, cols, ...files] = process.argv.slice(2); const c = +cell, n = +cols;
const rows = Math.ceil(files.length / n);
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(c, c, { fit: 'contain', background: '#2a2d33' }).flatten({ background: '#2a2d33' }).toBuffer(), left: (i % n) * c, top: Math.floor(i / n) * c })));
await sharp({ create: { width: n * c, height: rows * c, channels: 3, background: '#111' } }).composite(tiles).jpeg({ quality: 82 }).toFile(out);
