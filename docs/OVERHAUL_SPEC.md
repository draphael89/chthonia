# Chthonia Overhaul Specification

Shared architecture, module contracts, IDs, and invariants for the combat, mythology, biome, and UI overhaul of Chthonia. All builders implement strictly against this spec and `docs/LORE.md`.

---

## 1. Global Engineering & Lore Invariants

1. **Zero dependencies, plain ES modules with JSDoc types.** No build step.
2. **DOM-free boundary:** `src/engine/{rng,pixelbuf,palette}.js`, `src/art/**`, `src/world/**`, and all simulation/data modules (`src/game/{tuning,fight-tuning,weapons,boons,player,enemies,boss,telegraph,foe-drawing,nav,dog,sim,run,bots}.js`) MUST run cleanly in Node with zero DOM access (`run.js` guards `localStorage` with `typeof localStorage !== 'undefined'`).
3. **Determinism & Clocks:**
   - Every random choice uses `src/engine/rng.js`.
   - Simulation runs at fixed 60 Hz (`sim.tick`); visual effects, hitstop-surviving particles, and audio run on their own update clock (`ticks` / `sim.calls`) and their own seeded RNG streams so visuals/audio NEVER perturb simulation determinism.
4. **Palette & Danger Hue Discipline:**
   - Every sprite, terrain pixel, prop, creature, boss, VFX burst, and HUD pixel MUST come from `RAMPS` / `PALETTE`.
   - `DANGER` (cochineal crimson, `[0x4d0a2b, 0x8f0f45, 0xd4145a, 0xff3d7f, 0xff8fb0, 0xffd6e2]`) is reserved EXCLUSIVELY for enemy/boss telegraphs drawn in the overlay pass by `src/game/telegraph.js`. Zero `DANGER` pixels in creatures, player FX, HUD, or UI.
   - `PALETTE` MUST have zero duplicates, every entry must survive `snap()` at all 16 Bayer positions, and every scene color must stay OKLab `dE > 0.06` from `DANGER.slice(1)`.
   - Rendered scenes target `< 1.0%` orphan pixels (`tools/audit.mjs --gate`).
5. **Strict Lore Rule (`docs/LORE.md`):**
   - Nothing receives art without a sourced row in `docs/LORE.md`.
   - NO marigolds, sugar skulls, copal, xoloitzcuintli, stepped pyramids, papel picado, Catrina, or Maya/Xibalba elements.
   - Never fight, mock, or loot the dead; never harm the tawny river dog (`coci`) or the white/black dogs.
   - Keep Bardo (non-Mexica waiting sanctuary) and Mictlan (Apanohuayan road) cleanly distinct.
