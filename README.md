# Broodfall

A top-down horror dungeon crawl in a single HTML file.

A lone marine with a rifle and a chest lamp goes down into an endless web of tunnels and chambers that runs through five very different zones. Most of it is empty; some of it is not, and now and then a pack comes hunting. Left alone, it plays itself; take over at any time. It runs on a phone too. You cannot lose: when she goes down the cave falls dark, a spotlight finds her, a carton of fries comes down the beam, and she gets up and carries on.

**[Play it in your browser](https://kevintngo.github.io/broodfell/)**

![The hive lord comes at her as a strike from orbit is called down on it](media/hive-lord.jpg)

The pictures on this page, except the last, are stills from the game's trailer: they were shot inside the game with a film camera, and the fights were staged for it. The last one is the game as you play it.

## What is in it

- **Five zones, each with its own floor, light, growths and creatures:** Ashfall Wastes, Spore Hollow, Glass Rift, The Brood and Rimefield. The caves go on in every direction and are different for every seed.
- **Ten kinds of creature and a hive lord.** Skitters and brutes in the ash, ticks and bloats in the marsh, shardbacks and stalkers in the rift, rippers and matrons in the hive, mites and leapers on the ice.
  - brutes wind up and charge; bloats walk up to you and burst; stalkers hang back and shoot
  - matrons give birth to rippers and throw out six more when they die; leapers jump at where you are going to be
  - the hive lord charges, strikes twice with a claw, slams the floor and calls its brood
- **A rifle and fifteen upgrades**, picked from three cards each time you gain a rank: faster fire, heavier rounds, split and piercing shots, incendiary rounds, a grenade launcher, lightning that leaps between bodies, a strike from orbit, a shock nova, a bigger magazine, plating, repair, speed, a magnet for biomass and a targeting suite.
- **Blasts that break the floor.** An explosion cracks the ground and the cracks stay, heaves slabs of that zone's own floor up round the hole, throws rock and dirt that fall back and lie there, and drives dust out along the ground.
- **Creatures that come apart.** Each one is cut into parts along its bones; the parts fly, bounce, roll, get kicked and are thrown again by the next blast. Nothing bleeds red: sulphur yellow in the ash, green in the marsh, violet in the rift, teal in the hive, blue on the ice.
- **A whole swarm with real skeletal animation.** Each creature's clips are baked into a texture at load, so hundreds can walk, attack and die as instances, and their feet stay planted because the walk cycle advances with the distance covered.
- **An autopilot.** It plays from the moment the page loads and hands over on your first key or click. Nine seconds without input and it takes over again.
- **Sound and a score**, which start on your first key, click or touch.

<p>
  <img src="media/marsh.jpg" width="49%" alt="Spore Hollow, the glowing marsh, from the side">
  <img src="media/into-the-caps.jpg" width="49%" alt="Walking in under the caps">
</p>
<p>
  <img src="media/glass-rift.jpg" width="49%" alt="Glass Rift: shardbacks waking in the torchlight">
  <img src="media/rimefield.jpg" width="49%" alt="Rimefield, the frozen field">
</p>
<p>
  <img src="media/matron.jpg" width="32%" alt="A matron bursts and throws out her brood">
  <img src="media/brute.jpg" width="32%" alt="A brute charges into rifle fire">
  <img src="media/bloats.jpg" width="32%" alt="Bloats bursting in the marsh">
</p>
<p>
  <img src="media/arc-coil.jpg" width="32%" alt="The arc coil: lightning leaping through a pack">
  <img src="media/grenades.jpg" width="32%" alt="Grenades breaking the floor of the rift">
  <img src="media/it-strikes.jpg" width="32%" alt="The hive lord strikes">
</p>

![The hive lord burning from inside, the floor broken all round it](media/coming-apart.jpg)

![The game as you play it: the view from above, the health globe, the abilities and the map](media/gameplay.jpg)

## Controls

The game needs no input. Your first key or click puts you in charge.

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` or arrow keys | Run; she faces the way she runs |
| Mouse | Aim |
| Hold left click | Fire: she turns to the pointer and moves slowly while she shoots |
| `R` | Reload |
| `Space` | Dash |
| Right click | Lob a grenade where you point (once you have the Frag Launcher) |
| `Q` | Shock nova (once found) |
| `E` | Strike from orbit at the pointer (once found) |
| `1` `2` `3` | Pick an upgrade card |
| Gamepad | Left stick runs, right stick aims, right trigger fires, A dashes, X, Y and B pick a card |

The button at the top left turns the sound off and on.

### On a phone or tablet

| Touch | Action |
| --- | --- |
| Left thumb | Run. The stick appears wherever your thumb lands on the left half of the screen |
| Right thumb | Turn and aim; push it further out to fire. Aimed near a creature, it locks on |
| Round buttons | Dash, reload and the abilities once found |
| Tap a card | Pick an upgrade |

## Running it yourself

Open `index.html` in a browser. Nothing else is needed: every model, texture, sound and the typeface are inside that one file.

## How it was made

1. **Concepts** with GPT Image 2.6 Sunburst on fal (`openai/gpt-image-2.6/sunburst/text-to-image`): the marine and her rifle, eleven creatures, twelve props, five zone paintings and ten ground textures. Those intermediates (`gen/`, about 2 GB) are not in this repository; `assets/` holds the packed results the game uses.
2. **3D models** from those concepts with Meshy T2.5 on fal (`meshy/t2.5/image-to-3d`).
3. **Rigs and animation:** the marine with `meshy/rigging/multi-animation` (idle, walk, run, a backward and two sideways walks, and a death); every creature with `hyper3d/rigging` and its stock walk, attack and death clips.
4. **Sound:** effects, zone ambiences and the score with ElevenLabs (`tools/sounds.mjs`). The creatures' shrieks, roars and death squeals were made but are left out of the game. The rifle shot is a real recording instead: "An automatic rifle being shot once // punchy sounding" by serøutōnin--deprivəd, Freesound sound 855654, CC0 (public domain, no credit required). It is the site's MP3 preview, cut to 0.45 s with a fade (`assets/snd_shot_a|b|c.mp3`).
5. **Interface art:** icons and the metal frames with the same image model (`tools/mkicons.mjs`, `tools/hudart.json`); the typeface is Rajdhani (SIL Open Font Licence), embedded.
6. **The game** is three.js. The caves come from one small noise function shared by the game logic and the ground shader. At load each creature's clips are baked into a texture so the whole swarm can play real skeletal animation as instances; walk cycles advance with distance covered so feet stay planted. Bodies are cut into parts along their bones and thrown as rigid bodies.

## The marine

She has one facing angle (`pl.aim` in `src/state.js`). Her body, her rifle, her torch and her shots all use it, and it turns at a limited rate, so no part of her can turn against another.

- `src/player.js` reads what is wanted (a person's keys, mouse, gamepad or thumbs, or the autopilot), moves her, turns the one angle, then fires, reloads and picks things up.
- `src/hero.js` poses the body from her position, that angle and her ground velocity. Running free, the legs are a walk or a run by speed; aiming, they step forward, backward or sideways under her. Aiming, the rifle is level along the facing angle with its stock on the front of the right shoulder and the chest turned side-on behind it; otherwise it is carried across the chest, fixed to the chest, and the torso moves with the run. The torch is the lamp on the chest.
- **The hands.** The model has no finger bones and its hands were made open, so the grip is made in two steps (`hero.js`, "hands"). Once, at load, each hand's fingers are bent round a bar as thick as the grip it holds and the thumb is laid along the top of the fist: that is done to the mesh itself. Then every frame each hand is turned thumb-up along its grip and the wrist is put where the bar in the fist and the grip are the same thing: right hand on the rear grip, left on the front one. The grips were measured off the rifle model (`tune.hands`).
- **Nothing passes through anything.** The marine's arms are short for the rifle the model came with: with its stock outside the chest, the left hand could not reach the front grip. So the rifle is shortened along its length only (`tune.squash`, to 0.61 m; it keeps its height and width), the aiming stance is side-on, and the carried rifle rides on the chest. Every number in `tune` was settled with `tools/cliptest.js`, which counts the vertices of the rifle inside the body, of the arms inside the rifle and of the arms inside the body, and how deep, in any pose and through a whole stride. Aiming, carrying at a run and a walk, reloading and firing all measure clean: nothing in the body, and the hands' skin within 8 mm of the grips' surface. Spent casings leave from the ejection port on the rifle's right side (`tune.port`) and are thrown to the right, away from the body.
- `src/pilot.js` is the autopilot: pick one goal, walk the shortest route to it, stop and shoot what it can see. A goal it cannot reach is dropped for good.
- `src/nav.js` is the walking-distance map both the autopilot and the creatures use, so creatures come round the rock instead of pressing into it.
- `src/arsenal.js` holds the weapons, upgrades and pickups.

## Build

Node is needed only to rebuild.

```
npm install
node tools/pack.mjs     # gen/ -> assets/ (shrinks models, textures, copies sounds; needs the intermediates, which are not here)
node build.mjs          # src/ + assets/ -> index.html   (add "dev" for a readable build)
```

`tools/fal.mjs <jobs.json>` runs fal jobs (`FAL_KEY` in the environment) and never repeats a job whose result is already in `gen/`. `tools/sounds.mjs` does the same for ElevenLabs (`ELEVENLABS_API_KEY`).

## Light and shadow

One pale key light, set low enough that every body, rock and growth throws a long shadow (a 4096 map on a desktop, 2048 on a phone), over a weak fill. Under each body there is also a soft contact shadow (`shade()` in `src/fx.js`). Dust and smoke are lit to match the floor. There are no footprints, no beam drawn for the torch, and no lines for rounds in flight: a shot is its muzzle flash and its hit.

## Blasts, broken ground and blood

- An explosion (`explosion()` in `src/fx.js`) is a two-frame flash, a fireball that rolls up into dark smoke, sparks, and then the floor: `groundBreak()` cracks it (the cracks stay about 45 seconds), heaves slabs of the zone's own floor up round the hole, throws dirt and rock that fall back and lie there, and drives dust out along the ground. Grenades, the lance, bursting bloats and pods, a brute's or the lord's slam, a leaper's landing and the nova all break the floor; the lord's tread cracks it.
- Nothing bleeds red (`ET` in `src/enemies.js`): ash things run sulphur yellow, the marsh green, the rift violet, the hive and its lord teal, the ice blue.
- The hive lord does not stand over the marine: in reach it strikes twice with a claw and then slams, with a third of a second between. Gunfire only pushes a heavy creature back slower than it walks, so sustained fire slows a brute, a matron or the lord but never holds it off.

## Test hooks

`?seed=7` fixes the world. `?parade=move` (or `attack`, `death`) lines every creature up playing that clip. `?viewer=0` shows the raw models; `?viewer=3` shows the marine alone (`aim`, `vx`, `vz`, `reload`, `dead`, `pitch`, `dist` in the address); in its console, `eval(await (await fetch('/tools/cliptest.js')).text())` loads the overlap test (`clip()`, `clipRun()`, `score()`; use `aim=0`). In the console, `__bf.sim(60)` runs the game forward a minute without drawing, `__bf.hold = true` freezes it, and `__bf.turn` counts how much she has turned. `node build.mjs dev test.html` writes a try-out build beside the real one.

## Credits

- [three.js](https://threejs.org) (MIT licence) draws it.
- The typeface is Rajdhani, by Indian Type Foundry (SIL Open Font Licence 1.1), embedded in the page.
- The rifle shot is "An automatic rifle being shot once // punchy sounding" by serøutōnin--deprivəd, Freesound sound 855654, released CC0.
- Concepts, models, rigs, interface art and the other sounds were made with the generators named under "How it was made".
