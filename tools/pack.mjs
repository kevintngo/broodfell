// Turns the raw fal results in gen/ into small game files in assets/.
//   node tools/pack.mjs            (everything that exists)
//   node tools/pack.mjs marine     (just the named ones)
import fs from 'node:fs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress, simplify, weld, quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const only = process.argv.slice(2);
const want = n => !only.length || only.includes(n);
fs.mkdirSync('assets', { recursive: true });

// name -> [source folder, max triangles, base colour px, normal px]
const STATIC = {
  ash_skitter: ['t_skitter_meshy', 3600, 1024, 512], ash_brute: ['m_ash_brute', 6000, 1024, 512],
  fungal_tick: ['m_fungal_tick', 3600, 1024, 512], fungal_bloat: ['m_fungal_bloat', 4500, 1024, 512],
  crystal_shardback: ['m_crystal_shardback', 3600, 1024, 512], crystal_stalker: ['m_crystal_stalker', 4500, 1024, 512],
  hive_ripper: ['m_hive_ripper', 3600, 1024, 512], hive_matron: ['m_hive_matron', 6000, 1024, 512],
  frost_mite: ['m_frost_mite', 3600, 1024, 512], frost_leaper: ['m_frost_leaper', 4500, 1024, 512],
  boss_harbinger: ['m_boss_harbinger', 12000, 1024, 1024],
  p_ash_wreck: ['mp_ash_wreck', 6000, 1024, 512], p_ash_tree: ['mp_ash_tree', 4000, 512, 512],
  p_fungal_shroom: ['mp_fungal_shroom', 5000, 1024, 512], p_fungal_pods: ['mp_fungal_pods', 4500, 1024, 512],
  p_crystal_cluster: ['mp_crystal_cluster', 4500, 1024, 512], p_hive_rib: ['mp_hive_rib', 4500, 1024, 512],
  p_hive_eggs: ['mp_hive_eggs', 4500, 1024, 512], p_frost_container: ['mp_frost_container', 5000, 1024, 512],
  p_frost_spikes: ['mp_frost_spikes', 4000, 512, 512], p_ash_rock: ['mp_ash_rock', 4000, 1024, 512], p_crystal_shard: ['mp_crystal_shard', 3500, 512, 512], p_dropship: ['mp_dropship', 10000, 1024, 1024],
};

async function shrinkTextures(doc, basePx, nrmPx, dropMR = false) {
  for (const mat of doc.getRoot().listMaterials()) {
    if (dropMR) { mat.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setRoughnessFactor(0.72).setMetallicFactor(0.05); }
    const slots = [[mat.getBaseColorTexture(), basePx, 80], [mat.getNormalTexture(), nrmPx, 78], [mat.getMetallicRoughnessTexture(), 512, 72], [mat.getEmissiveTexture(), 512, 80], [mat.getOcclusionTexture(), 512, 80]];
    const seen = new Set();
    for (const [tex, px, q] of slots) {
      if (!tex || seen.has(tex)) continue; seen.add(tex);
      const out = await sharp(Buffer.from(tex.getImage())).resize(px, px, { fit: 'fill' }).webp({ quality: q, effort: 5 }).toBuffer();
      tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
    }
  }
  doc.createExtension(ALL_EXTENSIONS.find(e => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
}
const tris = doc => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3; return t; };

for (const [name, [src, maxTris, bpx, npx]] of Object.entries(STATIC)) {
  const f = `gen/${src}/model_glb.glb`;
  if (!want(name) || !fs.existsSync(f) || fs.existsSync(`gen/rg_${name}/rigged_character_glb.glb`)) continue;
  const doc = await io.read(f);
  const before = tris(doc);
  if (before > maxTris * 1.08) {
    await MeshoptSimplifier.ready;
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: maxTris / before, error: 0.02 }));
  }
  await shrinkTextures(doc, Math.min(bpx, name === 'p_dropship' ? 1024 : 768), 512);
  await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  await io.write(`assets/${name}.glb`, doc);
  console.log(name, before, '->', tris(doc), 'tris', (fs.statSync(`assets/${name}.glb`).size / 1024 | 0) + ' KB');
}