6. **Fairness Invariants (`tools/fight-check.mjs`, `tools/seen-check.mjs`):**
   - Every enemy and boss attack MUST telegraph its full hit shape in `DANGER` for `>= 40` ticks (`TOKENS.minTelegraph`), lock `>= 22` ticks before damage (`TOKENS.minWarning`), recover open for `>= 40` ticks, and respect tall-stone cover where ground-swept.
   - Preserve D-48 (scorpion walks round tall rock after caught sweep) and D-49 (centipede's one straight lunge path stopping at stone).

---

## 2. File Ownership Matrix

| Agent | Owned Files |
|---|---|
| `@lore-architect` | `docs/LORE.md`, `docs/OVERHAUL_SPEC.md`, `docs/DECISIONS.md` |
| `@art-director` | `src/engine/palette.js`, `src/engine/renderer.js`, `src/art/paintkit.js`, `src/art/rig.js`, `src/art/index.js`, `src/art/pieces/hero/wayfarer.js`, `src/art/pieces/fx/**`, `src/art/pieces/mictlan/props.js`, `src/art/pieces/mictlan/terrain.js`, `src/art/pieces/bardo/**` (new) |
| `@world-builder` | `src/world/room.js`, `src/world/bake.js`, `src/world/biome.js` (new), `src/world/bardo.js` (new), `src/world/events.js` (new), `src/game/run.js` (new), `src/game/nav.js`, `src/game/dog.js` |
| `@combat-designer` | `src/game/tuning.js`, `src/game/player.js`, `src/game/weapons.js` (new), `src/game/boons.js` (new), `src/game/sim.js`, `src/game/bots.js` |
| `@foe-smith` | `src/game/enemies.js`, `src/game/fight-tuning.js`, `src/game/foe-drawing.js`, `src/game/telegraph.js`, `src/game/boss.js` (new), `src/art/pieces/mictlan/creatures.js` |
| `@ui-juice` | `src/engine/audio.js`, `src/game/vfx.js` (new), `src/game/hud.js`, `src/game/ui.js` (new), `src/game/game.js`, `src/main.js`, `index.html` |
| `@verifier` | Read-only during build; runs & expands `tools/*.mjs` after merge |

---

## 3. Palette, Moods & Renderer Contract (`@art-director`)

### 3.1 `src/engine/palette.js`
- Keep all 13 existing `RAMPS` keys and indices unchanged (`void`, `water`, `silt`, `stone`, `obsidian`, `reed`, `ember`, `amber`, `bone`, `turq`, `indigo`, `ash`, `umber`).
- Optional new ramp: `jade` (verdigris-jade green for **Xochitonal** and *chalchihuitl* accents — strictly distinct from hero `turq`, foliage `reed`, and `DANGER`, verified with `node tools/check.mjs` palette & danger gates).
  - **Merge-safety rule for `@foe-smith`:** in `creatures.js`, access jade via `RAMPS.jade ? R('jade', i) : R('water', i)` so the branch passes standalone and picks up `jade` automatically on merge.

### 3.2 `src/engine/renderer.js`
- Export `ROOM_MOODS`: map of 7 lighting mood profiles (used when `render(f)` receives `f.mood` or explicit `ambient`/`fill`/`mist`):

| Mood ID | Room(s) | Character | Suggested Ambient / Fill / Mist |
|---|---|---|---|
| `'bardo_sanctuary'` | Bardo Threshold | Quiet silver-candle terrace, soft mist | `ambient: [0.38, 0.42, 0.56]`, cool slate fill, gentle pale mist (`0.22`) |
| `'near_bank'` | Near Bank | Iconic dark river & warm pine pyre | `ambient: [0.30, 0.35, 0.50]`, `fill: [-0.35,-0.55,0.76] / [0.10,0.16,0.24]`, mist `0.30` |
| `'reed_shoals'` | Reed Shoals | Misty moon-indigo braided river bends | `ambient: [0.27, 0.35, 0.54]`, cool blue-grey fill, dense water mist (`0.42`) |
| `'basalt_cairn'` | Basalt Cairn | High-contrast twin braziers on dark basalt | `ambient: [0.24, 0.27, 0.42]`, crisp top-north rim fill, light mist (`0.20`) |
| `'kin_fire'` | Kin-Fire Crossing | Sacred warm hearth clearing | `ambient: [0.34, 0.34, 0.44]`, warm hearth-tinted fill, soft mist (`0.24`) |
| `'obsidian_spit'` | Obsidian Driftwood Spit | Austere wind-scoured glare & deep shadows | `ambient: [0.23, 0.29, 0.46]`, stark silver fill, wind mist (`0.34`) |
| `'boss_ford'` | Ford of Xochitonal | Stormy jade-ember river surge | `ambient: [0.25, 0.38, 0.47]`, dramatic north fill, heavy low water mist (`0.46`) |

- Keep `render(f)` backward-compatible when `f.mood` is omitted (`f.ambient`, `f.fill`, `f.mist` still override mood defaults).
- Support up to `MAX_LIGHTS` (`16` or `24`) including dynamic transient combat lights injected by `vfx.js` (ember hits, heavy shockwaves, Ghost-Step turquoise flash, shrine pulses).

---

## 4. Art Registry & Piece IDs (`@art-director` & `@foe-smith`)

All art pieces MUST register in `src/art/index.js`, return a `PixelBuf`, bake deterministically for a given seed, and paint 100% on `PALETTE`.

### 4.1 Mictlan Props (`src/art/pieces/mictlan/props.js`, `@art-director`)
- **Existing (preserved):** `mictlan.boulder`, `mictlan.tzihuactli`, `mictlan.thornbrush`, `mictlan.reeds`, `mictlan.tuft`, `mictlan.pyre`, `mictlan.flame`, `mictlan.torch`, `mictlan.banner`, `mictlan.jar`, `mictlan.shield`, `mictlan.bundle`, `mictlan.dog` (poses `0..4` preserved; optional poses `5, 6` for swimming across the ford).
- **New:**
  - `mictlan.cairn`: `{ variant?: 0|1, lit?: boolean }` — stacked basalt cairn draped with folded *amatl* paper bundles.
  - `mictlan.brazier`: `{ lit?: boolean, frame?: number }` (`frames: 4`) — twin *ocotl* pine-torch stone brazier; declares `light()` when `lit !== false`.
  - `mictlan.monolith`: `{ size?: 0|1|2 }` — tall carved basalt/obsidian pillar (`h >= 22`, tall cover caster; declares `cast`).
  - `mictlan.driftwood`: `{ variant?: 0|1|2 }` — weathered river pilings / driftwood barrier.
  - `mictlan.shrine`: `{ deity?: 'xiuhtecuhtli'|'itzpapalotl'|'ehecatl'|'tezcatlipoca'|'offering', active?: boolean }` — carved basalt deity pedestal with subtle material emblem; declares soft `light()` when `active !== false`.
  - `mictlan.exit_beacon`: `{ kind?: 'boon'|'artifact'|'event'|'elite'|'rest'|'boss'|'crossing', open?: boolean, deity?: string }` — exit cairn; unlit when locked, warm/turquoise lit beacon when `open: true`.
  - `mictlan.loom_relic`: `{ variant?: 0|1 }` — half-burned *tzotzopaztli* batten & cloth beside scorched *chimalli*.
  - `mictlan.jar_shrine`: `{ variant?: 0|1 }` — *comitl* water jar offering cluster.

### 4.2 Bardo Sanctuary Pieces (`src/art/pieces/bardo/sanctuary.js`, imported by `src/art/index.js`, `@art-director`)
- `bardo.candle`: `{ size?: 0|1, frame?: number }` (`frames: 4`) — quiet sanctuary candle with soft pale-amber light.
- `bardo.pedestal`: `{ weapon?: 'sword'|'staff'|'daggers', equipped?: boolean }` — low carved stone plinth displaying the weapon silhouette (empty/dimmer when `equipped: true`).
- `bardo.smith`: `{ frame?: number }` (`frames: 4`) — seated, non-Mexica fellow dead smith beside a cool anvil.
- `bardo.chronicle`: `{}` — upright weathered slate Chronicle Stone.
- `bardo.gate`: `{ open?: boolean, frame?: number }` (`frames: 4`) — threshold archway/monolith opening onto Apanohuayan with subtle luminous haze.

### 4.3 Terrain Painter (`src/art/pieces/mictlan/terrain.js`, `@art-director`)
- Keep exports `paintBank(room)` and `markCaster(m)`.
- `paintBank(room)` switches cleanly on `room.archetype ?? 'near_bank'`:
  - `'bardo'`: carved dark stone sanctuary floor (`zone === 'stone_floor'`), mist border (`zone === 'void_edge'` or `'water'`), subtle flagstone joints, calm candle pools.
  - `'near_bank'`: enhanced Apanohuayan Near Bank (polished value hierarchy, `< 1.0%` orphans, no bullseye rings).
  - `'reed_shoals'`: shallow water channels (`zone === 'water'`), wet clay islets (`zone === 'islet'` / `'bank'`), stepping stones (`zone === 'path'`).
  - `'basalt_cairn'`: dark volcanic stone floor (`zone === 'stone_floor'` / `'bank'`), ash-dusted paths, distant water strip.
  - `'kin_fire'`: warm trampled earth hearth ring with flat offering stones.
  - `'obsidian_spit'`: narrow dark obsidian-clay peninsula with water both north and south.
  - `'boss_ford'`: wide stone-and-clay river ford overlooking the broad dark water and far bank stage.

### 4.4 Hero Visuals (`src/art/pieces/hero/wayfarer.js`, `@art-director`)
- Keep IDs `hero.wayfarer` and `hero.slash` and ALL existing exports (`ANIMS`, `HERO`, `poseFor`, `bakeHeroDetail`, `buildFigure`, `bladeScreen`, `ARM`, `PLANTED`, `runContacts`).
- Default `weapon` param MUST be `'sword'` so `node tools/hero-check.mjs` and `node tools/check.mjs` pass unmodified!
- Support `weapon: 'sword' | 'staff' | 'daggers'` on both `hero.wayfarer` and `hero.slash`:
  - `'sword'`: existing Wayfarer's Blade (plus asymmetric shoulder/sash-tail refinement to drive back-view IoU `< 0.70` while keeping 0 isolated pixels on idle/run!).
  - `'staff'`: long charred pine *ocotl* stave held diagonally across body / swept wide in arcs.
  - `'daggers'`: paired compact black *itztli* obsidian knives held one in each hand, rapid crossed slashes.
- Support `tint?: 'default' | 'fire' | 'bleed' | 'wind' | 'shadow' | 'ghost'` on `hero.slash` using ONLY `RAMPS` (`turq`, `ember`, `obsidian`, `bone`, `indigo`).

### 4.5 FX & Icon Sprites (`src/art/pieces/fx/sparks.js` + `src/art/pieces/fx/icons.js`, `@art-director`)
- Keep existing: `fx.spark`, `fx.ash`, `fx.pile`, `fx.scuff`, `fx.glint`.
- Add:
  - `fx.element_burst`: `{ element: 'fire'|'bleed'|'wind'|'shadow'|'ghost'|'stagger', frame: 0..3 }`
  - `fx.shockwave`: `{ element?: 'default'|'fire'|'wind'|'shadow'|'stagger', frame: 0..3, size?: 0|1 }`
  - `fx.web`: `{ fade?: 0|1|2 }` (pale spider web snare ground decal)
  - `fx.icon`: `{ id: string }` (12×12 crisp pixel icons, 100% on `PALETTE`):
    - Deities: `'deity.xiuhtecuhtli'`, `'deity.itzpapalotl'`, `'deity.ehecatl'`, `'deity.tezcatlipoca'`
    - Weapons: `'weapon.sword'`, `'weapon.staff'`, `'weapon.daggers'`
    - Rooms: `'room.boon'`, `'room.artifact'`, `'room.event'`, `'room.elite'`, `'room.rest'`, `'room.boss'`
    - HUD/Status: `'currency.chalchihuitl'`, `'status.burn'`, `'status.bleed'`, `'status.gale'`, `'status.mark'`, `'status.stagger'`

### 4.6 Creatures & Boss (`src/art/pieces/mictlan/creatures.js`, `@foe-smith`)
- Keep `mictlan.centipede`, `mictlan.owl`, `mictlan.scorpion`, `fx.shadow`, `fx.spawn`.
- Add `mictlan.spider`, `mictlan.bat`, `mictlan.xochitonal`.
- Accept optional `elite?: boolean` on the 5 regular creatures (bone/amber crest accent, 0 `DANGER` pixels).
- Update & export:
  - `CREATURE_ANIMS`: add `spider: { move: 4, tele: 2, strike: 2, recover: 2 }`, `bat: { move: 4, tele: 2, strike: 2, recover: 2 }`, `xochitonal: { move: 4, tele: 2, strike: 3, recover: 2, roar: 2 }`.
  - `CREATURE_SIZE`: add `spider: { w: 54, h: 44, ox: 27, oy: 28 }`, `bat: { w: 52, h: 46, ox: 26, oy: 36 }`, `xochitonal: { w: 112, h: 84, ox: 56, oy: 56 }`.
  - `CREATURE_WALLS`: keep `centipede: [20, 14, 10, 7, 4]` (with smoother compression transition addressing D-49!).

---

## 5. World, Biomes, Bardo, Events & Run Graph Contract (`@world-builder`)

### 5.1 Room Object Shape (`src/world/room.js`, `biome.js`, `bardo.js`)
`buildRoom(seed, archetype = 'near_bank', opts = {})` MUST remain 100% backward-compatible when called as `buildRoom(seed)` (returns `id: 'mictlan.apanohuayan.bank'`, `archetype: 'near_bank'`, with exact Near Bank sockets/outcrop/dog stage so `check.mjs`, `fight-check.mjs`, `seen-check.mjs` pass!).

Every room returned by `buildRoom`, `buildBiomeRoom`, or `buildBardoRoom` provides:
```js
{
  id: string,                 // e.g. 'bardo.threshold', 'mictlan.apanohuayan.bank', 'mictlan.apanohuayan.reed_shoals', ...
  archetype: 'bardo' | 'near_bank' | 'reed_shoals' | 'basalt_cairn' | 'kin_fire' | 'obsidian_spit' | 'boss_ford',
  title: string,              // e.g. 'APANOHUAYAN — THE REED SHOALS'
  subtitle: string,           // e.g. 'Shallow bends of the water passage'
  mood: string,               // one of ROOM_MOODS keys
  isHub?: boolean,            // true in Bardo
  isSafe?: boolean,           // true in Bardo & Kin-Fire Crossing
  seed: number,
  w: number, h: number,       // 480x216 (Bardo may be 384x216 or 480x216)
  shore: Float32Array,        // waterline per x (0 if no river, e.g. Bardo)
  far: Float32Array,          // far bank per x
  south: Float32Array,        // southern walkable boundary per x
  waterline: number,          // mean water y (0 in Bardo)
  sockets: {
    entrance: { x: number, y: number },
    fire: { x: number, y: number },       // primary hearth/focal light position (center candle/anvil in Bardo)
    crossing?: { x: number, y: number },  // dog landing tip (near_bank & boss_ford)
    dog?: { x: number, y: number },       // far-bank dog stage (near_bank & boss_ford)
    bossSpawn?: { x: number, y: number }, // boss_ford center-east
    shrine?: { x: number, y: number },    // kin_fire / post-combat reward pedestal spot
  },
  exits: Array<{ id: string, x: number, y: number, r: number, dir: 'east'|'north'|'west' }>,
  interactables: Array<{
    id: string,
    kind: 'weapon_pedestal' | 'smith' | 'chronicle' | 'descent_gate' | 'shrine' | 'event_altar' | 'exit' | 'crossing_dog',
    x: number, y: number, r: number,
    label: string,
    payload?: Record<string, any>
  }>,
  props: Prop[],              // each Prop: { art, x, y, params?, seed, solid?, role?, mirror?, tall? }
  solid: Uint8Array,
  cover: Uint8Array,
  noiseSeed: number,
  camMaxY: number,
  zone: (x: number, y: number) => string,
  path: number[][],
  hollow: { x: number, y: number, rx: number, ry: number },
  marks: Array<{ kind: string, x: number, y: number, r: number, h: number, ang: number }>,
}
```
- `validateRoom(room)` checks entrance open, walkable area `>= 18%`, all exits & interactables reachable from entrance via `nav`/flood, `cover` strictly subset of `solid`, and dog headroom/bank when `sockets.dog` exists.

### 5.2 `src/world/biome.js`
- Export `ROOM_ARCHETYPES`: metadata for all 6 Apanohuayan stages (`near_bank`, `reed_shoals`, `basalt_cairn`, `kin_fire`, `obsidian_spit`, `boss_ford`), including default `mood`, `title`, `subtitle`, and `encounters` (wave definitions by depth tier using `centipede`, `owl`, `scorpion`, `spider`, `bat`, plus `{ kind, elite: true }` entries and `{ boss: 'xochitonal' }` for `boss_ford`).
- Export `buildBiomeRoom(seed, archetype, opts)` and `encounterForNode(node, seed)` -> returns `{ waves: Array<Array<string | { kind: string, elite?: boolean }>>, boss?: 'xochitonal', tokensMax?: number }`.

### 5.3 `src/world/bardo.js`
- Export `buildBardoRoom(seed, meta)` -> builds `id: 'bardo.threshold'`, `archetype: 'bardo'`, `mood: 'bardo_sanctuary'`, `isHub: true`, `isSafe: true`.
- Interactive layout (all clearly spaced & reachable on 100% of seeds):
  - West-center: 3 weapon pedestals (`kind: 'weapon_pedestal'`, `payload: { weapon: 'sword' | 'staff' | 'daggers' }`)
  - North-center: Bardo Smith (`kind: 'smith'`) & Chronicle Stone (`kind: 'chronicle'`)
  - East: Descent Gate (`kind: 'descent_gate'`, opens into Apanohuayan depth 0)

### 5.4 `src/world/events.js`
- Export `MYTHIC_EVENTS` (7 events with exact IDs from `docs/LORE.md`: `'eighty_day_kin_fire'`, `'unbored_conch'`, `'white_and_black_dogs'`, `'half_burned_loom_shield'`, `'tezcatlipoca_mirror'`, `'paper_bundle_cairn'`, `'quiet_pyre'`).
- Export `getEvent(id)` and `pickEvent(seed, usedIds)`.
- Each event choice has `{ id, label, outcomeHint, canPick?(run), apply(run, rng) -> EventOutcome }` where `EventOutcome` is `{ log, heal?, maxHpDelta?, hpCost?, chalchihuitl?, grantBoon?: string | true, grantArtifact?: string | true, curse?: string, temperDelta?: number }`.

### 5.5 `src/game/run.js`
- Export `SMITH_UPGRADES` (tier 1/2/3 Chalchihuitl costs: `[30, 65, 110]`, names & descriptions per weapon matching `weapons.js`).
- Export `loadMeta()`, `saveMeta(meta)`, `canBuyTemper(meta, weapon)`, `buyTemper(meta, weapon)`, `applyRunToMeta(meta, run)`.
- Export `createRunGraph(seed)` -> deterministic 7-depth branching DAG (depth 0 `near_bank` -> depths 1..4 branching combat/boon, combat/artifact, mythic event, elite trial `obsidian_spit` -> depth 5 `kin_fire` rest/shrine -> depth 6 `boss_ford` Xochitonal):
  - Each node: `{ id: string, depth: number, archetype: string, kind: 'combat'|'elite'|'event'|'rest'|'boss', reward: 'boon'|'artifact'|'event'|'rest'|'boss', deity?: string, next: string[], seed: number }`.
- Export `createRunState(seed, meta, opts)` -> `{ seed, weapon, tempers, hp, maxHp, chalchihuitl, boons, artifacts, synergies, curses, graph, nodeId, visited, usedEvents, stats: { kills, elites, perfectDodges, wallSlams, roomsCleared }, status }`.
- Export `currentNode(run)`, `nextNodes(run)`, `advanceToNode(run, nodeId)`.

### 5.6 `src/game/dog.js`
- Keep ALL existing exports (`DOG`, `createDog`, `noticed`, `approaching`, `updateDog`, `dogDrawing`) and Near Bank behavior untouched (`check.mjs dog` MUST pass!).
- Add `startCrossing(dog)` and `updateCrossingDog(dog, hero, fordTarget)` for the post-Xochitonal `boss_ford` crossing celebration (dog plunges into river, swims across toward hero, emits `'dogStir'` & `'arrive'`, sets `dog.crossed = true` when reaching the Wayfarer!).

---

## 6. Combat, Weapons, Boons & Simulation Contract (`@combat-designer`)

### 6.1 `src/game/weapons.js` & `src/game/tuning.js`
- Export `WEAPON_IDS = ['sword', 'staff', 'daggers']` and `WEAPONS` from `src/game/weapons.js`.
- Each weapon entry in `WEAPONS[id]` defines:
  - `id`, `name`, `subtitle`, `loreNote`
  - `verbs`: `Record<string, Verb>` (same schema as `VERBS`, validated by `validateTuning()`)
  - `hits`: `Record<string, { reach, half, damage, knockback, poise, tier, element?, applyBleed?, applyBurn?, applyGale?, applyMark?, shockwaveR? }>`
  - `dodgeCharges`: `1` (`sword`, `staff`) or `2` (`daggers`)
  - `moveSpeedMul`: `1.0` (`sword`), `0.96` (`staff`), `1.08` (`daggers`)
  - `tempers`: 3 objects `{ tier: 1|2|3, id, name, desc, cost }` (verb-changing Smith upgrades!)
- **Backward Compatibility for `tuning.js` & `tools/check.mjs`:**
  - `VERBS` and `HITS` exported by `src/game/tuning.js` remain the default `'sword'` tables (`dodge`, `light1`, `light2`, `light3`, `heavy`, `heavyChain`, `dashStrike` — PLUS optional sword branching finishers `heavyL2`, `heavyL3`, `riposte`).
  - Pressing heavy from `light1` chains into `heavyChain` (lunging pierce — preserving `check.mjs` `light1>heavyChain`!); from `light2` chains into `heavyL2` (crescent sweep); from `light3` chains into `heavyL3` (crushing overhead).
  - Export `GHOST_STEP` (`{ window: 10, slowTicks: 16, riposteWindow: 24, riposteDmgMul: 1.5, ripostePoiseBonus: 20 }`) and `WALL_SLAM` (`{ minSpeed: 2.4, damage: 14, poise: 20, hitstop: 3, cooldown: 20 }`).
  - Re-run `node tools/framedata.mjs` whenever `tuning.js` or `fight-tuning.js` changes (after final merge).

### 6.2 `src/game/player.js`
- `createPlayer(opts = {})` accepts optional `weapon = 'sword'`, `temperTier = 0`.
- Adds `player.weapon`, `player.temperTier`, `player.setWeapon(weaponId, temperTier = 0)`, `player.dodgeCharges`, `player.maxDodgeCharges`, `player.riposteTicks` (empowers next swing after Ghost-Step!).
- `player.variant(a)` includes `...(p.weapon !== 'sword' ? { weapon: p.weapon } : {})` so default sword cache keys & bakes are byte-identical with existing `hero-check.mjs`!
- Multi-charge dodge (`daggers`): still enforces an invulnerability uptime cap (`< 50%` under spam) and respects `VERBS.dodge.every` for `'sword'`.

### 6.3 `src/game/boons.js`
- Export `DEITIES`: `{ xiuhtecuhtli, itzpapalotl, ehecatl, tezcatlipoca }` (each `{ id, name, epithet, status, colorRamp, icon }`).
- Export `BOONS` (16 boons, exact IDs):
  - `xiuhtecuhtli`: `xiuh_hearth_edge`, `xiuh_kin_embers`, `xiuh_ocotl_wake`, `xiuh_turq_hearth`
  - `itzpapalotl`: `itz_obsidian_wing`, `itz_flayed_rupture`, `itz_clawed_riposte`, `itz_blade_hunger`
  - `ehecatl`: `ehec_conch_gust`, `ehec_stone_breaker`, `ehec_gale_step`, `ehec_tempest_rhythm`
  - `tezcatlipoca`: `tezc_smoking_brand`, `tezc_mirror_echo`, `tezc_afflict_bestow`, `tezc_unseen_step`
- Export `SYNERGIES` (6 named dual-deity synergies, exact IDs):
  - `syn_pyre_wind` (`xiuhtecuhtli` + `ehecatl`)
  - `syn_flayed_cinder` (`xiuhtecuhtli` + `itzpapalotl`)
  - `syn_hearth_mirrors` (`xiuhtecuhtli` + `tezcatlipoca`)
  - `syn_obsidian_tempest` (`itzpapalotl` + `ehecatl`)
  - `syn_mirror_cut` (`itzpapalotl` + `tezcatlipoca`)
  - `syn_black_squall` (`ehecatl` + `tezcatlipoca`)
- Export `ARTIFACTS` (12 artifacts, exact IDs):
  - `chalchihuitl_heart`, `itztli_chip`, `amatl_bundle`, `ocotl_torch`, `chilli_thread`, `loose_cotton`, `half_burned_chimalli`, `tzotzopaztli_batten`, `bored_tecciztli`, `comitl_jar`, `coci_collar`, `smoking_reeds`
- Export:
  - `rollBoonOffers(rng, runState, deity?)` -> 3 non-duplicate offers (boons, upgrades, or newly eligible synergy callouts), each `{ id, deity, name, desc, level, isSynergy?, synergyPair?, icon }`.
  - `rollArtifactOffers(rng, runState, count = 3)` -> non-duplicate artifacts.
  - `resolveSynergies(boonList)` -> array of active synergy IDs.
  - `createCombatMods(runState)` -> compiled modifier & trigger hooks (`onLight`, `onHeavy`, `onDash`, `onPerfectDodge`, `onHit`, `onCrit`, `onKill`, `onWallSlam`, `onTakeDamage`, `onTick`) consumed by `sim.js`.

### 6.4 `src/game/sim.js`
- `createSim(o)` keeps full backward compatibility with `{ seed, room, waves, holds }`!
- Optional new options on `o`:
  - `weapon?: 'sword' | 'staff' | 'daggers'` (default `'sword'`)
  - `temperTier?: number` (default `0`)
  - `runState?: RunState` (provides initial `hp`, `maxHp`, `boons`, `artifacts`, `synergies`, `curses`)
  - `encounter?: { waves: Array<Array<string | { kind: string, elite?: boolean }>>, boss?: 'xochitonal', tokensMax?: number }` (when omitted & `waves !== false`, runs legacy 12-wave `WAVES`!)
  - `bossApi?: { spawnBoss, updateBoss, strikeBoss, bossTelegraphs }` (optional injection so `sim.js` stays testable standalone before merge; defaults to wired boss hooks when provided by `game.js` or imported post-merge)
- Additional state exposed on `S`:
  - `S.boss`: active boss entity or `null`
  - `S.webs`: `Array<{ x, y, r, ticks, maxTicks }>` (active Cave Spider web snares; cleared when hero dodges through them)
  - `S.echoes`: pending Tezcatlipoca Shadow Echo strikes
  - `S.combo`: `{ count: number, timer: number, maxTimer: number, flow: number, variety: number }`
  - `S.roomCleared`: `boolean` (true once encounter waves + boss finish)
  - `S.allTelegraphs()`: returns `Telegraph[]` for all active enemies + boss (used by renderer, bots, fairness checks)
- **Structured `S.events` emitted per tick** (consumed by `vfx.js`, `audio.js`, `hud.js`, `game.js`):
  - Existing: `spawn`, `wave`, `tele`, `strike`, `stopped`, `land`, `dodge`, `swing` (now includes `weapon`), `hit` (adds `weapon`, `damage`, `crit?`, `riposte?`, `element?`, `statusApplied?`, `combo?`), `kill` (adds `elite?`, `boss?`, `chalchihuitl?`), `blocked`, `last`, `hurt`, `cleared`, `win`, `dead`.
  - New: `ghostStep`, `wallSlam`, `staggerBreak`, `statusTick`, `bleedRupture`, `shadowEcho`, `synergyProc`, `web`, `bossPhase`, `bossWallCrash`, `bossDead`, `heal`, `roomClear`.

---

## 7. Enemies, Telegraphs & Boss Contract (`@foe-smith`)

### 7.1 `src/game/fight-tuning.js`
- Keep `ENEMIES.centipede`, `ENEMIES.owl`, `ENEMIES.scorpion`, `TOKENS`, `WAVES` (legacy 12 waves untouched!), `tokensFor`, `validateFight`.
- Add `ENEMIES.spider` (*tocatl*) and `ENEMIES.bat` (*tzinacan*) — both MUST pass `validateFight()` (`telegraph >= 40`, `telegraph - lock >= 22`, `recovery >= 40`).

### 7.2 `src/game/telegraph.js`
- Extend `Telegraph.shape` to `'line' | 'circle' | 'cone' | 'ring'`.
- `'ring'`: `{ shape: 'ring', x, y, r, innerR, self?: true, shade? }` — `telegraphAt` returns `(d - innerR) / (r - innerR)` when `d >= innerR && d <= r && !shadedAt(t, px, py)`, else `-1`.
- `'cone'`: add optional `shade` support for ground-swept boss tail lash.
- `paintTelegraphs` uses ONLY `DANGER` colors, never `PALETTE`.

### 7.3 `src/game/enemies.js` & `src/game/foe-drawing.js`
- `spawnEnemy(id, kind, x, y, rng, opts = {})` supports `{ elite?: boolean }`; initializes `maxHp`, `poiseMax`, `poise`, `status: { burn: null, bleed: null, gale: null, mark: null }`, `wallSlamCd: 0`, `boss: false`.
- `strikeEnemy(e, hit, dir, w)`:
  - Preserves instant wind-up break when `hit.damage >= d.poise` (D-29) AND tracks cumulative `e.poise` depletion (`hit.poise ?? hit.damage * 0.6`) so repeated heavy/wall-slam/riposte blows trigger a full **Poise Break** (`e.state = 'stagger'`, `e.poise = e.poiseMax`, emits `staggerBreak`).
- Wall-slam detection in `updateEnemy`: when shove/knockback with speed `>= 2.4` meets `solidAt` and `e.wallSlamCd <= 0`, sets `e.wallSlamCd = 20`, deals wall-slam damage & poise, and emits `{ type: 'wallSlam', id: e.id, kind: e.kind, x: e.x, y: e.y, dir }`.
- `foe-drawing.js`: handles `centipede`, `owl`, `scorpion`, `spider`, `bat`, and `xochitonal` cleanly!

### 7.4 `src/game/boss.js` (new)
- Exports: `BOSS_XOCHITONAL`, `spawnBoss(id, kind, x, y, rng)`, `updateBoss(boss, world)`, `strikeBoss(boss, hit, dir, world)`, `bossTelegraphs(boss)`, `validateBoss()`.
- **Xochitonal (Two Phases):**
  - Phase 1 (`100% -> 55% HP`):
    1. *Ford Charge* (`line`, width `28`, reach `130`, `telegraph: 48`, `lock: 22`, `active: 12`, `recovery: 54`, `damage: 20`): stops at tall basalt cover pillars! If `T.stone` hits a tall cover pillar (`cover`), Xochitonal crashes into the pillar, self-staggers for **90 ticks**, loses 45 poise, and emits `bossWallCrash`!
    2. *Sweeping Tail Lash* (`cone`, reach `62`, half `95°`, ground-swept with `shade`, `telegraph: 50`, `lock: 24`, `active: 6`, `recovery: 52`, `damage: 22`).
    3. *River Crest Ripple* (`ring`, `innerR: 28`, `r: 68`, `telegraph: 52`, `lock: 26`, `active: 8`, `recovery: 50`, `damage: 18`): rewards dashing inward for Ghost-Step!
  - Phase 2 (`<= 55% HP`, dramatic roar transition emitting `bossPhase`):
    - Adds *Twin Surge Lunge* (two sequential locked lanes with `>= 30` tick impact gap), *Calling the Crossing* (summons up to 2 `bat`/`spider` if fewer than 2 adds live, within token cap), and *Crushing Jaw Slam* (3 staggered circle telegraphs leaving guaranteed open pockets).
  - Every move passes `validateBoss()` (`minWarning >= 22`, `minTelegraph >= 40`, `recovery >= 40`).

---

## 8. VFX, Audio, Pixel-Art HUD/UI & Main Wiring (`@ui-juice`)

### 8.1 `src/game/vfx.js` (new)
- Owns all decorative combat juice on its own seeded RNG & visual tick clock (animates smoothly THROUGH hitstop!):
  - Weapon- and deity-tinted slash smears, elemental impact bursts (`fx.element_burst`), ground shockwaves (`fx.shockwave`), wall-slam stone splinters, poise-break shatter bursts, Ghost-Step turquoise afterimages + subtle dilation ring, ash-dissolve plumes, Spider web decals (`fx.web`).
  - Active enemy status visuals (rising embers for Burn, dark obsidian droplets for Bleed, swirling pale lines for Gale, hovering mirror-eye pip for Mark).
  - Crisp pixel floating damage & callout popups (`CRIT`, `WALL SLAM`, `STAGGER`, `GHOST-STEP`, `RUPTURE`, synergy names) drawn in `PALETTE` tones only (never `DANGER`!).
  - Dynamic transient combat lights fed into `renderer.render({ lights })`.
  - Atmospheric room-transition fade & whisper title banner (`"APANOHUAYAN — THE REED SHOALS"`).
  - Full `reduced` motion support (zero shake/kick, softer flashes, halved holds).

### 8.2 `src/engine/audio.js`
- Keep ALL existing `SHOTS` and offline rendering compatibility for `tools/clip.mjs --sound`.
- Add new procedural cues:
  - Weapons: `staffSwing1`, `staffSwing2`, `staffSlam`, `daggerZip1`, `daggerZip2`, `daggerRend`
  - Combat: `crit`, `wallSlam`, `poiseBreak`, `ghostStep`, `riposte`, `burnTick`, `bleedRupture`, `windGust`, `shadowEcho`, `synergy`
  - World/Boss/UI: `bossRoar`, `bossCrash`, `shrineChord`, `roomClear`, `eventChoice`, `uiMove`, `uiSelect`, `forgeTemper`, `chalchihuitl`
- `ambience({ fire, river, wind, mood })`: optional `mood` smoothly shifts ambient bed (Bardo hushed stillness, Near Bank/Shoals river+fire, Basalt Cairn hollow wind, Boss Ford deep river surge).

### 8.3 `src/game/hud.js` & `src/game/ui.js` (new) & `index.html`
- `paintHud(buf, s)` in `src/game/hud.js`:
  - MUST keep backward compatibility with `paintHud(buf, { hp, maxHp, wave, waves, hurtFlash })` and pass `tools/check.mjs overlay` (100% `PALETTE`, 0 `DANGER` pixels!).
  - Extended optional fields on `s`: `weapon`, `dodgeCharges`, `maxDodgeCharges`, `riposteReady`, `combo`, `chalchihuitl`, `boons`, `artifacts`, `synergies`, `boss?: { name, hp, maxHp, poise, poiseMax, phase }`, `depth`, `totalDepth`, `mode: 'bardo'|'run'|'arena'`.
  - Draws diegetic pixel-art Greenstone/Hearth health bar, Dodge/Ghost-Step pips, active weapon & combo flow meter, Chalchihuitl counter, Boss HP + Poise bar (when boss live), and Apanohuayan road progress nodes!
- `src/game/ui.js` (new) + `index.html`:
  - Cohesive pixel-art stepped-border overlays matching Chthonia's bone/parchment/obsidian-ink/turquoise palette (NEVER `DANGER` crimson!), full keyboard (`1/2/3`, `WASD/Arrows`, `J/E/Enter`, `Esc`) + mouse + gamepad support:
    1. **Boon Selection Overlay**: Deity crest icon, epithet, lore whisper, 3 cards with pixel icon, crisp 1-line effect, Synergy callout badge when pair completes!
    2. **Mythic Event Modal**: Title, primary-source citation whisper, atmospheric passage, 2–3 tactile choices with clear outcome preview.
    3. **Bardo Diegetic Prompts & Smith Forge Modal**: Contextual proximity prompt above pedestals/Smith/Chronicle/Gate; Smith modal to temper `sword`/`staff`/`daggers` with Chalchihuitl; Chronicle modal showing runs, clears, unlocked synergies, and controls.
    4. **Run Chronicle (Victory / Death Overlay)**: Route traversed, boons/artifacts/synergies forged, foes vanquished, Chalchihuitl carried home to Bardo, `"Return to Bardo"` / `"Descend Again"` actions.

### 8.4 `src/game/game.js`, `src/main.js` & Backward Compatibility
- **URL Flags:**
  - Default `index.html` (and `?mode=run`): starts in the **Bardo Threshold** (`bardo.threshold`) for the complete roguelite loop (`Bardo -> Apanohuayan 7-node descent -> Boons/Artifacts/Events/Elite -> Xochitonal Boss -> Dog Crossing Victory -> Bardo`). Players can freely test-move, swing, and dodge right inside the Bardo!
  - `?mode=arena`: starts directly in legacy `mictlan.apanohuayan.bank` 12-wave arena.
  - `?room=bardo|near_bank|reed_shoals|basalt_cairn|kin_fire|obsidian_spit|boss_ford`: opens directly in that room archetype (ideal for captures & visual verification).
  - `?weapon=sword|staff|daggers`: starts with that weapon equipped.
  - Preserve ALL existing flags: `?seed=`, `?calm=1`, `?paused=1`, `?demo=1`, `?mute=1`, `?motion=`, `?hud=0`, `?view=`, `?scale=`, `?res=`, `?fx=`, `?through=0`, `?telegraphs=0`, `?herolight=`, `?sword=0`, `?face=`, `?stride=`, `?dither=`, `?ambient=`.
- **Automatic Tool Compatibility Bridge on `window.__game`:**
  - Keep every existing method/property on `window.__game` (`ready`, `state`, `view`, `views`, `fxNames`, `loop`, `renderer`, `audio`, `player`, `sim`, `world`, `motion`, `setMotion`, `boot`, `info`, `foesHidden`, `heard`, `step`, `pause`, `setView`, `capture`, `dangerNear`, `teleport`, `autoplay`, `stage`, `restart`, `input`).
  - If `window.__game.autoplay(name)` or `window.__game.stage(hero, foes)` is called while in the Bardo hub (`world.room.isHub`), `game.js` automatically switches into `near_bank` arena mode first! This guarantees unmodified `tools/play-check.mjs` and `tools/seen-check.mjs` pass seamlessly while players opening `index.html` experience the Bardo Threshold hub!
  - Additional verification hooks on `window.__game`: `run`, `enterArena()`, `enterBardo()`, `enterRoomArchetype(archetype, opts)`, `equipWeapon(weaponId)`, `grantBoon(boonId)`, `grantArtifact(artifactId)`, `openBoonDraft(deity?)`, `openEvent(eventId)`.
