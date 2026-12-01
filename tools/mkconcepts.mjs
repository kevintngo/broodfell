// Writes tools/concepts.json: every sunburst concept job (characters, zones, ground).
import fs from 'node:fs';
const EP = 'openai/gpt-image-2.6/sunburst/text-to-image';
const jobs = JSON.parse(fs.readFileSync('tools/concepts.json', 'utf8')).filter(() => false)   // the marine and his rifle have their own job list, tools/marine.json;
const creature = d => `Single alien creature model render for a dark sci-fi horror top-down action game: ${d}. Three-quarter front view from slightly above, neutral standing pose with every leg planted on the ground and spread apart so each limb is clearly separated from the body, mouth slightly open. Stylized chunky readable proportions with exaggerated claws and head, gritty and menacing, not cute. High-end game creature art, matte PBR materials, sharp detail. Flat even neutral studio lighting from all sides, no cast shadows, no dramatic lighting, no ground. Transparent background. Whole creature in frame, centered.`;
const C = {
  ash_skitter: 'a wolf-sized four-legged predator, low-slung and lean, with an eyeless wedge-shaped skull and a split lower jaw full of needle teeth, charcoal-black cracked volcanic carapace with glowing orange ember cracks, a row of short glowing dorsal spines, hooked sickle talons on the front feet and a whip-thin tail',
  ash_brute: 'a hulking gorilla-shaped knuckle-walking brute with massive forearms and a small sunken head between armored shoulders, its body made of dark basalt rock plates with a molten glowing orange core showing in its chest and between the plates, heavy rock-slab fists',
  fungal_tick: 'a dog-sized six-legged tick-like crawler with thin jointed dark-green chitin legs, a small head with mandibles, and a big bulbous translucent teal spore sac glowing on its back surrounded by smaller glowing pustules',
  fungal_bloat: 'a bloated walking sack of pale grey-green fungal flesh on four short stumpy legs, its swollen belly covered in glowing toxic-green pustules and small mushroom caps, a tiny round toothed lamprey mouth at the front, sagging skin folds',
  crystal_shardback: 'a compact armadillo-like four-legged crawler with dark indigo stone skin and a dense crest of sharp violet and magenta glowing crystal shards growing from its back, a blunt armored head with one glowing magenta eye slit, short clawed legs',
  crystal_stalker: 'a tall thin stalker on four very long stilt-like crystalline legs, with a small dark indigo body and a long forward-pointing head shaped like a faceted magenta crystal lance that glows from within, spindly and elegant',
  hive_ripper: 'a lean sprinting predator on four legs that looks skinless, raw red muscle with pale bone plates, an oversized jaw with long tusk-like fangs, long hooked bone talons on the forelimbs, exposed rib ridges along the flanks and a short bony tail',
  hive_matron: 'a huge bloated brood-mother beast crawling on six thick legs, dark crimson fleshy hide with bone ridges, a wide armored head plate with many small eyes, and a swollen back covered in clusters of pale translucent glowing-yellow egg sacs',
  frost_mite: 'a dog-sized pale blue-white crawler with a rounded body covered in sharp ice spikes and frosty fur, six short pointed legs, a small dark face with two glowing cyan eyes and little pincers',
  frost_leaper: 'a gaunt pale wolf-like leaper with very long hind legs coiled to jump, frost-white hide over dark blue skin, icicle fangs, long ice-blade claws, glowing cyan eyes and a mane of jagged ice shards',
  boss_harbinger: 'a towering alien hive-lord, a massive hunched monstrosity standing on four heavy legs with two huge raised scythe-bladed arms, thick black chitin armor plates edged in bone, a crowned horned head with a glowing vertical red maw, and glowing red vents along its back',
};
for (const [k, d] of Object.entries(C)) jobs.push({ name: 'c_' + k, endpoint: EP, input: { prompt: creature(d), image_size: 'square_hd', quality: 'high', background: 'transparent', output_format: 'png', num_images: 1 } });
const zone = (d, l) => `Gameplay concept art for a dark sci-fi horror top-down action game, seen from a high three-quarter camera angle of about 55 degrees, like a real-time strategy game. A lone chunky armored space marine in gunmetal and dark teal armor with an amber visor fires a rifle with a bright muzzle flash at a swarm of alien creatures charging him, in ${d}. A very dark scene lit mainly by the marine's flashlight cone, the muzzle flash and ${l}, with long hard shadows, volumetric fog and glowing particles in the air. Stylized-realistic 3D game art, AAA quality, highly detailed, cinematic colour grading.`;
const Z = {
  ash: ['a scorched volcanic wasteland of black basalt and grey ash, with glowing orange lava cracks in the ground, burnt-out colony prefab wreckage, charred dead trees and smoking vents', 'the lava cracks and drifting embers'],
  fungal: ['a damp alien fungal swamp of black mud and shallow reflective puddles, with giant bioluminescent teal and green mushrooms, glowing spore pods and hanging tendrils', 'the mushroom glow and drifting glowing spores'],
  crystal: ['a cold desert of dark indigo sand and shattered obsidian, with towering clusters of violet and magenta glowing crystals and floating crystal shards', 'the crystal glow and thin cold mist'],
  hive: ['the inside of an alien hive, with a floor of wet dark-red organic flesh and sinew, pulsing glowing-yellow egg sacs, giant bone ribs arching from the ground and strands of slime', 'the egg sacs and dull red glowing veins'],
  frost: ['a frozen graveyard of pale blue ice and windblown snow, with jagged ice spikes, wrecked machinery and cargo containers half buried in frost, and cold cyan glowing cracks in the ice', 'the cyan ice glow and falling snow'],
};
for (const [k, [d, l]] of Object.entries(Z)) jobs.push({ name: 'z_' + k, endpoint: EP, input: { prompt: zone(d, l), image_size: 'landscape_16_9', quality: 'high', output_format: 'jpeg', num_images: 1 } });
const ground = d => `Seamless tileable top-down orthographic ground texture for a video game, photographed straight down, perfectly flat even lighting, no shadows, no perspective, no horizon, no objects, the same level of detail across the whole image, edges wrap seamlessly: ${d}. Dark values, PBR albedo map, highly detailed game texture.`;
const G = {
  ash_a: 'cracked black basalt rock and grey volcanic ash with thin glowing orange lava veins running through the cracks',
  ash_b: 'fine grey volcanic ash and cinders with scattered small black pumice stones and charred debris',
  fungal_a: 'wet black swamp mud with dark green moss, tangled roots, tiny teal bioluminescent fungus spots and small shallow puddles',
  fungal_b: 'a dense carpet of dark teal and deep green alien lichen and tiny mushrooms over black soil',
  crystal_a: 'dark indigo-blue coarse sand with scattered shards of black obsidian glass and small flecks of violet crystal',
  crystal_b: 'cracked plates of black obsidian with thin glowing magenta crystal veins in the cracks',
  hive_a: 'wet dark crimson organic alien flesh with ropey sinew, bulging veins and stretched membrane, glistening',
  hive_b: 'dark purple-red chitinous hive creep, a honeycomb of fleshy pores and ridges with slime',
  frost_a: 'pale blue cracked glacier ice with patches of windblown snow and frost, and a faint cyan glow inside the deeper cracks',
  frost_b: 'compacted wind-rippled snow with frost crystals and a few dark frozen stones',
};
for (const [k, d] of Object.entries(G)) jobs.push({ name: 'g_' + k, endpoint: EP, input: { prompt: ground(d), image_size: 'square_hd', quality: 'high', output_format: 'jpeg', num_images: 1 } });
fs.writeFileSync('tools/concepts.json', JSON.stringify(jobs, null, 1));
console.log(jobs.length, 'jobs');
