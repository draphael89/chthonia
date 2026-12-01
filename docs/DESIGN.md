# Chthonia: one-page design

A browser action roguelite. You are one of the dead. You wait in the Bardo, and from it you
walk down into the lands of the dead of other peoples, starting with Mictlan. You die, come
back, and go again stronger.

## The three feelings, in order

1. **Every screen is worth stopping for.** Art leads. A still from any room sells the game.
2. **Every hit lands and every death is yours.** Attacks read before they hurt; your swing is
   heavy and exact; when you die you know what you should have done.
3. **Every run surprises you.** Things you picked up meet and do something neither promised.

## The frame

- Top-down three-quarter view. 384×216 internal, whole-number upscale, 16 px ground grid.
  Chosen blind over 480×270 by two judges in both orders (decision D-04).
- The hero is about 26 px tall, 12% of the frame's height. Rooms are a little larger than
  the screen, so the camera barely moves and every frame is a composed one.
- All art is painted in code, lit with normal-mapped fires that cast shadows, and snapped to
  one palette per biome. No sprite sheets.

## The loop

Bardo (hub) → pick a weapon → descend through a biome's rooms → boon, artifact or rest
between rooms → elite → boss → die or finish → carry what you found home → the smith, new
unlocks → again. A run is seeded: the same seed gives the same rooms, enemies and offers.

## Combat

- Fixed 60 Hz. Verbs: move, light attack, heavy attack, dodge. Every verb has frame data
  (startup, active, recovery, cancel windows) in one file, `src/game/tuning.js`, and
  `docs/FRAMEDATA.md` is generated from it. Animation frames are the frame data.
- Dodge has invulnerable frames and cancels the recovery of light attacks. Heavies commit.
- Hits scale hitstop, flash, shake and sound by tier. A reduce-motion option halves them.
- Enemies telegraph every attack in one reserved colour, cochineal crimson, which nothing
  else in the game may use and which is drawn outside the palette snap so light cannot make it
  by accident. Enemies attack by taking tokens, so few threats are live at once.

## Systems (few, deep)

- **Weapons** (sword first; staff, daggers, bow unlock): each has its own light, heavy, dodge.
- **The smith** in the Bardo upgrades a weapon several times; each upgrade changes a verb.
- **Boons**: a deity offers three; each changes a verb for the run.
- **Artifacts**: passive, stacking, found in rooms and secret places. Pick up, it works.
- **Shared language**: every boon and artifact is built from the same triggers (on hit, on
  dodge, on kill, on heavy) and effects (burning, bleeding, knockback, mark), so pairs
  combine without special cases. A few named synergies are hidden for players to find.
- Each one reads from its icon and one line. Anything that needs a paragraph is cut.

## The world

- **The Bardo**: the waiting place. Quiet. Nothing is fought there. It grows as you progress.
- **Mictlan**: nine places on a road, not floors of a tower (see `docs/LORE.md` for what the
  sources say and what is ours). First: Apanohuayan, the water passage, a dark river bank.
  Second (step 5): Tepetl Imonamiquiyan, where the mountains meet.
- Mictlan has no light of its own. The only fires are what your kin burn for you. That is
  the art direction: cold dark, sparse warm fire, long shadows.
- Boon-givers for the first biome: Xiuhtecuhtli (fire: burning), Itzpapalotl (the obsidian
  butterfly: bleeding), Quetzalcoatl as the wind (knockback). Enemies are the creatures the
  sources tie to the death lord (owl, centipede, scorpion, spider, bat), never the dead.

## Bars (each one is a command or a blind test)

- **Art**: judged at 1× in context. Blind A/B against Emberwick stills, silhouette and
  grey-value sheets, a 4-value thumbnail test, a pixel audit (orphans, palette, danger hue).
- **Feel**: a press shows on the next tick; frame data table in the repo.
- **Fairness**: every enemy attack telegraphed, long enough to react to, punishable.
- **Challenge**: a skilled bot and a masher each play 200 seeds. Targets, written before
  tuning: 90% and 10% clear on the first biome.
- **Builds**: simulated picks; a pick in most winning runs is dominant and gets fixed.

## Order of work

1. Design, lore sheet, repo. 2. One room and the hero, shown for go-ahead. 3. Combat in that
room. 4. The loop: rooms, elite, boons, artifacts, Bardo, smith, a second weapon. 5. A second
biome and its boss. Each step ends with a still, a 30-second capture and the decision log.

Open, decided when their step arrives: currencies, enemy designs, the boon and artifact
lists, the Bardo's residents.
