# Chthonia

**Play:** https://draphael89.github.io/chthonia/ (the public build is step 2: the room and the
hero. The fight below is in this repository and not yet published.)

A browser action roguelite. You are one of the dead: you wait in the Bardo and walk down into
the lands of the dead of other peoples, starting with Mictlan. All art is painted in code, lit
by fires that cast shadows, and snapped to one palette. No sprite sheets, no build step.

**Status: step 3 of 5.** The game begins in the camp: you wake beside a fire on a terrace of
stone in the Bardo, where nothing is fought, and the way down is the stair to the south, across
the terrace below it and onto the stair at its edge (D-52, D-54; only the hearth's terrace is
painted). Below is one room (the near bank of Apanohuayan, the water passage) and a run
through it: you arrive at the west edge, the bank wakes when you reach the fire, twelve
waves of centipedes, owls and scorpions rise, and once the bank is quiet the dog on the far bank
comes to the water and you cross with it (D-51). Fall, or cross, and you wake beside the fire
again. Quick cuts chain into a chop or a
heavy; the dodge turns into a dash strike; every enemy attack is drawn on the ground in one
reserved colour before it lands. Tall stone is cover: it stops your blade and the scorpion's
sweep; the owl stoops over it. The art has not cleared its own bar: see D-16 and D-25 in
`docs/DECISIONS.md`.

## Run it

Needs Node 22 or later. No install.

```bash
node tools/serve.mjs
```

Then open http://127.0.0.1:5173/.

| Key | Does |
|---|---|
| WASD or arrows | move |
| Left click, J or X | cut. Three presses: cut, cut, chop. A click cuts toward where it was made |
| Right click, K or C | the heavy. It commits. Pressed during a cut, it comes out sooner. Ctrl+click is a right click |
| Space, L or Shift | dodge (13 ticks that cannot be hit). A cut as it lands: the dash strike |
| E or Enter | at the landing, once the bank is quiet and the dog waits at the water: cross with it, which ends the run. After the end, a click or J wakes you beside the fire in the camp |
| N | reduced motion: no shake, softer flashes, shorter holds |
| M, P, V | mute, pause, cycle debug views |

`?seed=7` fixes the camp, the room and the fight; `?start=road` skips the camp and gives the road
alone, a new descent on each press (what the tools use); `?calm=1` gives the room with nothing in it (the hero
beside the fire, no waves, the dog as it always was); `?arrival=78,148` moves where a descent begins;
`?paused=1` starts paused; `?motion=reduced`; `?fx=-shadows` switches an effect off (shadows,
ao, fill, spec, water, mist, glow, vignette, rim); `?res=480x270` tries the other frame. `?sword=0` draws the hero without the sword (for a cold read
of which way the figure faces); `?face=front` paints the side-on face the other way (D-45);
`?stride=side` runs the front and back views on the side view's legs, as before D-46. `?through=0` stops a telegraph showing through
whatever hides the hero (D-48). `?hud=0` hides the flames, the wave ticks and the reticle.

## Read first

