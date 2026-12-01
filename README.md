# Chthonia

**Play:** https://draphael89.github.io/chthonia/ (WASD or arrows move, J or X swings, Space dodges)

A browser action roguelite. You are one of the dead: you wait in the Bardo and walk down into
the lands of the dead of other peoples, starting with Mictlan. All art is painted in code, lit
by fires that cast shadows, and snapped to one palette. No sprite sheets, no build step.

**Status: step 2 of 5.** One room (the near bank of Apanohuayan, the water passage) and the
hero, who idles, runs, dodges and swings a three-hit sword string in eight facings. No
enemies yet. The art has not yet cleared its own bar: see D-16 in `docs/DECISIONS.md`.

## Run it

Needs Node 22 or later. No install.

```bash
node tools/serve.mjs
```

Then open http://127.0.0.1:5173/. WASD or arrows move, J or X swings, Space dodges, V cycles
debug views, P pauses. `?seed=7` fixes the room; `?paused=1` starts paused; `?fx=-shadows`
switches an effect off (shadows, ao, fill, spec, water, mist, glow, vignette, rim);
`?res=480x270` tries the other frame.

## Read first

- `docs/DESIGN.md`: the game on one page.
- `docs/LORE.md`: what the sources say about Mictlan, what the game uses, and what is ours.
- `docs/DECISIONS.md`: every decision, with the blind verdicts behind the look.
- `docs/FRAMEDATA.md`: the hero's frame data, generated from `src/game/tuning.js`.

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Ten browser-free checks, each with a control that must fail. Run before calling anything done. |
| `node tools/capture.mjs --seed 7 --views final,shadow` | Real WebGL frames from headless Chromium, stepped to an exact tick. `--eval`, `--script`, `--query`, `--name`. |
| `node tools/tour.mjs` | The 30-second capture: every verb in all eight facings, to `out/chthonia-tour.mp4`. |
| `node tools/tour-script.mjs` | Plans that capture by simulation and fails unless every verb shows in every facing. |
| `node tools/play-check.mjs --gl metal` | Plays unpaused with real key events on the GPU: boot time, ticks per second, keys, console. |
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
src/game/     tuning (frame data), the hero's state machine, the game
tools/        serve, capture, tour, check, audit, sheets, blind A/B
docs/         design, lore sheet, decision log, frame data
```

Built from the public starter `pixel-arpg-starter`; D-02 lists what was taken.
