# Chthonia

**Play:** https://draphael89.github.io/chthonia/ (the public build is an earlier snapshot; this
repository contains the full Step 4 overhaul below.)

A browser action roguelite. You are one of the dead: you wait in the Bardo and walk down into
the lands of the dead of other peoples, starting with Mictlan. All art is painted in code, lit
by normal-mapped fires that cast shadows, and snapped to one palette. No sprite sheets, no
dependencies, no build step.

**Status: step 4 of 5.** The full first-biome roguelite loop is playable:

- **The Bardo Threshold** (quiet, non-combat hub): choose between three weapons at the pedestals,
  visit the Bardo Smith to temper weapon verbs with *chalchihuitl* carried home, inspect the
  Chronicle Stone, and step through the Descent Gate into Mictlan.
- **Apanohuayan, the Water Passage** (7-depth branching descent across 6 room archetypes): Near
  Bank, Reed Shoals, Basalt Cairn, Kin-Fire Crossing, Obsidian Driftwood Spit (Elite trials), and
  the **Ford of Xochitonal** (two-phase biome boss followed by the Tawny Dog Crossing).
- **Three weapons & combat mastery**: Wayfarer's Blade (`sword`, branching L→H finishers), Ocotl
  Ash-Staff (`staff`, wide sweeps & Vault-Shockwave), and Itztli Twin Blades (`daggers`, 4-hit
  chain & 2-charge dodge), plus **Ghost-Step** perfect-dodge Counter-Riposte, **Wall-Slam**
  physics on tall cover, cumulative **Poise / Stagger**, and **Combo Rhythm / Flow**.
- **Four boon deities, 16 boons, 12 artifacts, 6 dual-deity synergies & 7 mythic events**:
  Xiuhtecuhtli (Burning), Itzpapalotl (Bleeding), Ehecatl-Quetzalcoatl (Gale/Knockback), and
  Tezcatlipoca (Mark & Shadow Echo), grounded in `docs/LORE.md`.
- **Expanded bestiary & fairness**: Centipede, Owl, Scorpion, Cave Spider (*tocatl*), Underworld
  Bat (*tzinacan*), Elite variants, and **Xochitonal** — every attack telegraphed on the ground
  in reserved cochineal crimson (`DANGER`) well before impact, respecting tall stone cover.
- See **D-51** in `docs/DECISIONS.md` for verified numbers, pixel-discipline audits (`0.2%–0.7%`
  orphans, 100% on-palette), and open caveats.

## Run it

Needs Node 22 or later. No install.

```bash
node tools/serve.mjs
```

Then open http://127.0.0.1:5173/ (starts in the Bardo Threshold).

### Controls

| Key | Does |
|---|---|
| WASD or Arrows | move (also navigates Boon / Event / Smith menus) |
| Left click, J or X | light attack chain (sword 3-hit, staff 3-hit, daggers 4-hit); a click cuts toward where it was made; confirm in menus |
| Right click, K or C | heavy attack (commits; chains into branching finishers out of light cuts; Ctrl+click is a right click) |
| Space, L or Shift | dodge (invulnerable frames; timed to a locked strike triggers **Ghost-Step** + Counter-Riposte; cut on landing: dash strike) |
| E or Enter | interact (weapon pedestals, Bardo Smith, Chronicle Stone, shrines, mythic events, room exits, Tawny Dog Crossing) |
| 1, 2, 3 | quick-pick boon cards, mythic event choices, or weapon tabs in modals (`Esc` closes hub modals) |
| N | reduced motion: no shake or kick, softer flashes, halved hitstop holds |
| M, P, V | mute audio, pause, cycle renderer debug views |

Standard gamepads are also supported (left stick/D-pad move, X/Square light, Y/Triangle heavy,
A/B/RB/RT dodge, Start interact).

### URL flags

- **Modes & rooms:** `?mode=run` (default: Bardo Threshold → Apanohuayan descent); `?mode=arena`
  (legacy 12-wave Near Bank arena); `?room=bardo|near_bank|reed_shoals|basalt_cairn|kin_fire|obsidian_spit|boss_ford`
  (jump straight to any archetype); `?weapon=sword|staff|daggers` (start equipped with that weapon).
- **Determinism & playback:** `?seed=7` fixes room layout, run graph, encounters, and offers;
  `?calm=1` spawns a quiet room with no enemies; `?paused=1` starts paused; `?demo=1` lets the
  skilled bot play until a click or key is pressed; `?mute=1`; `?hud=0` (hides HUD, chrome, and
  aim reticle); `?motion=reduced|full`.
- **Art, lighting & check switches:** `?view=final|lit|albedo|normal|height|emissive|light|occluders|shadow`;
  `?scale=N`; `?res=480x270`; `?fx=-shadows,-mist` (or `none` / `+name` for `shadows`, `ao`,
  `fill`, `spec`, `water`, `mist`, `glow`, `vignette`, `rim`); `?dither=`, `?herolight=1`,
  `?through=0` (disables telegraph show-through behind cover, D-48), `?telegraphs=0` (negative
  control for `seen-check.mjs`), `?sword=0`, `?face=front` (D-45), `?stride=side` (D-46).

## Read first

- `docs/DESIGN.md`: the game on one page.
- `docs/LORE.md`: primary/scholarly sources for Mictlan and the Bardo, what the game uses, what
  it leaves out, and what is marked `OURS`.
