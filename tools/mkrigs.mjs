// Writes tools/rigs.json: one hyper3d/rigging job per creature, asking for the clips pack.mjs names.
import fs from 'node:fs';
const src = fs.readFileSync('tools/pack.mjs', 'utf8');
const block = src.slice(src.indexOf('const RIGS = {'), src.indexOf('};', src.indexOf('const RIGS = {')) + 2);
const RIGS = new Function(block + ' return RIGS;')();
const J = n => JSON.parse(fs.readFileSync(`gen/${n}/result.json`, 'utf8'));
const jobs = [];
for (const [name, R] of Object.entries(RIGS)) {
  if (name === 'ash_skitter') continue;
  const m = J('m_' + name).model_glb.url, img = J('c_' + name).images[0].url;
  jobs.push({ name: R.src, endpoint: 'hyper3d/rigging', input: { model_url: m, image_url: img, geometry_file_format: 'glb', bone_template: 'quadruped', skinning_method: 'shell', in_place: true, animation_presets: Object.keys(R.clips) } });
}
fs.writeFileSync('tools/rigs.json', JSON.stringify(jobs, null, 1)); console.log(jobs.length, 'rig jobs');