// Rigged creatures: skinned mesh plus named clips, merged into one file (replaces the static one).
// clip ids come from fal's hyper3d/rigging stock list; names are what the game asks for.
const RIGS = {
  ash_skitter: { src: 'rg_ash_skitter', clips: { canine_000002: 'move', canine_000011: 'attack', canine_000018: 'death' } },
  hive_ripper: { src: 'rg_hive_ripper', clips: { canine_000033: 'move', canine_000012: 'attack', canine_000016: 'death' } },
  frost_leaper: { src: 'rg_frost_leaper', clips: { canine_000005: 'move', canine_000011: 'attack', canine_000018: 'death', canine_000020: 'leap' } },
  ash_brute: { src: 'rg_ash_brute', clips: { heavyhooved_000013: 'move', heavyhooved_000021: 'charge', heavyhooved_000019: 'attack', heavyhooved_000020: 'death' } },
  hive_matron: { src: 'rg_hive_matron', clips: { heavyhooved_000017: 'move', heavyhooved_000025: 'attack', heavyhooved_000020: 'death' } },
  fungal_bloat: { src: 'rg_fungal_bloat', clips: { heavyhooved_000018: 'move', heavyhooved_000025: 'attack', heavyhooved_000020: 'death' } },
  crystal_shardback: { src: 'rg_crystal_shardback', clips: { lizard_000002: 'move', lizard_000004: 'attack', lizard_000005: 'death' } },
  crystal_stalker: { src: 'rg_crystal_stalker', clips: { leanhooved_000013: 'move', leanhooved_000002: 'attack', heavyhooved_000020: 'death' } },
  fungal_tick: { src: 'rg_fungal_tick', clips: { rodentia_000002: 'move', rodentia_000015: 'attack', rodentia_000020: 'death' } },
  frost_mite: { src: 'rg_frost_mite', clips: { rodentia_000016: 'move', rodentia_000015: 'attack', rodentia_000010: 'death' } },
  boss_harbinger: { src: 'rg_boss_harbinger', clips: { heavyhooved_000013: 'move', heavyhooved_000021: 'charge', heavyhooved_000019: 'attack', heavyhooved_000025: 'roar', heavyhooved_000020: 'death' } },
};
for (const [name, R] of Object.entries(RIGS)) {
  const dir = `gen/${R.src}`;
  if (!want(name) || !fs.existsSync(`${dir}/rigged_character_glb.glb`)) continue;
  const res = JSON.parse(fs.readFileSync(`${dir}/result.json`, 'utf8'));
  const doc = await io.read(`${dir}/rigged_character_glb.glb`);
  const root = doc.getRoot(); const buf = root.listBuffers()[0];
  for (const a of root.listAnimations()) a.dispose();
  const byName = new Map(root.listNodes().map(n => [n.getName(), n]));
  for (let i = 0; i < res.animations.length; i++) {
    const clip = R.clips[res.animations[i].action_id]; if (!clip) continue;
    const d = await io.read(`${dir}/animations_${i}_animation_glb.glb`);
    for (const an of d.getRoot().listAnimations()) {
      const A = doc.createAnimation(clip);
      for (const ch of an.listChannels()) {
        const tn = byName.get(ch.getTargetNode().getName()); if (!tn) continue;
        const s = ch.getSampler(), o = s.getOutput();
        const inp = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(s.getInput().getArray())).setBuffer(buf);
        const out = doc.createAccessor().setType(o.getType()).setArray(new Float32Array(o.getArray())).setBuffer(buf);
        const S = doc.createAnimationSampler().setInput(inp).setOutput(out).setInterpolation(s.getInterpolation());
        A.addSampler(S).addChannel(doc.createAnimationChannel().setTargetNode(tn).setTargetPath(ch.getTargetPath()).setSampler(S));
      }
    }
  }
  const cfg = STATIC[name] || [0, 0, 1024, 512];
  await shrinkTextures(doc, name === 'boss_harbinger' ? 1024 : 768, 512, true);
  await doc.transform(dedup(), resample({ tolerance: 0.004 }), prune(), quantize({ pattern: /^(NORMAL|TEXCOORD|JOINTS|WEIGHTS)(_\d+)?$/, quantizeNormal: 8, quantizeTexcoord: 12, quantizeWeight: 8 }));
  await io.write(`assets/${name}.glb`, doc);
  console.log('rigged', name, tris(doc), 'tris', root.listAnimations().map(a => a.getName()).join(','), (fs.statSync(`assets/${name}.glb`).size / 1024 | 0) + ' KB');
}

