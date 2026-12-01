// Generates the game's sound set with ElevenLabs: one-shot effects, looping zone ambiences and the score.
// Files land in gen/audio/; anything already there is skipped.   node tools/sounds.mjs [name,...]
import fs from 'node:fs';
const key = process.env.ELEVENLABS_API_KEY; if (!key) { console.error('ELEVENLABS_API_KEY missing'); process.exit(1); }
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
const H = { 'xi-api-key': key, 'content-type': 'application/json' };
// name: [seconds, prompt]
const FX = {
  shot_a: [0.6, 'Single heavy sci-fi assault rifle gunshot, punchy low thump with a sharp mechanical crack, very short tail, close and dry'],
  shot_b: [0.6, 'Single futuristic military rifle shot, deep percussive kick with a metallic snap, tight, dry, close'],
  shot_c: [0.6, 'Single heavy machine gun shot, hard-hitting bass punch and crisp transient, no echo'],
  launch: [0.8, 'Grenade launcher firing once, hollow tube thump with a heavy mechanical clunk'],
  hit_a: [0.5, 'Bullet hitting wet alien flesh, one short visceral squelch and thud'],
  hit_b: [0.5, 'Bullet tearing into a soft creature body, one wet meaty impact'],
  clang: [0.6, 'Bullet ricochet off rock and crystal, one sharp spark ping'],
  die_a: [0.9, 'Small alien insect creature death shriek, short high-pitched screech cut off by a wet crunch'],
  die_b: [0.9, 'Alien predator dying, short rasping squeal and gurgle'],
  die_c: [0.9, 'Small monster killed, shrill chittering scream ending abruptly with a splat'],
  die_big: [1.8, 'Huge alien beast dying, deep guttural bellow collapsing into a wet gurgle'],
  gore_a: [0.9, 'Creature body bursting apart, wet gore splatter, cracking bones, meaty chunks hitting the ground'],
  gore_b: [0.9, 'Flesh and carapace ripped apart, juicy splat and crunch'],
  plop: [0.5, 'A wet chunk of meat landing on rock, one soft heavy slap'],
  screech_a: [1.2, 'Alien creature attack screech, vicious hissing shriek'],
  screech_b: [1.2, 'Swarm creature cry, harsh chittering rattle and snarl'],
  roar: [3.0, 'Colossal alien monster roar, earth-shaking deep growl rising to a terrifying scream, cinematic'],
  burst: [1.3, 'Bloated creature exploding in a burst of acid, wet pop and sizzling splash'],
  spit: [0.7, 'Alien creature launching a crystal shard, sharp hiss and whoosh'],
  burrow: [1.0, 'A creature bursting up out of the ground, dirt and rock erupting'],
  slam: [1.0, 'Giant monster fist slamming the ground, deep impact thud with cracking rock'],
  boom_a: [2.2, 'Massive grenade explosion, deep bass punch, flying debris, short rumbling tail, cinematic'],
  boom_b: [2.2, 'Heavy fiery explosion, chest-thumping low boom with crackling fire and falling rubble'],
  charge: [1.5, 'Orbital energy weapon charging up, rising electric whine building to a peak'],
  lance: [3.2, 'Orbital beam strike from the sky hitting the ground, colossal energy blast, thunderous sub-bass boom and crackling aftermath'],
  zap: [0.7, 'Chain lightning arc, one sharp electric crack and sizzle'],
  nova: [1.5, 'Energy shockwave blast expanding outward, deep whoomp with electric crackle'],
  hurt: [0.6, 'Heavy armour plate struck by claws, hard metallic clang and scrape, one impact'],
  dead: [3.0, 'Powered armour suit failing, power-down whine, electrical sparks, a heavy body collapsing'],
  dash: [0.6, 'Quick thruster dash, one short jet whoosh'],
  level: [1.6, 'Sci-fi upgrade acquired sound, bright rising synth sting with a deep confirming hit, short'],
  pick: [0.5, 'One tiny crystalline pickup blip, soft glassy tick'],
  pickup: [1.0, 'Sci-fi power-up collected, shimmering energy swell'],
  banner: [2.8, 'Dark cinematic braam, low brass and sub-bass boom, ominous, one hit with a short tail'],
};
const BEDS = {
  amb_ash: 'Desolate volcanic wasteland ambience, low wind, distant lava rumble, faint crackling embers, no voices, no music',
  amb_fungal: 'Alien swamp at night ambience, slow dripping water, soft wet squelches, low humid drone, no voices, no music',
  amb_crystal: 'Cold alien desert ambience, thin whistling wind, faint glassy resonant shimmer, no voices, no music',
  amb_hive: 'Inside a living alien hive, slow wet organic pulsing, deep breathing membranes, distant gurgles, unsettling, no voices, no music',
  amb_frost: 'Frozen wasteland ambience, howling icy wind, creaking ice, no voices, no music',
};
const MUSIC = { music: [120000, 'Dark cinematic sci-fi horror underscore for a top-down action game. Brooding and epic but restrained: a deep pulsing analog synth bass, low sustained strings, slow brass swells, distant war drums and eerie metallic textures. Steady tension, around 90 BPM, in a minor key. Instrumental, no vocals and no lead melody, so it sits in the background under gunfire.'] };
const save = (n, buf) => { fs.writeFileSync(`gen/audio/${n}.mp3`, buf); console.log('done', n, (buf.length / 1024 | 0) + ' KB'); };
const todo = n => (!only || only.has(n)) && !fs.existsSync(`gen/audio/${n}.mp3`);
async function sound(n, secs, text, loop) {
  const r = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=' + (loop ? 'mp3_44100_96' : 'mp3_44100_128'), { method: 'POST', headers: H, body: JSON.stringify({ text, model_id: 'eleven_text_to_sound_v3', duration_seconds: secs, prompt_influence: 0.45, ...(loop ? { loop: true } : {}) }) });
  if (!r.ok) { console.log('FAIL', n, r.status, (await r.text()).slice(0, 300)); return; }
  save(n, Buffer.from(await r.arrayBuffer()));
}
const jobs = [];
for (const [n, [s, t]] of Object.entries(FX)) if (todo(n)) jobs.push(() => sound(n, s, t, false));
for (const [n, t] of Object.entries(BEDS)) if (todo(n)) jobs.push(() => sound(n, 12, t, true));
for (const [n, [ms, prompt]] of Object.entries(MUSIC)) if (todo(n)) jobs.push(async () => {
  const r = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_96', { method: 'POST', headers: H, body: JSON.stringify({ prompt, music_length_ms: ms, force_instrumental: true }) });
  if (!r.ok) { console.log('FAIL', n, r.status, (await r.text()).slice(0, 400)); return; }
  save(n, Buffer.from(await r.arrayBuffer()));
});
let i = 0; await Promise.all(Array.from({ length: 3 }, async () => { while (i < jobs.length) await jobs[i++](); }));
