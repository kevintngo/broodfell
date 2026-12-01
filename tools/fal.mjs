// Runs fal jobs from a JSON file. Each job: { name, endpoint, input }.
// Results land in gen/<name>/result.json plus every file the result links to.
// A job whose result.json exists is skipped, so nothing is paid for twice.
//   node tools/fal.mjs jobs.json [name1,name2]   (FAL_KEY from the environment)
import fs from 'node:fs'; import path from 'node:path';
const key = process.env.FAL_KEY; if (!key) { console.error('FAL_KEY missing'); process.exit(1); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const only = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
const H = { Authorization: 'Key ' + key, 'Content-Type': 'application/json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function urls(o, p = '', out = []) {
  if (typeof o === 'string') { if (/^https?:\/\//.test(o)) out.push([p, o]); }
  else if (Array.isArray(o)) o.forEach((v, i) => urls(v, p + (p ? '_' : '') + i, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) urls(v, p + (p ? '_' : '') + k, out);
  return out;
}
async function run(job) {
  const dir = path.join(root, 'gen', job.name); fs.mkdirSync(dir, { recursive: true });
  const rf = path.join(dir, 'result.json');
  if (fs.existsSync(rf)) { console.log('skip', job.name); return; }
  const t0 = Date.now();
  const sub = await fetch('https://queue.fal.run/' + job.endpoint, { method: 'POST', headers: H, body: JSON.stringify(job.input) });
  const sj = await sub.json();
  if (!sub.ok || !sj.request_id) { console.log('FAIL submit', job.name, sub.status, JSON.stringify(sj).slice(0, 400)); return; }
  let st;
  for (;;) {
    await sleep(3000);
    const s = await fetch(sj.status_url, { headers: H }); st = await s.json();
    if (st.status === 'COMPLETED') break;
    if (st.status && !/IN_QUEUE|IN_PROGRESS/.test(st.status)) { console.log('FAIL', job.name, JSON.stringify(st).slice(0, 400)); return; }
    if (Date.now() - t0 > 30 * 60e3) { console.log('TIMEOUT', job.name); return; }
  }
  const r = await fetch(sj.response_url, { headers: H });
  const bill = [...r.headers].filter(([k]) => /bill|cost|unit/i.test(k)).map(([k, v]) => k + '=' + v).join(' ');
  const res = await r.json();
  if (!r.ok) { console.log('FAIL result', job.name, r.status, JSON.stringify(res).slice(0, 600)); return; }
  for (const [p, u] of urls(res)) {
    const ext = (u.split('?')[0].match(/\.([a-z0-9]{2,5})$/i) || [, 'bin'])[1];
    const f = path.join(dir, p.replace(/_url$/, '').replace(/[^a-z0-9_]/gi, '') + '.' + ext);
    try { const d = await fetch(u); if (d.ok) fs.writeFileSync(f, Buffer.from(await d.arrayBuffer())); } catch (e) { console.log(' dl fail', p); }
  }
  fs.writeFileSync(rf, JSON.stringify(res, null, 1));
  console.log('done', job.name, ((Date.now() - t0) / 1000).toFixed(0) + 's', bill, fs.readdirSync(dir).filter(f => f !== 'result.json').join(' '));
}
const list = jobs.filter(j => !only || only.has(j.name));
const N = 6; let i = 0;
await Promise.all(Array.from({ length: N }, async () => { while (i < list.length) await run(list[i++]); }));
