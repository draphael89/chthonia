# Decision log

Newest last. Each entry: what was decided, why, what it rests on, and how sure. Look
decisions name the comparison, the frames, the judges and the confidence, so the next person
can tell a strong call from a coin toss. "Provisional" means no blind verdict yet.

## Step 1: design, sources, repo

**D-01. Step 1 runs straight into step 2.** The brief says to stop for review at the end of
each step, and lists a deploy, a still and a 30-second capture as what to send. Step 1 makes
none of those, so I read the stop as applying to steps that produce a build. The design,
lore sheet and this log were sent as soon as they existed, and work continued. Nothing was
pushed or made public. If this reading is wrong, the cost is that step 2 is reviewed
together with step 1.

**D-02. What was taken from the starter.** The seeded RNG, the pixel buffer, the palette
snap and lookup table, the fixed-step loop, action input, the art registry and previews, the
static server, the headless capture tool, the PNG codec and the blind A/B, side-by-side and
frame-stats tools. Left behind: its dungeon generator, tiles, props, hero, bake worker and
gallery page. Its renderer was replaced (D-06).

**D-03. Emberwick is studied, not copied.** Its repo has no license. The teardown took
techniques and numbers (dither off, a 72-colour palette per area, fog by depth, a dark
self-lit hero, hitstop of 3/5/8 frames); no code, palette, character or room was taken.
Where it can be beaten: its lights have no height and cast no shadows on relief, each area is
one hue family, the hero is 16 px, and it has no water.

**D-04. Internal resolution 384×216.** Compared blind against 480×270 on the same block-out
room (seed 7, hero beside the fire), both shown at 1920×1080. Judges: a fresh Claude agent
and Gemini 4 Neon, each seeing both left/right orders. All four answers picked 384×216:
the hero is found faster and the scene fills the frame. Confidence: medium (Claude), not
stated (Gemini). Both noted the tighter frame cropped the exit and shows less approach
distance. So the room is composed for this frame with the exit inside it, and the choice is
re-tested with enemies in step 3. `?res=480x270` keeps the other frame one flag away.

**D-05. Nine places on a road.** The sources do not give nine agreed levels (LORE.md). The
game walks Codex Vaticanus A's eight places in order, ends at Sahagún's Chicunauhmictlan,
and says so. The first biome is Apanohuayan, the water passage. This follows Vaticanus A;
Sahagún puts the river last, and the game's last place is that river.

**D-06. Renderer: shadows from a ground-space occluder map.** Every prop declares the
ellipses it stands on and their height; the room bakes them into a height-and-id map, moving
actors add one ellipse each, and the light pass marches that map toward each light. An id
per caster stops a thing shadowing itself. Chosen over marching the screen-space height
buffer because it has no view-dependent artefacts and costs one small texture. Also added: a
third G-buffer plane (specular, material, gloss), water as a material with animated normals
and light streaks, ground mist that tall things stand out of, a flame halo, contact shade,
a cool fill, and an overlay pass for colours that must not be snapped. Each has a flag
(`?fx=-shadows`). Their settings are provisional until each has a verdict below.

**D-07. The danger hue is outside the scene palette.** Cochineal crimson (six steps) is used
only by enemy telegraphs. It is not in the lookup table, so no lit surface can snap to it,
and it reaches the screen only through the overlay pass. `tools/audit.mjs --gate` fails any
frame without a telegraph that contains it.

**D-08. The hero is not Mexica.** They come from the Bardo and walk Mictlan as a guest, so
their dress borrows from no one tradition: a pale mantle, dark wraps, one turquoise sash.
Turquoise is the hero's colour and the colour of precious things; nothing hostile uses it.

**D-09. No marigolds, copal or xoloitzcuintli in Mictlan.** The research found none of them
in the passages on the dead (LORE.md, "Where popular accounts differ"). The dog is small,
furred and tawny with a cotton collar. Torches and incense are pine.

**D-10. Art bar raised (user, 2026-11-30): "immaculate… pixel artists must salivate".** The
ladder, with judges and targets written before any result:
- Rung 1, pixel discipline as gates: `tools/audit.mjs` on real captures. Target: under 1%
  orphan pixels, 100% on palette, hero the highest-contrast shape in grey.
- Rung 2, cinematography before pixels: a 4-value thumbnail and a colour script first; light
  designed as key, fill and rim; shadows, specular, depth planes. Target: a fresh observer
  names focal point, hero and exit from a 96×54 4-value thumbnail; the frame wins a blind
  A/B against Emberwick stills in both orders with two model families.
- Rung 3, the cleanup pass: authored pixel corrections over the rig on every hero key pose,
  holds and smears charted per frame. Target: two outside judges choose their own 8× crops
  and leave zero unfixed remarks on orphans, banding, jaggies or pillow shading; then the
  user's own blind pick at the gate.
Known risk, said before starting: a code-painted 26 px hero at this bar has no existence
proof. Emberwick's hero is a 16 px silhouette.

## Step 2: one room and the hero

(entries follow as they are decided)
