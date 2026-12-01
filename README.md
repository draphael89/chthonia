# Chthonia

Chthonia is a browser action roguelite. You play one of the dead.

Start in the Bardo beside Nell’s fire. The west path leads to the workshop. The eastern path crosses a footbridge to the weaver’s pavilion and the gate to Mictlan. A stair off that path leads down to a wind harp.

Press **E** at the gate to descend to Apanohuayan. Fight twelve waves on the riverbank, then return after a clear or defeat. Orris, Fen and Vale arrive over your first three finished runs. The camp remembers them in this browser.

All art is painted in code. WebGL lights the scenes at 384×216 and presents them at integer scale. The combat simulation runs at 60 Hz.

## Run it

Needs Node 22 or later. No install.

```bash
node tools/serve.mjs
```

Open [the local game](http://127.0.0.1:5173/). The public release is available on [GitHub Pages](https://draphael89.github.io/chthonia/).

| Key | Does |
|---|---|
| WASD or arrows | move |
| Left click, J or X | cut. Three presses: cut, cut, chop |
| Right click, K or C | the heavy. It commits. Pressed during a cut, it comes out sooner |
| Space, L or Shift | dodge (13 ticks that cannot be hit). J as it lands: the dash strike |
| E or Enter | talk, sound the harp, descend or return |
| N | reduced motion: no shake, softer flashes, shorter holds |
| M, P, V | mute, pause, cycle debug views |

Mouse attacks aim toward the cursor. Keyboard and gamepad attacks retain directional aim assist. The gamepad’s Start button interacts. Open **Controls** in the footer for all bindings.

`?seed=7` fixes the camp and first descent. Later descents on the same visit use seeds derived from it. `?scene=mictlan` starts the arena directly for combat tests. `?calm=1` opens the empty riverbank for art review. Neither mode advances the camp.

`?paused=1` starts paused; `?motion=reduced`; `?fx=-shadows` switches an effect off (shadows,
ao, fill, spec, water, mist, glow, vignette, rim); `?res=480x270` tries the other frame. `?sword=0` draws the hero without the sword (for a cold read
of which way the figure faces); `?face=front` paints the side-on face the other way (D-45);
`?stride=side` runs the front and back views on the side view's legs, as before D-46. `?through=0` stops a telegraph showing through
whatever hides the hero (D-48).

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
| `node tools/check.mjs` | Browser-free checks, each with a control that must fail, the hero's played through the fight itself. Run before calling anything done. |
| `node tools/bots.mjs --seeds 200 --gate` | The challenge bar: a skilled bot and four mashers play 200 seeds. Skilled must clear at least 90%, the best masher at most 10%, with no fairness violation. |
| `node tools/fight-check.mjs` | Eleven checks on the fight's rules (only hurt inside the drawn shape, turns, protection after a hit, replay, tall stone as cover, the lunge's one path that ends at stone). |
| `node tools/seen-check.mjs` | Fairness on the picture: every hit on a hero who never dodges had the danger colour drawn where it landed beforehand, read from rendered frames; fails with telegraphs hidden. Also stages the two hits a hero can take behind the tall outcrop (a scorpion that has come round, an owl from above), which must be drawn at the hero's feet through the stone; fails with `?through=0`. |
| `node tools/hero-check.mjs` | The hero's drawings: blade visible, hands in reach, smear on the blade, blade tip inside the sector each swing hits, no isolated pixels. |
| `node tools/clip.mjs --from 3900 --ticks 720` | A film of a real fight, stepped tick by tick with a bot at the controls. `--slow 4` to study a blow, `--strip 4` for stills, `--sound` for the game's own sound rendered on the same tick clock as the frames. |
| `node tools/capture.mjs --seed 7 --views final,shadow` | Real WebGL frames from headless Chromium, stepped to an exact tick. `--eval`, `--script`, `--query`, `--name`. |
| `node tools/tour.mjs` | The hero alone: every verb in all eight facings, to `out/chthonia-tour.mp4`. |
| `node tools/tour-script.mjs` | Plans that capture by simulation and fails unless every verb shows in every facing. |
| `node tools/play-check.mjs --gl metal` | Plays unpaused with real key events on the GPU: the camp, three returns including a full clear, saved residents after reload, every combat key and fifteen seconds of a fight at full speed. Use `--journey-only` for the camp loop. |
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
