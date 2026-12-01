// Lists Hyper3D's stock animation presets (free lookup endpoint).
const key = process.env.FAL_KEY;
const r = await fetch('https://fal.run/hyper3d/rigging/animations', { method: 'POST', headers: { Authorization: 'Key ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(JSON.parse(process.argv[2] || '{}')) });
const j = await r.json(); console.log(r.status, [...r.headers].filter(([k]) => /bill/i.test(k)).join(' '));
const list = j.animations || j.items || j.data || j;
if (Array.isArray(list)) for (const a of list) console.log(JSON.stringify(a).slice(0, 260)); else console.log(JSON.stringify(j).slice(0, 3000));
