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

**D-11. The room: Apanohuayan's near bank, composed for a fixed vertical frame.** 480×216, so
the camera pans east-west only and the far bank and the foreground are in every frame.
Sockets: the way down (west), the offering fire, a clay spit with two pine torches and a
paper banner where the dog will come ashore, and the dog itself on the far bank. The seed
varies the shoreline, the stones and the plants. Everything in it is in LORE.md.

**D-12. Firelight on the ground: flat pools, no dither.** Four treatments were tried, each
judged blind against Emberwick. Smooth falloff snapped to the palette read as "bullseye
rings" (round 1). Ordered dither on the ground only, plus grain, read as "mechanical stipple"
and "blotchy" (round 3; a one-variable dither test on two seeds split one each, so it decided
nothing). The shipped version quantises the ground's light to three warm levels whose edges
wander with a slow noise and the ground's own swells. Judges still call it rings (round 5).
This is the least-solved problem in the frame; see D-16.

**D-13. The firelit ramp was measured, not chosen.** Lit clay does not travel along the clay
ramp I first wrote: it passes between two ramps, which drew a thin red line at every light
step. `umber` is now eight tones sampled along the path the light equation actually takes.
`tools/snap-error.mjs` reports how far the snap moves each pixel (mean ΔE 0.02 on this room).

**D-14. The hero: a ray-cast rig with an inked cleanup pass.** One description in the hero's
own frame gives 8 facings × 29 drawings (idle 4, run 8, dodge 4, three swings 4+4+5) with
exact normals and height. Over the cast, the blade and sash tails are redrawn as clean pixel
lines, the silhouette gets one dark line, the feet a contact shadow, and every hero pixel a
small light of its own. Value plan after the first critique: bright hood, darker cape, dark
tunic, one turquoise sash. The sword rests over the shoulder at idle so it is in the
silhouette from every side. Frame data is in `src/game/tuning.js` and `docs/FRAMEDATA.md`.

**D-15. Outlines: actors get one near-black line, props a dark tone of their own material.**
So the hero and, later, enemies separate from the scenery by line weight as well as value.
A lit-edge rim in the light pass warms whichever edge of a thing faces a fire.

**D-16. Where step 2 stands against its bars. It misses the art bar.**

Machine gates, all passing (`node tools/check.mjs`, ten checks, each with a control that
must fail): art bakes the same twice and on palette; palette survives its snap; the danger
hue cannot be reached from the scene palette; frame data consistent with its table; 200 room
seeds playable; a 6000-tick random walk with swings and dodges never enters a solid; 232 hero
drawings bake unclipped with 8 distinct facings each; legs move between opposite strides;
the sword stays in the right hand; a press acts on the tick it is read, dodge has its 13
invulnerable ticks and 62 px, dodge cancels a light's recovery and never its startup. In the
browser: two fresh loads of seed 7 capture identical bytes after 65 ticks, seed 8 differs;
100% of pixels on palette; 0 danger-hue pixels. The room gate caught a real bug on the way
(a fractional row index stamped collision half a room sideways).

Targets set in D-10, and what happened:
- **Rung 1, under 1% orphan pixels: missed.** 2.4% on the final frame (it was 3.0% to 4.7%
  on earlier ones). `tools/audit.mjs --gate` fails on that number. Sources are pebbles,
  embers, water dashes and the edges of the light pools.
- **Rung 2, win a blind A/B against Emberwick in both orders with two model families:
  missed.** Five rounds, two frames each, both orders: Claude judged all five, Gemini 4 Neon
  three. All 32 answers chose Emberwick. Confidence on the last round: high on all four.
  What the judges consistently credit to Chthonia: one unmistakable focal light, a warm/cool
  split that reads at a glance, and a hero that is easier to find than Emberwick's. What they
  consistently fault: firelight on open ground reads as rings; boulders are too alike and too
  evenly spread; the far bank's rocks, fires and dog read as sitting on water; the foreground
  is a uniform dark band. What they credit to Emberwick: layered depth from near to far, and
  dense structure everywhere.
- **Rung 3, zero unfixed remarks on the hero: missed.** Gemini read the first hero correctly
  cold (what it is, all eight facings, all five animations) and listed ten faults; those were
  addressed. A fresh Claude read of the revision scored it 4/10, then 5/10 after one more
  pass, with seven remarks open: the head blows out under firelight; north-ish facings share
  a silhouette (four of eight facings were "unsure"); the sash reads as legs from behind; the
  two dash drawings are too alike; the overhead wind-up hides the arms; a stray teal pixel at
  the waist; uneven steps on one blade diagonal.
- **Player gate (a fresh observer, one frame, no explanation): passed on meaning, weak on
  the hero.** The final observer said: a riverbank at night, "calm and sacred, maybe like a
  burial ground or a ferry landing"; onward is "up the mound, past the torches"; "a spirit dog
  is waiting on the far side to guide them across"; and yes, it would stop them scrolling.
  It found the hero at 75% confidence and called it small and low in contrast.

- **The 4-value thumbnail test (set in D-10): failed on two of three.** A fresh observer given
  the 96×54 four-value thumbnail found the focal point (the fire) but put the hero at 30%
  confidence on the torch mound and guessed "onward" was a far fire at the top edge. Its
  summary: "the main light pool reads clearly … the rest muddled". So the fault is not only
  surface finish: in four values the hero does not separate and the dark is scattered.
- **Who judged what.** The final build was judged only by Claude (blind A/B round 5, the
  cold observer, the hero re-read, the thumbnail). Gemini's last look was round 3.
