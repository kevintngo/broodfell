import fs from 'node:fs';
const EP = 'openai/gpt-image-2.6/sunburst/text-to-image';
const prop = d => `Single environment prop model render for a dark sci-fi horror top-down action game: ${d}. Three-quarter view from slightly above, the whole object standing on its own with its base flat, nothing else in the picture. Stylized-realistic chunky readable shapes, gritty and weathered. High-end game environment art, matte PBR materials, sharp detail. Flat even neutral studio lighting from all sides, no cast shadows, no dramatic lighting, no ground plane. Transparent background. Whole object in frame, centered.`;
const P = {
  ash_wreck: 'a burnt-out wrecked colony prefab cargo module, a dented off-white and rust metal container building with worn orange stripes, torn open on one side, scorched black around the tear, with a small red emergency light above the door',
  ash_tree: 'a charred dead tree, short and gnarled, with a thick black burnt trunk and a few stubby twisted bare branches, glowing orange ember cracks in the bark',
  ash_rock: 'a jagged outcrop of black basalt rock columns with glowing orange lava seams running through it',
  fungal_shroom: 'a giant alien mushroom with a thick pale twisted stalk and a wide drooping cap that glows bioluminescent teal-green on the underside, hanging tendrils under the cap and a root-like base',
  fungal_pods: 'a cluster of three large alien spore pods wrapped in dark vines and roots, translucent yellow-green and glowing from inside, with small teal mushrooms around the base',
  crystal_cluster: 'a towering cluster of sharp violet and magenta crystals growing from a base of dark obsidian rock, glowing from within',
  crystal_shard: 'a broken slab of black obsidian rock jutting up at an angle, glossy with sharp fractured edges and thin glowing magenta crystal veins',
  hive_rib: 'three giant curved alien bone ribs arching up out of a mound of dark red flesh and sinew, pitted ivory bone with strands of slime',
  hive_eggs: 'a cluster of large alien egg sacs, translucent amber-yellow and glowing from inside with dark embryo shapes, held in dark red fleshy sinew and veins',
  frost_container: 'a wrecked industrial cargo container half buried in a mound of snow and ice, dark red and grey metal with white stencil markings, covered in frost and hanging icicles, with a small red warning light',
  frost_spikes: 'a cluster of tall jagged ice spikes rising from a mound of snow, pale blue translucent ice with a cyan glow in the core',
  dropship: 'a crashed military dropship wreck lying on its belly, a stubby gunmetal and dark teal hull with worn orange hazard stripes, one broken wing, an open rear ramp, twin engine pods, scorched and dented',
};
const jobs = Object.entries(P).map(([k, d]) => ({ name: 'cp_' + k, endpoint: EP, input: { prompt: prop(d), image_size: 'square_hd', quality: 'high', background: 'transparent', output_format: 'png', num_images: 1 } }));
fs.writeFileSync('tools/props.json', JSON.stringify(jobs, null, 1)); console.log(jobs.length);