- `docs/OVERHAUL_SPEC.md`: shared Step 4 module interfaces, IDs, mood profiles, and invariants.
- `docs/DECISIONS.md`: every design and art decision, with measured numbers and blind verdicts
  (D-50 covers mouse aim; D-51 covers Step 4).
- `docs/FRAMEDATA.md`: generated combat frame data for all three weapons, combat mechanics,
  enemies, Xochitonal, and legacy arena waves (`node tools/framedata.mjs`).

## Tools

| Command | What it does |
|---|---|
| `node tools/check.mjs` | Seventeen browser-free checks (art, palette, danger hue, tuning/FRAMEDATA, 200 rooms, overlay HUD + reticle, walk, hero frames, stride, sword hand, input response, mouse, click-replay, dodge-spam, dog, fight-check, 10-seed bots), each with a failing control. Run before calling anything done. |
| `node tools/bots.mjs --seeds 200 --gate` | The challenge bar: skilled bot (`>=90%`) vs. four mashers (`<=10%`) over 200 seeds with zero fairness violations and deterministic replay. |
| `node tools/fight-check.mjs` | Eleven fight invariant checks (fairness, lock timing, graze, dodge, mercy, tokens, release, recovery, replay, tall-stone cover, D-49 lunge path, Ghost-Step Counter-Riposte). |
| `node tools/seen-check.mjs` | Frame-level fairness: verifies every hit on a non-dodging hero showed `DANGER` colour at the hero's feet beforehand (including through cover), with negative controls. |
| `node tools/hero-check.mjs` | Twelve hero sprite checks (blade visibility, arm reach, smear alignment, 0 speckles, hit-sector arc, hood outline, heavy wind-up/arc, back-view silhouette separation `<0.70`, steady gaze, planted stride, `<2 ms` bake). |
| `node tools/creature-sheet.mjs` | Bakes and validates all five creatures, elites, wall-bunched centipede poses, and Xochitonal boss sheets. |
| `node tools/play-check.mjs --gl metal` | Real-time unpaused GPU playability check with real browser mouse & keyboard events (`--dpr 2` for Retina): boot time, 0 px click read-back at rest and panned, left/right click aiming, reticle cursor handoff, keyboard verbs, 15 s skilled-bot fight at 60 TPS, zero console errors. |
| `node tools/capture.mjs --seed 7 --views final,shadow` | Headless Chromium WebGL captures stepped to an exact tick (`--query`, `--eval`, `--script`, `--name`, `--page`, plus `__game.input.click` & `__game.input.cursor`). |
| `node tools/audit.mjs frame.png --gate` | Pixel-discipline gate: 100% on-palette, `<1%` orphan pixels, 0 stray `DANGER` pixels, value bands (`--grey`, `--notan`). |
| `node tools/clip.mjs --from 3900 --ticks 720 --sound` | Stepped fight film with optional offline tick-locked procedural Web Audio (`--slow`, `--strip`, `--sound`). |
| `node tools/tour.mjs` / `tour-script.mjs` | Hero turnaround film covering every verb in all eight facings. |
| `node tools/snap-error.mjs lit.png final.png` | Measures OKLab ΔE palette-snap error on lit scenes. |
| `node tools/sheet.mjs` / `hero-sheet.mjs` | Contact sheets at 1× and 4× with normals and silhouettes. |
| `node tools/blind-ab.mjs make --a A.png --b B.png --out dir` | Blind A/B pair generator in both orders. |
| `node tools/framedata.mjs` | Regenerates `docs/FRAMEDATA.md` from `tuning.js`, `weapons.js`, `fight-tuning.js`, and `boss.js`. |

Captures use Playwright's `chrome-headless-shell` (`npx playwright install
chromium-headless-shell`), never the system Chrome.

## Layout

```
src/engine/   rng, pixelbuf, palette + 64^3 OKLab LUT, fixed 60 Hz loop, input, WebGL2 renderer
              (7 room moods, shadows, water, mist, overlay), procedural Web Audio (48 cues)
src/art/      registry, paintkit, 3D-cast figure rig, preview, and pieces:
              pieces/hero/wayfarer.js    3-weapon Wayfarer + 6-tint smears
              pieces/mictlan/            multi-archetype terrain, props/shrines, 5 creatures + Xochitonal
              pieces/bardo/sanctuary.js  Bardo Smith, weapon pedestals, Chronicle Stone, candles, gate
              pieces/fx/                 sparks, elemental bursts, shockwaves, webs, 19 12x12 pixel icons
src/world/    room router, 6-stage Apanohuayan biome generator, Bardo hub, 7 mythic events, room baker
src/game/     tuning, weapons, boons (4 deities / 16 boons / 12 artifacts / 6 synergies), run DAG &
              meta-progression, player, enemies, boss (Xochitonal), foe-drawing, telegraph, dog, nav,
              pure combat sim, bots, vfx, diegetic pixel HUD, stepped pixel-art DOM UI, main game loop
tools/        serve, check, fight-check, hero-check, seen-check, play-check, bots, capture, audit,
              clip, creature-sheet, tour, snap-error, sheet, blind-ab, framedata
docs/         DESIGN.md, LORE.md, OVERHAUL_SPEC.md, DECISIONS.md, FRAMEDATA.md
```

Built from the public starter `pixel-arpg-starter`; D-02 lists what was taken.
