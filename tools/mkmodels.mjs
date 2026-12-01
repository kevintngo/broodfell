// Writes tools/models.json: image-to-3D jobs (Meshy T2.5) for every creature and prop concept that exists.
import fs from 'node:fs';
const url = n => { try { return JSON.parse(fs.readFileSync(`gen/${n}/result.json`, 'utf8')).images[0].url; } catch { return null; } };
const C = { ash_brute: 6000, fungal_tick: 3500, fungal_bloat: 4500, crystal_shardback: 3500, crystal_stalker: 4500, hive_ripper: 3500, hive_matron: 6000, frost_mite: 3500, frost_leaper: 4500, boss_harbinger: 12000 };
const P = { ash_wreck: 6000, ash_tree: 4000, ash_rock: 4000, crystal_shard: 3500, fungal_shroom: 5000, fungal_pods: 4500, crystal_cluster: 4500, hive_rib: 4500, hive_eggs: 4500, frost_container: 5000, frost_spikes: 4000, dropship: 10000 };
const jobs = [];
for (const [k, n] of Object.entries(C)) { const u = url('c_' + k); if (u) jobs.push({ name: 'm_' + k, endpoint: 'meshy/t2.5/image-to-3d', input: { image_url: u, target_polycount: n, should_texture: true, enable_pbr: true } }); }
for (const [k, n] of Object.entries(P)) { const u = url('cp_' + k); if (u) jobs.push({ name: 'mp_' + k, endpoint: 'meshy/t2.5/image-to-3d', input: { image_url: u, target_polycount: n, should_texture: true, enable_pbr: true } }); }
fs.writeFileSync('tools/models.json', JSON.stringify(jobs, null, 1)); console.log(jobs.map(j => j.name).join(' '));