// The marine: one rigged mesh plus every clip, merged into one file, and his rifle beside it.
if (want('hero') && fs.existsSync('gen/r_scout/rigged_character_glb.glb')) {
  const NAMES = { 0: 'idle', 654: 'charge', 673: 'spare', 658: 'sprint', 616: 'creep', 617: 'left', 618: 'right', 686: 'back', 183: 'death' };
  const KEEP = new Set(['idle', 'back', 'left', 'right', 'death']);          // the two charge clips and the creep are not used
  const res = JSON.parse(fs.readFileSync('gen/r_scout/result.json', 'utf8'));
  const doc = await io.read('gen/r_scout/rigged_character_glb.glb');
  const root = doc.getRoot(); const buf = root.listBuffers()[0];
  for (const a of root.listAnimations()) a.dispose();
  const byName = new Map(root.listNodes().map(n => [n.getName(), n]));
  const add = async (file, clip) => {
    const d = await io.read(file);
    for (const an of d.getRoot().listAnimations()) {
      const A = doc.createAnimation(clip);
      for (const ch of an.listChannels()) {
        const tn = byName.get(ch.getTargetNode().getName()); if (!tn) continue;
        const s = ch.getSampler();
        const inp = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(s.getInput().getArray())).setBuffer(buf);
        const o = s.getOutput();
        const out = doc.createAccessor().setType(o.getType()).setArray(new Float32Array(o.getArray())).setBuffer(buf);
        const S = doc.createAnimationSampler().setInput(inp).setOutput(out).setInterpolation(s.getInterpolation());
        A.addSampler(S).addChannel(doc.createAnimationChannel().setTargetNode(tn).setTargetPath(ch.getTargetPath()).setSampler(S));
      }
    }
  };
  const all = process.env.HERO_ALL;
  for (let i = 0; i < res.animations.length; i++) { const n = NAMES[res.animations[i].action_id] || 'a' + i; if (all || KEEP.has(n)) await add(`gen/r_scout/animations_${i}_animation_glb.glb`, n); }
  await add('gen/r_scout/basic_animations_running_glb.glb', 'run'); await add('gen/r_scout/basic_animations_walking_glb.glb', 'walk');
  await shrinkTextures(doc, 1024, 768);
  await doc.transform(dedup(), resample({ tolerance: 0.002 }), prune(), quantize({ pattern: /^(NORMAL|TEXCOORD|JOINTS|WEIGHTS)(_\d+)?$/, quantizeNormal: 8, quantizeTexcoord: 12, quantizeWeight: 8 }));
  await io.write('assets/hero.glb', doc);
  console.log('hero', tris(doc), 'tris', root.listAnimations().map(a => a.getName()).join(','), (fs.statSync('assets/hero.glb').size / 1024 | 0) + ' KB');
  console.log(' bones:', root.listSkins()[0].listJoints().map(j => j.getName()).join(' '));
}
if (want('rifle') && fs.existsSync('gen/m_rifle/model_glb.glb')) {
  const doc = await io.read('gen/m_rifle/model_glb.glb');
  await shrinkTextures(doc, 768, 512);
  await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  await io.write('assets/rifle.glb', doc);
  console.log('rifle', tris(doc), 'tris', (fs.statSync('assets/rifle.glb').size / 1024 | 0) + ' KB');
}


// Ground textures: 1024 JPEG, as they came.
for (const z of ['ash', 'fungal', 'crystal', 'hive', 'frost']) for (const v of ['a', 'b']) {
  const f = `gen/g_${z}_${v}/images_0.jpg`, n = `g_${z}_${v}`;
  if (!want(n) || !fs.existsSync(f)) continue;
  await sharp(f).resize(1024, 1024).jpeg({ quality: 74, mozjpeg: true }).toFile(`assets/${n}.jpg`);
}
// Sounds made by tools/sounds.mjs.
// (the creatures' shrieks, roars and death squeals were made but are not used: they are left out of the game)
const MUTE = /^(screech_|roar|die_)/;
if (fs.existsSync('gen/audio')) for (const f of fs.readdirSync('gen/audio')) if (f.endsWith('.mp3') && !MUTE.test(f) && want(f.replace('.mp3', ''))) fs.copyFileSync('gen/audio/' + f, 'assets/snd_' + f);
console.log('assets:', (fs.readdirSync('assets').reduce((s, f) => s + fs.statSync('assets/' + f).size, 0) / 1048576).toFixed(2), 'MB');

// HUD icons made by tools/icons.mjs live in assets/ic_*.webp.
