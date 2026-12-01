import sharp from 'sharp';
const [out, w, h, cols, ...files] = process.argv.slice(2); const W = +w, Hh = +h, n = +cols;
const rows = Math.ceil(files.length / n);
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(W, Hh, { fit: 'cover' }).toBuffer(), left: (i % n) * W, top: Math.floor(i / n) * Hh })));
await sharp({ create: { width: n * W, height: rows * Hh, channels: 3, background: '#111' } }).composite(tiles).jpeg({ quality: 84 }).toFile(out);
