// Writes tools/icons.json: one square HUD icon per upgrade and pickup (GPT Image 2.6 Sunburst on fal).
import fs from 'node:fs';
const EP = 'openai/gpt-image-2.6/sunburst/text-to-image';
const icon = (subject, glow) => `Square video game skill icon for the interface of a premium dark sci-fi action RPG: ${subject}. Painted with bold simple shapes and strong rim light, glowing ${glow} against a near-black background, inside a thin bevelled gunmetal square frame. Centred, one clear silhouette, highly readable at very small size. No text, no letters, no numbers.`;
const I = {
  rapid: ['a spinning metal turbine ring with three fast-forward chevrons across it and speed streaks', 'hot amber'],
  caliber: ['one large armour-piercing bullet standing upright', 'hot amber'],
  split: ['three bullets fanning out from a single muzzle', 'hot amber'],
  pierce: ['a bullet punching straight through two steel plates', 'hot amber'],
  incend: ['a bullet wreathed in fire', 'orange flame'],
  frag: ['a fragmentation grenade bursting into shards', 'orange'],
  arc: ['a tesla coil throwing forked lightning', 'electric blue'],
  lance: ['a beam of light striking straight down from orbit onto the ground', 'white-blue'],
  nova: ['a circular shockwave ring expanding from a bright centre', 'electric blue'],
  plating: ['layered armour plates forming a shield', 'pale green'],
  repair: ['a cross made of tiny repair particles mending a cracked plate', 'pale green'],
  servo: ['an armoured boot with speed thrusters firing', 'pale green'],
  magnet: ['a horseshoe magnet pulling in glowing shards', 'cyan'],
  crit: ['a targeting reticle locked on a bright centre point', 'red-orange'],
  dash: ['an armoured figure dashing sideways leaving a streak', 'cyan'],
  magazine: ['a long curved ammunition clip, seen side-on', 'hot amber'],
  cell: ['a crystalline energy core', 'cyan'],
  med: ['a medical gel canister marked with a cross', 'green'],
  over: ['an overcharged power cell crackling with energy', 'amber'],
  relic: ['a strange alien relic artefact', 'violet'],
};
fs.writeFileSync('tools/icons.json', JSON.stringify(Object.entries(I).map(([k, [s, g]]) => ({ name: 'i_' + k, endpoint: EP, input: { prompt: icon(s, g), image_size: 'square_hd', quality: 'medium', output_format: 'png', num_images: 1 } })), null, 1));
console.log(Object.keys(I).length, 'icons');