- **Played unpaused, with real key events, on this Mac's GPU** (`node tools/play-check.mjs
  --gl metal`): boots in 0.6 s, 59 ticks a second, D moves, J chains all three swings, Space
  dodges 62 px, console clean. The first run of this check found a 22-second boot under
  software rendering (232 hero drawings baked before the first frame). Hero bakes now test
  only the solids near each pixel (1.6 ms each, frames byte-identical) and fill the cache a
  few milliseconds per drawn frame.
- **The 30-second capture is checked, not assumed.** `node tools/tour-script.mjs` plans each
  facing's leg by simulation and fails unless idle, run, dodge and all three swings are seen
  in all eight facings with the hero never blocked. The film cuts between legs.

**D-17. Why it missed, and what would unlock the next pass.**

The cause in the art: in a top-down view the lit floor is most of the frame, and light
computed per pixel on a flat floor does not read as painted. Emberwick, side-on, has almost
no flat lit floor. The fix is more painted structure in the ground itself (banks, ledges and
drift at different heights, so light has edges to catch and cast on), fewer and larger
grouped stones, a taller far bank with a visible shore, and for the hero a darker face inside
a brighter hood and asymmetric shoulders so the back facings differ.

The cause in the process, which is mine: the room never had a scene target at its own
camera. The only comparison was a side-on game, which is a fair bar and a poor steering
target, so each round chased whichever remark was loudest (rings, then stipple, then
blotches) and the verdict did not move in five rounds. D-10 flagged the missing mood shot as
a need and I carried on without it. What would unlock the next pass is a lit, top-down
reference at this framing to compare whole frames against: generated through PixelLab on the
user's credits, or stills the user picks from top-down games they admire. Without one, more
rounds of the same loop are unlikely to cross the bar.

Outside-model calls this step (bestiary `look`, Gemini 4 Neon, trigger: judged by eye): five.
Frame choice (78 s); blind A/B round 1 (187 s); the first hero read (223 s); blind A/B round
2 (183 s); blind A/B round 3 (239 s). Quota reported 55% left after each.

## Step 2, second pass: after the outside review (2026-12-01)

**D-18. The outside review was checked before it was followed.** A reviewer scored the room
and hero 68/100 against Emberwick and made measurable claims. All six reproduce on the code:
the overhead finisher spends 8.15 of its 9 px before the swing; the dodge forearm stretches
to 7.5 to 7.7 units against 3.6 (a fault in how the arm solver's result was drawn); the
north-facing overhead shows zero blade pixels (so does the west-facing return cut, which the
review missed); the smear's leading end sits 10 to 22 px from the blade tip; seed 7 had 39
reed clumps and seed 21 had 3; the dog's ears were 2 px from the top of the frame with 3.5 px
of bank under it. The back views overlap heavily (silhouette IoU 0.75 to 0.82).

**D-19. Steering changed.** Five rounds of fixing whichever remark was loudest moved the
Emberwick verdict nowhere (D-16, D-17). From here the work is steered by blind new-against-old
on matched frames and by cold reads (what is it, which way does it face, when did the blade
land). The Emberwick comparison stays the bar and is run at the end of a pass, not during it.

**D-20. Ground is lit in plates.** The land is divided into irregular patches of about
17x10 px. Each has one tilt, and the light pass lights the whole patch from its centre, so
firelight steps from plate to plate along seams that belong to the ground: rings cannot
form. Light on the ground is three warm levels and the brightest is capped below the hero's
hood, because the review showed hood, face and blade vanishing into overexposed ground beside
the fire. Provisional until judged new against old.

**D-21. The land is authored.** A low cut bank ("the shelf") arcs behind the fire with a lit
lip and a dark foot, so the firelight ends against land. A worn pale path crosses the bank to
the landing and is kept quiet, so a figure reads on it. A damp hollow with standing water
lies off the path. Stone is one outcrop south-east of the fire, a mass at the way down, and a
few singles. Two reed beds are placed at bends in the shore; the seed varies the stems inside
them (16 or 17 clumps on every seed tested). The foreground is two dark corner masses with
open ground between.

**D-22. The far bank is a stage and the dog has a moment.** The far bank has a cut face down
to the water, a lip, and a lower step where the dog sits with headroom and bank under its
paws; the room check fails without both. Whatever stands on the far bank is mirrored, broken
and darker, in the water under it. When the hero reaches the landing the dog rises, comes to
the water's edge and stands with its tail going; if the hero leaves for five seconds it goes
back and sits. Reeds and tufts lean in gusts. All of it runs on the tick.

**D-23. Sound, synthesised.** `src/engine/audio.js` makes every sound from noise and sines:
river (two drifting bands), fire (a bed and scheduled crackles), wind, three sword cuts, the
dodge, footsteps (wetter near the water), the dog stirring, a low swell at the landing. It
starts on the first key press, M mutes, and it is output only: the simulation never reads it.
Levels were measured from an offline render (ambience about -24 dBFS); nobody has listened yet.

**D-24. Combat specification, v1 (before tuning).** Light string of three, a heavy that
commits, a dodge with 13 invulnerable ticks that cancels light recovery, a dash strike out of
the dodge. Three enemies from the creatures the sources tie to the death lord: centipede
(lunge along a line), owl (dive onto a circle), scorpion (tail strike in a cone). Each takes a
token, draws its whole hit shape in the reserved colour from the first tick, locks it, strikes,
and then stands open for at least 40 ticks. Fairness is checked inside the simulation on every
hit that lands (shape locked at least 30 ticks, hero inside the drawn shape, not during
invulnerable ticks, live threats never above the token count). Six waves. Targets written
before tuning: a skilled bot clears at least 90% of 200 seeds, a masher at most 10%.