- `docs/DESIGN.md`: the game on one page.
- `docs/LORE.md`: what the sources say about Mictlan, what the game uses, and what is ours.
- `docs/DECISIONS.md`: every decision, with the blind verdicts behind the look.
- `docs/FRAMEDATA.md`: every number of the fight (the hero's verbs, what each swing hits, how
  a hit is felt, the enemies, the waves), generated from `src/game/tuning.js` and
  `src/game/fight-tuning.js`.

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Twenty-one browser-free checks, each with a control that must fail, the hero's played through the fight itself, the mouse's through events made in Node and sent to the input, and through a whole clicked fight played twice. `arrival` and `crossing` hold the shape of a run: nothing rises at the arrival, the bank cannot be walked past without waking it, and a run is won only by the crossing after twelve waves. Run before calling anything done. |
| `node tools/bots.mjs --seeds 200 --gate` | The challenge bar: a skilled bot and four mashers play 200 whole descents, from the arrival to the crossing. Skilled must cross on at least 90%, the best masher on at most 10%, with no fairness violation and no run won any other way. |
| `node tools/fight-check.mjs` | Eleven checks on the fight's rules (only hurt inside the drawn shape, turns, protection after a hit, replay, tall stone as cover, the lunge's one path that ends at stone). |
| `node tools/camp-check.mjs` | The camp on the real page: it begins there with no fight, walking south reaches the road at the fight's tick 0, a fall and a press wakes you beside the fire, five round trips leave no sprite behind, the road's colours are Mictlan's afterwards, and it runs with sound on. Each with its control. |
| `node tools/seen-check.mjs` | Fairness on the picture: every hit on a hero who never dodges had the danger colour drawn where it landed beforehand, read from rendered frames; fails with telegraphs hidden. Also stages the two hits a hero can take behind the tall outcrop (a scorpion that has come round, an owl from above), which must be drawn at the hero's feet through the stone; fails with `?through=0`. |
| `node tools/hero-check.mjs` | The hero's drawings: blade visible, hands in reach, smear on the blade, blade tip inside the sector each swing hits, no isolated pixels. |
| `node tools/clip.mjs --from 3900 --ticks 720` | A film of a real fight, stepped tick by tick with a bot at the controls. `--slow 4` to study a blow, `--strip 4` for stills, `--sound` for the game's own sound rendered on the same tick clock as the frames. |
| `node tools/capture.mjs --seed 7 --views final,shadow` | Real WebGL frames from headless Chromium, stepped to an exact tick. `--eval`, `--script`, `--query`, `--name`. A click from a script: `--eval "__game.input.click('attack', 236, 150)"` (a world pixel); `__game.input.cursor(236, 150)` puts the reticle on a frame pixel. |
| `node tools/tour.mjs` | The hero alone: every verb in all eight facings, to `out/chthonia-tour.mp4`. |
| `node tools/tour-script.mjs` | Plans that capture by simulation and fails unless every verb shows in every facing. |
| `node tools/play-check.mjs --gl metal` | Plays unpaused on the GPU with the browser's own mouse events and real key events: boot time, whether a click reads back as the pixel it was made on (`--dpr 2` for a Retina screen), left and right click aimed either side of the hero, every verb's key, then fifteen seconds of a real fight at full speed; last, a whole descent stepped to the crossing, and the press that begins the next. |
| `node tools/audit.mjs frame.png --gate` | Pixel audit: on-palette share, orphan pixels, danger hue, value bands. `--notan` writes a 4-value thumbnail. |
| `node tools/snap-error.mjs lit.png final.png` | Where the palette fails the lit scene, and which colours it is missing. |
| `node tools/sheet.mjs --only mictlan` | Contact sheets of pieces at 1x and 4x with normals and silhouettes. |
| `node tools/hero-sheet.mjs --anim run --facing 2` | The hero by facing or by frame. |
| `node tools/blind-ab.mjs make --a A.png --b B.png --out dir` | Blind pairs in both orders, with a key you keep. |
| `node tools/framedata.mjs` | Regenerates `docs/FRAMEDATA.md`. |

Captures use Playwright's `chrome-headless-shell` (`npx playwright install
chromium-headless-shell`), never the system Chrome.

## Layout

```
src/engine/   rng, pixel buffers, palette + lookup table, loop, input, WebGL2 renderer
src/art/      registry, paint kit (sculpt, strokes, grids), the figure rig, the pieces
src/world/    the room and its bake (ground layer, sprites, lights, light blockers)
src/game/     tuning (the hero's numbers), fight-tuning (enemies, waves), the hero's state
              machine, the enemies, the fight as a pure simulation, the bots, the game
tools/        serve, capture, tour, check, audit, sheets, blind A/B
docs/         design, lore sheet, decision log, frame data
```

Built from the public starter `pixel-arpg-starter`; D-02 lists what was taken.
