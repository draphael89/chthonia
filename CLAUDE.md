# Chthonia: notes for agents

Read `docs/DESIGN.md`, then `docs/DECISIONS.md` (D-16 says where the art stands).

## Rules

- No build step, no dependencies. Plain ES modules with JSDoc types.
- `src/engine/{rng,pixelbuf,palette}.js`, `src/art/**` and `src/world/**` stay DOM-free: the
  page and the Node tools run the same code.
- Every random choice goes through `src/engine/rng.js`. Every animated effect runs on the
  tick count, never the wall clock.
- Painters pick colours from `RAMPS`. The `DANGER` ramp is for enemy telegraphs only and is
  drawn through the renderer's overlay pass, never through the palette snap.
- Every number that changes how the hero feels lives in `src/game/tuning.js`. After changing
  it, run `node tools/framedata.mjs`.
- Nothing about Mictlan or the Bardo gets art before it has a sourced row in `docs/LORE.md`.
  No marigolds, sugar skulls, copal, xoloitzcuintli or stepped pyramids: the sheet says why.
- Never grade a frame you made. Look decisions go to a blind A/B (`tools/blind-ab.mjs`) with
  a fresh judge, both orders, and the verdict goes in `docs/DECISIONS.md` with its confidence.
- A check about something seen or felt needs a control that must fail.

## Before calling anything done

`node tools/check.mjs` must pass. After any visual change, capture real frames
(`node tools/capture.mjs --seed 7`) and look at them.

Never run the system Google Chrome headless on this machine; the tools use Playwright's
headless shell and kill only the browser they start.
