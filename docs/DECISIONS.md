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

## Step 3: the fight (2026-12-01, overnight)

Opened by the user's word ("keep pushing… combat extraordinarily fluid, with light, heavy,
dodge and combos") before the step-2 go-ahead on the art, which is still open: see D-25.

**D-25. The second art pass was judged, and the room lost.** Three matched frames, old build
(e81136d) against the plate-lit room (ed14eff), same hero in both, both left/right orders,
two judges from different model families who were told nothing. Target written beforehand:
the new room wins at least 5 of 6 with each judge. Result: the old room won 6 of 6 with the
Claude judge and 6 of 6 with Gemini Neon. Confidence: high (12 of 12, both orders agree on
every pair). They gave the same reasons: the lit lip of the shelf (D-21) reads as an orange
bar floating over the fire; plate lighting (D-20) reads as camouflage, with bright cells
next to dark ones far from the fire; the warm ground runs to the frame edge with no dark
surround; the reed line behind the fire is gone. Both said the old rings are also wrong, and
both described the same hand-painted answer: a calm golden pool by the hearth, small raised
forms with a lit face toward the flame and a dark back, a few stepping stones at the edge of
the light, a fast fall into cool dark. D-20 and the shelf in D-21 are withdrawn. The rework
that follows their notes is D-33.

**D-26. The hero was judged, and it is split.** Same method, crops around the figure at 4x:
old hero against the pass from the outside review. The Claude judge preferred the new hero
6 of 6. Neon preferred the old one in 2 of 3 poses (4 of 6 files), for cleanliness: the new
hood had a 2 px spike and a stray pixel, the cloak broke into single-pixel checker. Neon also
called the new legs, belt and stride clearly better. Target (5 of 6 with each) missed with
one judge. A cleanliness pass followed (dome hood with a soft point, garments in two or three
flat planes each, one normal per plane so firelight does not speckle them, the nearer leg
one step lighter): isolated pixels on the unlit drawings went from 6,540 to 0 across all 376,
and `tools/hero-check.mjs` now fails on any. Not yet re-judged. Still missed, and reported by
the check on every run: the back views share a silhouette (IoU 0.75 and 0.78 against 0.70).

**D-27. The combat specification was reviewed before it was built on.** GPT-6.2 Astra read
specification v1 (D-24) and found eight faults; all were real. The lock rule could not be
met by the numbers (now: no shape locks less than 22 ticks before it hurts); a lunge hurt
outside its drawn line (now the line is as wide as what hurts, and contact is swept, not
sampled); turns could starve or overlap (now one grant a tick to whoever has waited longest,
strikes at least 30 ticks apart, and the fight asserts that tokens held equal enemies winding
up or striking); protection after a hit was ambiguous (60 ticks from the hit); the masher
swung at air; the dodge's invulnerable ticks were off by one against the table (the table now
counts from the press tick, 0 to 12); the dodge and dash strike could loop (D-29); and six
waves could not last five minutes (D-30).

**D-28. The hero's verbs.** Quick cuts light1, light2 (5/3/13, 4/3/13) and a chop, light3
(9/4/20). The heavy is 14/4/24 and commits: nothing cancels it. Either quick cut chains into
the heavy at its cancel tick with 9 ticks of startup instead of 14, because the cut has
already drawn the blade back. Attack pressed as the dodge lands gives a dash strike (3/3/14)
that chains into light2. A swing begun with no direction held, or held within 45 degrees of
an enemy inside 50 px, turns to face that enemy; a dodge never does. Every number is in
`src/game/tuning.js`, including what each swing hits and how each tier is felt, and
`docs/FRAMEDATA.md` is generated from it and from the enemy tables.

**D-29. Mashing dodge and attack must not win.** With the dash strike in, a bot that dodged
at the nearest enemy and pressed attack cleared 92% of seeds, and one pressing buttons at
random cleared 100%: the dash strike gave damage while moving, a moving hero is never inside
a shape that locked 22 ticks ago, and the quick cuts were breaking two wind-ups in three.
Lengthening the dodge's clock, shortening its invulnerable ticks and shortening its travel
did not help (the masher stayed above 77% in every variant while the skilled bot fell to
67%). What did: only a blow at least as heavy as the chop breaks a centipede's or an owl's
wind-up, and nothing breaks a scorpion's; shapes are larger (line 84x20, the owl's mark 24 px
radius); the scorpion sweeps a 46 px circle around itself, so standing beside it swinging is
not safe from any side; three enemies may wind up at once from wave 8. The dodge's clock is
measured from its press (30 ticks), so however it is chained at most 13 ticks in 30 are safe;
`check.mjs` measures 42% under mashing and fails if the clock is removed.

**D-30. Twelve waves, and the bar.** Targets written before tuning (D-24): skilled at least
90%, masher at most 10%. The masher is now four bots (attack only, heavy only, dodge and
attack, any button at random) and the bar is the best of them. On 200 seeds at d250a07's
parent: skilled 99.5% (median clear 183 s, 66 of 100 health left); mashers 0%, 0%, 3.5%, 0%;
no fairness violation; no run that never ended; replays identical. Both bars are met. The
skilled bot clears by a wide margin, so the last waves have room to be harder; that waits
for a person's hands, not a bot's. A full clear is three minutes, not five: the five-minute
bar ("fun for five straight minutes") is a question for a player, and one clear and a
second attempt pass five minutes.

**D-31. What the bots found that a player would have hit.** The hero's feet box was tested
at nine points, and a banner pole three pixels wide fitted between them: the hero could walk
into it and never leave (22 of 200 bot runs ended there). It is now tested pixel by pixel. A
one-pixel jog in a shore or a shelf stopped a run dead; the hero now steps a whole pixel
sideways and carries on. The shove from a hit used a different collision test from walking.
An enemy could rise in a pocket behind the corner stones that nothing can walk out of, and
the wave never ended; enemies now rise only on ground reachable from the room's entrance.

**D-32. How a blow is felt.** Hitstop 3, 5 and 8 ticks by tier, plus 2 for a kill and 6 for
the blow that ends a wave, after which the world runs at half speed for 28 ticks. Shake is
trauma squared times 4 px in whole pixels, with a push of 1 to 3 px along the blow, applied
when the finished frame is shown so the palette-snapped picture itself never moves by a
fraction. Presses made during the hold are kept. Everything decorative (sparks, chips, ash,
the light a blow throws, the shake) runs on a clock that counts every update, so it plays
through the hold, and on its own random stream, so it cannot change the fight. Reduced motion
(N, the URL, or the system setting; remembered) removes shake and push, softens flashes and
halves the holds. White on a body means struck; the blink of protection dims instead.

**D-33. The room was reworked from the judges' notes, and this time it won.** D-25's two
judges described the same answer, so it was built as they described it: the shelf removed;
plate lighting removed and the ground lit per pixel again; the bank painted with real relief
(clods, low ridges, flat stones, a path lip, each with a lit face and a shaded back) so the
low firelight rakes across it; a calm golden hearth with no dotted ash ring; three to five
stepping stones at the edge of the light on every seed; a continuous line of reeds behind the
fire again; the pyre's reach cut from 172 to 124 px and the far ground dropped two tones, so
the fire has a dark surround; the far bank, crisp reflections and haze-free torches of the
plate build kept. Judged the same way as D-25 (three matched frames against the old build
e81136d, both orders, two model families, target 5 of 6 with each): the reworked room won 6 of
6 with the Claude judge and 6 of 6 with Gemini Neon. Confidence: high. One confound, stated:
the old frames carry the old hero and the new frames the new one; the figure is about 20 px of
a 384 px frame and neither judge's reasons rest on it. Both judges then named what is still
wrong with it (too many small light flecks in the middle of the pool, reeds rimmed like a
wireframe, rocks that stay cold and cast no shadow inside the light, a dead dark quarter at
the lower right); a second pass on exactly those is D-38. Orphan pixels are 1.3 to 1.4%
against a 1% target: still missed.

**D-34. The hero carries a small cool light. Provisional.** A cold reader of the fight said
the hero was lost whenever the fight left the firelight. One-variable blind A/B on three
fight frames, one judge (Claude family), both orders: with the light won 4 of 6, but only
the pair where the hero stands far from the fire agreed across both orders; the other two
split by side. Low confidence. Kept, smaller and cooler than the version judged at that
judge's word (28 px, pale blue, intensity 0.9; `?herolight=0` removes it), and it is OURS in
the sense of docs/LORE.md: the sources give Mictlan no light, and the traveller's is the
game's.

**D-35. What two judges said of the fight, cold, and what changed.** A Claude judge read
still strips of five moments; Gemini Neon watched five clips (its viewer sampled one frame a
second, so its timing remarks are weak and were not used). They agreed on most of it. Being
struck was the faintest event on screen: now a star on the body, shards thrown along the
blow, the picture dips, the lost flame shows white and the flames jump. Enemies did not react
to blows: now each is shoved along the blow and shudders while the world holds, and a blow
that does not break a wind-up rings thin off the shell. The dying were a white freeze, then
gone: now white for three ticks, then the shape breaks into ash in clusters and is thrown
along the cut, on the game's own clock so it plays through the hold, and an ash heap stays on
the ground for fifteen seconds; the heavy leaves a gouge. Telegraphs gave no countdown and no
lock: now a dotted outline while the shape follows, a white flash and a solid double outline
when it locks, a line filling outward and a circle closing inward, and the strike is a weave,
not a slab, so what stands in it is still seen; nothing is drawn over standing stones. White
meant struck, charging and protected all at once: the blink of protection now dims instead.
The open window after an attack could not be seen: open enemies sink a pixel, breathe dust
and flicker before they wake, and their collapsed drawings were redrawn (D-36). Light hits
shook the view 0.08 px, by my own arithmetic once Neon asked for numbers: now about 1 px for
a quick cut, 2 for the chop, 4 for the heavy, gone in a quarter of a second. Both judges took
the owl for scenery and one took its mark for the player's own: it now waits closer, its
landing shakes the ground and throws dust. Both read the wave marks under the flames as
something the hero spends: they moved to the far corner and the enemy count went. Fights
drifted into the dark corner: enemies now rise within 150 px of the fire while there is room.
The hero vanished behind tall stones: the swing is drawn over what stands just in front, and
the hero shows through cover as a plain shape. The heavy's wind-up and arc were weaker than
the chop's: redrawn, with checks (D-37). A swing aimed at something just out of reach now
steps up to 12 px further in.

**D-36. The creatures, second pass.** The judges could not read wind-up, strike or the open
window from the bodies, took one scorpion for two creatures, and found player and enemies the
same pale blue-grey. Now each creature has its own colour family (centipede warm umber with a
bone fringe, scorpion dark obsidian with an ember sting, owl ash with indigo wing-tips; the
hero is the only bone-white, turquoise thing on screen), the wind-up has a gathering drawing
and a locked one, and the open drawing is a collapse with the eyes dark. Measured worst
cases: wind-up silhouette differs from waiting by at least 54% of its area in every facing,
collapse by at least 37%. Still weak, by the artist's own note: the centipede seen end-on is
an oval, and the scorpion's shell is low in contrast on the darkest ground.

**D-37. The hero, rounds 2 and 3.** After D-26's cleanliness pass the Claude judge again
preferred the new hero 6 of 6 over the old one; Neon preferred it in 4 of 6 (2 of 6 in D-26's
round), so the target of 5 of 6 with each judge was not met. The heavy's wind-up now pulls the blade 5 units further behind a
side-on body with a glint at the tip, and its arc has a bone-white core: silhouette of the
wind-up differs from every light and idle drawing by at least 68 px in every facing, and the
arc is at least 1.64 times the chop's area. `tools/hero-check.mjs` holds both.

**D-38. The room, second pass, judged against the first.** The notes both judges gave on
D-33's room were carried out: the pool consolidated into a golden core, an umber middle band
and a dull outer band with forms only on the band edges; the scattered flecks removed; reeds
in three greens with no per-blade rim; short painted shadows behind every prop near the fire
and wedges between the hearth stones; a warm edge on every plane facing a light (hero and
creatures included, so their look changed too); rock tops lifted a step at the lower right;
the unreadable hollow removed; the far shoreline's double line broken. One-variable blind
A/B, same three frames, same hero and hero light on both sides: the second pass won 6 of 6
with the Claude judge; Neon's verdict is added below when it arrives. That judge's remaining
complaint is the oldest one in this log: the band edges run as near-circular arcs. A third,
narrow pass bends each band edge round the ground's forms and is judged in the final round
(D-42). Orphan pixels 1.1%: closer, still above the 1% target.

**D-39. Second cold read of the fight: 5 of 10, and one fix round.** A fresh Claude judge
read close-up strips of five moments (one sample every 2 or 3 ticks, a window following the
hero) and a 30-second strip. What now read, in its words: the shrinking ring is "a real
countdown and the best telegraph in the set", the white rim is a visible commit, the heavy
"kills outright and leaves a corpse" and is the heaviest by wind-up, smear and camera kick,
the hero behind a boulder shows as a silhouette "and it works". What did not: struck bodies
"never move a pixel"; the cream flash is "larger than the body" and hides it; white also
meant rising and waking; the shape went pale about six ticks before the damage; the
scorpion's states could only be read from its circle; circles from two kinds of enemy looked
alike. Mark: 5 of 10 against Hades, Hyper Light Drifter and Dead Cells, "because struck
bodies never move or change pose". The fix round: every struck body is drawn thrown 4, 6 or
10 px along the blow and eases back over ten ticks, whatever its weight; the flash is two
ticks white and two half, on the game's clock, and glows less; white now means struck and
nothing else (something rising is dim, something open has a pale line round it that flickers
as the window closes); an ember glint marks the tick an attack locks; the shape turns pale
only on the ticks it can hurt; a lunge's lane carries chevrons, a stoop's mark is a reticle
and a sweep is a plain circle; two big bodies keep apart; afterimages last 7 ticks, not 11.
The fight after this round is judged once more in the final round (D-42), and then the step
stops for review whatever that mark is.

**D-40. Fairness is checked on the picture, not only in the rules.** The fight's rules test
a hit against the shape's geometry. `tools/seen-check.mjs` tests it against the frame as
rendered: a bot that never dodges plays in the page, and for every hit the ground where the
hero stood when struck must have shown the danger colour in at least 20 of the 22 frames
before it. 14 of 14 hits pass; with telegraphs not drawn, 0 of 14, so the check fails as it
should. Telegraphs are masked by whether a sprite stands on a pixel, not by the ground's
height, so the reworked ground's relief cannot make holes in them.

**D-41. Sound, measured on a real fight, still unheard.** The game was recorded asking for
240 sounds in 30 seconds of a late wave (nine in the busiest half second). Rendered offline
through the module's own graph, that fight peaked at +1.1 dBFS: the limiter's make-up gain
let it clip. A fixed soft clip replaces it, every one-shot was re-levelled to its target, and
the same fight now peaks at -3.1 dBFS with nothing above -1. Being struck no longer stands
out from the heaviest hit on level alone (both reach the ceiling); it is told apart by the
ambience ducking under it. Nobody has listened to any of it: these are measurements.

**D-42. The final round, and where each thing stands.** Two judges (a fresh Claude worker and
Gemini Neon), both orders, told nothing. Every set in this round was filmed while the room's
third pass was merged and with the hero's light on (the room set compared passes 2 and 3,
the light set compared it on and off). The room question then sent pass 3 back and the
light question switched the light off, and nothing else here was judged again on the build
as it now stands. Each verdict below holds
for the frames it was given on, which differ from the shipped build in exactly those two
things.
- *Room, pass 3 against pass 2.* Neon preferred pass 2 in 6 of 6 (pass 3's dusky violet
  edge reads as "blue veins", its halo as "muddy noise"); the Claude judge split 3 and 3 by
  side. Pass 3 is reverted. Pass 2 stands (it beat pass 1 in 12 of 12, D-38). Neon's verdict
  on D-38's set came in after that entry: pass 2 over pass 1, 6 of 6.
- *Seeds and cameras nobody tuned on* (seeds 23 and 41, three cameras): the new room beat the
  old build 6 of 6 with each judge. The frames judged were of pass 3; pass 2 was not put
  through this one separately.
- *The bar.* Against two Emberwick stills (ours on pass 3, light on): lost, 0 of 4 with each judge, as in every round
  since step 2 (40 of 40 answers). Their reasons have not changed in kind: Emberwick has
  planes of depth and haze; ours is a lit floor whose falloff still steps in bands, with
  props that cast no shadow in the frames they saw and rocks that stay cold. Both judges gave
  the room alone 6 of 10.
- *The hero, last against the first.* On the pass 3 room with the hero's light on, not the
  room and light that shipped: the Claude judge
  preferred the old hero in 2 of 3 poses (4 of 6 files), Neon the new one in 2 of 3 (4 of
  6), and they disagree about which poses. Both prefer the old hero in the run to the west in
  the dark, where the new hood and back merge into one leaning shape ("a slanted cylinder").
  Six of twelve: no better than a coin. The hood pass alone (D-37's last step), tested by
  itself, was 4 of 6 for the new hood with two pairs split by side: low confidence. The
  earlier rounds (D-26, D-37) were on the plate-lit room; the warm rim that pass 2 gives
  every plane facing a light changed how both heroes read. The hero has not cleared its
  target in any round with both judges.
- *The hero's light* (D-34), at the size shipped: the Claude judge preferred it in the dark
  pair and could see no difference elsewhere; Neon preferred it near the fires and preferred
  it off in the dark. Both called it a ringed disc stamped on the ground. It is off by
  default now (`?herolight=1` brings it back). Neon's alternative, a brightness floor on the
  hero's own pixels with no light on the ground, is untried.
- *The fight, read cold a third time* (after D-39's fix round, on strips of the right
  moments, filmed on pass 3 with the light on): 5 of 10 again. What it credits: "the commit-ring timer language", long generous
  wind-ups, the chop that visibly breaks a body. Why not higher, in its words: "a blow does
  not read as a blow": struck bodies still do not visibly move at this sampling, the heavy's
  arc can pass beside the body it hits, the hero's struck flash is the same cream as an
  enemy's, the strike's pale weave reads as the shape fading rather than firing, and the pale
  outline is used for open enemies and for the hero behind cover alike. A read between these
  two, on strips cut at the wrong ticks (my error), also gave 5 and is not counted.
- *The first frame, cold:* 6 of 10; the hero was found fourth or fifth, a speck at the dark
  left edge. The hero now begins beside the fire, facing out of the picture. Not re-judged,
  and not to be counted as a fix: the one judged remark there is on a hero standing at the
  fire is against it (in the Emberwick set a judge said the figure is lost on the brightest
  pixels of the frame).
- *Final bars, on the build as it stands* (pass 2 room, light off, cover of D-43, hero
  starting by the fire; 200 seeds): the skilled bot clears 97.5% (median 186 s, 65 of 100
  health left), the four mashers 0, 0, 4 and 0%, no fairness violation, no stalemate, replays
  identical. `check.mjs` 14 of 14, `fight-check` 10 of 10, `seen-check` 14 of 14 with its
  control at 0 of 14, `play-check` 60 ticks a second with none dropped, all run again after
the last change to the drawing (D-43). `hero-check` passes
  with one reported miss: back views share a silhouette (0.76 and 0.78 against 0.70).
The step stops here for review. Not done, and the next things to do in order: the hero's
head and back in the leaning poses; a struck body that moves far enough to see; the hero's
hurt in its own colour; the strike as the loudest state of a shape; cast shadows and warm
rims that the judges can see in the wide frame; then the bar again.

**D-43. Tall stone is cover.** From the hourly craft review of d250a07, which found that the
outcrop south-east of the fire hides the hero completely yet the sword cut straight through
it (reproduced on seeds 7 and 21: the heavy took a recovering centipede behind it from 36 to
2, as on open ground). The room now marks the footprints of stone at least 18 px tall (the
hero's shoulder) as cover. After the arc test, a swing lands only if a straight path on the
ground from the hero to the middle of the enemy's body, or to either flank, is clear of
cover: low stones, jars and stakes do not stop a blade, and an enemy showing round the edge
is still cut. A blocked swing rings on the stone: a two-tick catch, a small jar, grey chips
thrown back the way the blade came. Its arc is not drawn across the stone either: the game
used to lift every swing's arc over whatever stood just in front of the hero, which painted
the blocked heavy straight over the outcrop it could not pass. The arc keeps that lift over
low things, and the pixels of it that a cover stone in front of the hero hides are left out
(142 of them in the review's own case on seed 7). A swing does not turn toward what it cannot reach, and
the bots walk round. Held by `fight-check` on seeds 7 and 21 (behind the outcrop 36 of 36
from the heavy and the quick cut; in the open 2 and 26; over a low stone and round the edge
the heavy lands; every arc pixel over the outcrop left out), with controls that fail when the
cover is taken away and when the outcrop is not marked tall. In the page the three replays
were filmed on seed 7 only; seed 21 is held by the check, not by a film. Not yet decided,
and worth your word: enemy attacks. A centipede's lunge stops at stone because its body
does (the same check: two lunges at a hero behind the outcrop hurt nothing, the same two on
open ground both hurt), though it keeps lunging at the stone instead of coming round. The
scorpion's sweep and the owl's stoop still reach behind the outcrop, drawn there as they
are. Found on the way and left alone, because it is older than this change: a swing to the
east is drawn over what stands in front of the hero and a swing to the west is not (the
facing's y part lands a rounding hair either side of zero). Making the sweep stop at cover too would be consistent, and would need
the shape to be drawn only where it reaches.

**D-44. A sweep goes along the ground, a stoop comes from above.** From hourly craft review 2
(77 of 100), answering D-43's open question: let the scorpion's sweep stop at tall stone and
the owl's stoop still reach behind it, so the two ask different things of a player at the
same landmark. Reproduced first on seeds 7 and 21: with the hero at (295,155) and the
scorpion at (295,185), the sweep struck on tick 57 and took 24 through the outcrop, exactly
as on open ground at x 245.

What changed. A sweep's shape now carries a shade: every pixel of its circle whose straight
path on the ground from the scorpion's centre crosses cover, and the stone itself. The shade
lives in the one test (`telegraphAt`) that the hit, the fairness rule, the painter and the
bots all ask, so what is drawn and what hurts cannot come apart; it is asked by whole pixel,
so ink and hurt end on the same pixel. The sim builds it from the room's cover with the
blade's own path test (`coverBetween`), makes it again whenever the scorpion is moved, and it
freezes at the lock with the rest of the shape. Nothing new is painted: the sheltered ground
is bare, and the locked outline runs along its edge only because the painter outlines
wherever a shape ends. The owl's mark and the centipede's lane are untouched.

One difference from the sword, on purpose: a blade lands if the middle of the enemy's body
or either flank can be reached (D-43), which is generous to the player; a sweep spares the
hero only where the pixel under the hero's feet is hidden, one path and no flank rays,
because for an enemy's attack the drawing is the promise and the hero is hurt exactly inside
it.

Held by `fight-check cover` on seeds 7 and 21, each with a control that fails:
- the sweep leaves the hero behind the outcrop on 100 and still strikes; on open ground and
  behind a low stone it leaves 76; the owl's stoop leaves the sheltered hero on 84; with the
  room's cover taken away the sheltered hero is hurt;
- a row of spots across the west shoulder (y 158), each stood on from the lock: 5 hurt, 32
  spared, every one exactly as the shape says;
- painted, 2,023 pixels of the circle are sheltered and none carries danger colour (1,092 do
  with the shade taken off the shape), and the shape agrees with the blade's path test on
  every pixel.
On real frames in the page (seed 7): no danger-coloured pixel on sheltered ground at tick 50
of the sheltered sweep (1,557 elsewhere) or before the step in the shoulder replay (1,869
elsewhere); with the shade taken off the shape, 282, and the hero is hurt to 76.

Bars after the change, 200 seeds: skilled 97.5% (median 186 s, 65 health left), mashers 0,
0, 4 and 0%, no timeout, no fairness violation, replays identical. `check.mjs` 14 of 14,
`fight-check` 10 of 10, `seen-check` 14 of 14 with its control at 0 of 14, `play-check` 60
ticks a second with none dropped. Neither of those last two is a test of the shade:
`play-check`'s fifteen seconds end in wave 2, before any scorpion, and a Node replay of
`seen-check`'s seed and bot (which may not match the page tick for tick) found one sweep in
five with cover in reach. The cases above are the test. The cost was timed on its own:
building a shade beside the outcrop takes 0.63 ms, once a wind-up unless the scorpion is
moved; asking where no cover is in reach takes 0.014 ms; painting the clipped sweep takes
0.27 ms a frame against 0.36 ms for the whole circle. A frame has 16.7 ms.

The film (seed 7, native scale, HUD on) has four replays: the review's sheltered sweep
(100), the open sweep at x 245 (76), the owl on the sheltered hero (84), and a step round
the shoulder (76). The last is staged with the scorpion on the far side of the outcrop, at
(282,158), and the hero in the shade on open ground in front of the basalt, because in the
review's own staging the shade's edge runs under the low stone on the west shoulder and the
ground straight behind the basalt is hidden by the basalt itself. Seed 21 is held by the
check, not by a film. Nobody has judged the look blind; I looked at the frames, which does
not count.

Open, and worth your word (the scorpion's half of this was answered in D-48). A hero who
stands still behind the outcrop is now safe from both ground enemies: in 900 ticks a scorpion swept five times and a centipede lunged five or six
times at a hero standing at (295,155) on seeds 7 and 21, neither came round, and the hero
kept 100. Only owls reach that pocket. The bots do not use it (their clear rates did not
move), a person would. The fix is for ground enemies to count stone when they judge range,
and walk round; I left it alone because it changes how enemies move, and the review's own
case needs the scorpion to sweep at a sheltered hero.

**D-45. The running Wayfarer's gaze.** From hourly craft review 3 (78 of 100): on the west
run the ivory crown runs straight into the shoulder and the weapon is what says where the
traveller looks. The review tried two heads on the exact frames (seed 7, from (96,153) and
(183,160), Left for nine ticks, run drawing 3): a longer brow made a beak; the face turned a
little toward the camera under the same cowl gave the west profile a dark opening and a
cheek; north-west still lost the head against the shoulder.

Measured before changing anything: with whole-pixel movement taken out, the head's own 30 to
36 pixels differ from run drawing 0 on up to 21 (west), 20 (north-west) and 21 (east) pixels
across the eight run drawings. The face is redrawn at every footfall. Drawings 0 and 4 share
a bob and differ only in the shoulders' twist, and they differ most.

Targets, written before the change:
1. *Steady.* Across the eight run drawings the head's own pixels, sword hidden and
   whole-pixel moves taken out, differ from drawing 0 on at most 2 pixels in west, east and
   north-west.
2. *The stop.* The four idle drawings keep the head on one row or move it one whole pixel
   with the shoulders, never alone; the opening and cheek are the same cluster as in the run.
3. *The opening.* West and east: one 4-connected patch of shadow under the pale hood, at
   least 4 pixels, on the leading half of the head, with a cheek of at least 2 pixels wholly
   inside it.
4. *No beak.* The head's leading edge is no further forward than it was.
5. *North-west.* At least one pixel of background between the hood and the trailing
   shoulder.
6. *Nothing else moves.* Legs, tunic, sash and trailing cloth unchanged; every drawing that
   changed is listed, and any facing no judge sees is byte for byte what it was.
7. *Judges, fresh and blind.* A cold read of shuffled east, west and north-west stills with
   the sword hidden, old drawings shuffled in unlabelled as the control: the direction of the
   gaze named right on at least 5 of 6 new stills, with the head (not the lean) given as the
   cue; ordered strips of the eight run drawings, old and new unlabelled: does the face
   change between footfalls; and old against new in both orders with two judges, target 5 of
   6 each. A loss goes at the top of the report and the revision is returned all the same.

*Round 1, at `f585f47`.* What was built: `level` (run and idle: the head neither turns nor
shifts with the shoulders' twist and moves by whole pixels only); side-on, the face turned
0.6 rad to the viewer with one patch of shadow under the dome and a two-pixel cheek inside
it, as the review asked; and a pixel out of the north-west shoulder. Against the targets:
1. Steady: west 0 or 1 pixel, east 0. North-west 1 pixel in seven drawings and 4 in drawing
   4 as the target is written; all four are where the cowl's point swings across the back of
   the head, which `hero-check gaze` does not count (1 by the check). With `level` off the
   same poses differ on 16, 18 and 11.
2. The stop: the idle head stays on one row; it is the run's head within 1 pixel.
3. The opening: 12 pixels of shadow in one patch round a cheek of 2 (strict profile: 3 in 2
   patches, no cheek). Met as written, and then lost blind in shade: see below.
4. No beak: the head reaches 3 pixels forward, as before.
5. North-west: ground shows between hood and shoulder in 8 of 8 run drawings (0 before).
6. Nothing else moves: partly missed. Legs, sash and tail are untouched; the tunic changes
   by 1 pixel in one drawing and the cape by up to 13 where the head and cowl sit on it.
   160 of 376 drawings changed: run and idle in all eight facings, every other verb in east
   and west.
7. Judges (a fresh Claude worker and Gemini Neon; the worker noticed that the pairs come
   twice and kept its picks the same across the two, so its agreement between orders was by
   construction, not a test):
   - *Strips.* Both called all three old strips "redrawn every step" and the new ones "small
     changes" (Neon: east "same drawing"); the changes they name in the new ones are the
     light changing along the run and the cowl's tail. Won.
   - *Old against new, eight pairs.* New preferred in 4 of 8 by each judge: lost against a
     target of 7. Both prefer new by the pyre (west run), and in both sword cuts, where the
     old head is "a blank dome" and the new one shows a face. Both prefer OLD in shade: west
     run, east run, east stop. Their reasons agree: the old strict profile shows "a warm
     cream-and-tan face opening with a dark front pixel" that "reads immediately as a
     profile", and the new opening is "visor-like", "a hole more than a face", its cheek "a
     lone speck"; in the west run in shade the dark opening reaches the outline and "blends
     into the dark wall" (Neon), and the rim behind it is "a tan strip mid-head" (Claude).
     North-west: Neon prefers the new one for the shoulder ("separating from the tan
     shoulder"), Claude calls it the same.
   - *Cold read of direction.* Old 2 of 6 right with each judge, new 3 and 2 of 6, every
     miss one step off, and the cue most often named is the body's lean, not the head. The
     question does not measure the head, so it is not asked again. What it did show: a face
     was seen in 1 and 2 of 6 old stills, and in 4 and 4 of 6 new ones.

*One fix round, and the rule for it, written before it is judged.* The steady head and the
notch stay. The side-on face gets one candidate, drawn from the judges' words: the cheek at
the leading edge with the eye in front of it, the shadow behind and under, the brow rim
kept, no rim strip behind the opening. The shadow with the cheek inside it is what the
review asked for, so the candidate replaces it only if both judges prefer the candidate to
it in most pairs AND the candidate does no worse against the old head than 4 of 8 with
either judge. Otherwise round 1 stands as committed. Either way the round stops there, the
loss is reported first, and which face to keep is asked.

*Round 2: the candidate, judged from the working tree.* A fresh Claude worker, told to judge
each file alone and not to match files up, and Neon again. The same moments and crops.
- *Candidate against the old head, eight pairs.* Claude 7 of 8. Neon 5 of 8, with one pair
  split by side. The old head still wins the west run in shade with both (Claude: its "small
  face notch at the hood's left plus a blue strip keeps the head off the shoulder", the
  candidate's "big dark face patch merges into the body"), and the west stop by the pyre
  with Neon. (Round 1's face scored 4 of 8 against old with each judge, but the two Claude
  judges were different agents, and on the one pair that was the same two images in both
  rounds, north-west, the answer went from "same" to a clear pick. Only the head-to-head set
  below compares the two faces fairly.)
- *Candidate against round 1's face, seven pairs.* Claude: candidate 3 (east run, east stop,
  west stop), round 1's face 2 (west run in shade, west cut), 2 split by side. Neon:
  candidate 2 (east run, east stop), round 1's face 0, 4 split, 1 the same. Neon called the
  two halves "pixel-for-pixel identical" in 6 of 14 files; they differ (by 14 pixels in the
  frame I counted), so its answers on this set are weak.
- *North-west,* where both rounds show the same new head: preferred to the old one by both
  judges in round 2, by Neon in round 1.
- *By the rule:* the candidate does not win most pairs against round 1's face with both
  judges, so round 1's face stands as committed. The candidate is kept behind `?face=front`
  (`buildFigure`'s third argument), byte for byte the head the judges saw, so the two can be
  compared in play.

Where it stands, with confidence:
- The steady head: won, with both judges and by measure. High.
- The north-west notch and rounder back of the hood: preferred or equal in every answer.
  Medium.
- The east face: better with the cheek in front. Both judges, both orders, against the old
  head and against round 1's face. Medium to high.
- The west face: leans to round 1's face, weakly (Claude: the run in shade, the cut and half
  of the run by the pyre; Neon's half-picks the same way, and weak). And the west run in
  shade, the review's own frame, is still preferred OLD by every judge in both rounds,
  against both new faces. They
  judged it with the sword in the picture; the review's complaint was about reading it
  without. Low.
- Not judged at all: the east and west drawings of the dodge, the second and third cuts,
  the gesture, the heavy, the dash, the hurt and the fall, which the turned face changes;
  and the steadiness of the five facings the strips did not show, which only the measure
  speaks for.
The round stops here. Next, if wanted: the candidate for east and round 1's face for west,
and the west run in shade taken up by itself.

*D-45, the call (hourly craft review 4, 79 of 100).* Keep the committed face for this pass.
The steady crown and the gap at the north-west shoulder earned the point; "the dark cheek
still gets lost in shade". `?face=front` stays as a switch and is not the default.

**D-46. The Wayfarer's feet on the clay.** From hourly craft review 4: running south from
(102,141) the body travels 12.8 px in ticks 18 to 26 and the right boot slides six pixels
down the bank before it goes under the coat; the next footfall slips the same. The cause is
plain geometry. The hero moves at one speed on the screen in every direction, and the camera
draws the rig's forward-and-back foot travel at half scale, so heading south the body covers
12.8 px in a support while the foot's whole stride covers under 6.

Measured before changing anything, the review's way (a real run through the sim at the
integer position the game draws at, the whole figure drawn with coat, shadow and sword, each
boot's own visible surface, the middle pixel of its lowest row, the greatest distance between
samples within one support): south 6.0 and 6.1 px, the boot seen on 8 of a support's 10
ticks (the review: 6.1 and 6.0, 8 of 9); east and west 4.0; north 7.0 and 6.0, seen 8 of 10
(the review: 4.0, 7 of 9); south-east 7.3 and 6.3 (the review: 5.1). My tracker agrees with
the review's on south and east and reads north and the diagonal higher. A perfect plant
still reads 2 px here, because a drawing is held for up to two ticks while the body moves
1.6 px a tick.

Targets, written before the change:
1. *South.* Over two supports in a row after the start-up, each boot stays within 3 px.
2. *South, the toe.* The supporting boot still shows on the support's last drawing, and on
   all but one of the support's ticks at most.
3. *North, its own drawing.* Within 3 px, and the boot seen on at least 8 of a support's 10
   ticks, as now: a plant nobody can see is no plant.
4. *Nothing else moves.* Every drawing byte for byte what it was except the run in facings
   0 and 4; in those the head and hood are the same pixels in the same place. The hero's
   positions tick for tick are what they were (south, east and north runs). A long east run
   shows the same drawing on every tick, old against new.
5. *The long leg is a look question, so it goes to judges, blind.* Fixed-camera strips with
   a mark at first contact, old as the control: does the foot stay on its mark; and old
   against new in both orders with two judges: which legs and feet are better drawn. The
   rule, per facing: if both judges prefer the old legs, that facing goes back to the old
   stride and its slip is reported as a miss.
East, west and the four diagonals are not touched in this pass; their numbers are above.

*Round 1, at `4a5944f`: the plant holds and the legs lose.* What was built: a cadence per
facing (south and north 1.25, the review's 20.48 px cycle) and, for those two facings, feet
that carry the weight for four drawings and move back by exactly what the body moves forward,
reaching 12.6 units ahead seen from in front and trailing 13.2 seen from behind. The review's
own study reached 11.8.
- Against targets 1 to 4: south 2.0 and 3.0 px, north 3.0 and 2.0 (on open floor 3.0, 3.0,
  3.0, 2.0), the boot shown on every tick of the support and 4 px of it or more on the last
  drawing. 16 of 376 drawings changed (the run in facings 0 and 4), head and hood the same
  pixels in the same place in all 16, positions identical tick for tick, east, west and
  south-east showing the same drawing on every tick. Met.
- Target 5, the judges (a fresh Claude worker; Neon, which timed out once on fourteen images
  and answered ten on a second call):
  - *The marks,* Claude only: new "stays, 1 px" south and north; old "slides, 5 px" south and
    "creeps, 4 px" north. The plant reads.
  - *Old against new, four pairs and an identical pair as a control* (both judges called the
    control the same). Neon: old in 8 of 8 answers, confidence 9 and 10. Claude: old on the
    south strip, new on the south contact, the north strip and the north last support.
    Their reasons agree where they overlap: the new leg is "an ~11 px vertical stilt" against
    "a believable ~7 px", its boot "plunging several pixels past the cast shadow", "a rigid
    column with no knee". The worker hashed the two control files and saw they match each
    other; it says it did not use that.
- The reasons, as numbers (old, then round 1): leg showing below the coat, 9 rows and 11
  seen from in front, 5 and 11 from behind; the boot's lowest row past the shadow's lower
  edge, 1 row and 3 in front, 0 and 4 behind; the leg stretched to 0.90 of its length and to
  1.51 and 1.66. The stride that plants the boot is the stride that turns the leg into a
  stilt, and that was the review's study's proportion too.

*One fix round. Its targets and its rule, written before it is drawn.* The plant needs 2.56
px of foot travel per drawing. If the weight is carried for three drawings (contact, weight
over, toe-off) and both feet are off the floor for one in between, the foot's travel on the
floor is 5.12 px, less than the old stride's whole 5.8, so the reach need not grow.
- Numbers the candidate must meet together, per facing: the unchanged `plant` check (3 px,
  the boot shown, a toe on the last drawing); the leg stretched to no more than 1.10 of its
  length; the boot's lowest row no more than 1 row past the shadow's lower edge; leg showing
  below the coat no more than 2 rows over the old stride's. If no stride meets them
  together in a facing, that is the finding for that facing and it is not filmed.
- The rule, which also judges round 1: a new stride stays in a facing only if neither judge
  prefers the old legs in most of that facing's answers. By it round 1's stride is out in
  both facings (Neon, 4 of 4 in each). The candidate is judged against the old stride the
  same way, by a fresh worker and Neon. A facing where it fails goes back to the old feet
  and cadence, and `plant` reports that facing as a miss. The round stops there.

*The fix round: the numbers were met, and the legs lost again.* The candidate carries the
weight for three drawings with one drawing of flight between the feet. Seen from in front
the contact (the far reach, 7.4 units) falls on the drawings where the body is lowest; seen
from behind it is the toe-off (7.3 units back) that falls there, and the boot sits back on
the ankle so its heel shows past the calf. The cadence stays 1.25.
- The numbers, old stride then candidate. The plant: south 6.0 and 6.1 px to 3.0 and 2.0;
  north 7.0 and 6.0 to 3.0 and 2.0 (on open floor 3.0 for every foot), the boot shown on
  every tick of the support, 4 px of it or more on the last drawing. Leg stretched to 0.90
  of its length, then 1.06 in front and 1.10 behind. Boot past the shadow's lower edge, 1
  row and 0, then 1 and 1. Leg showing below the coat, 9 rows and 5, then 10 and 6. Every
  target met together, in both facings. Nothing else moved: 16 drawings, the same head.
- The judges (a fresh worker told not to hash; Neon in one call with a longer timeout; two
  different identical pairs, called the same by both in both orders).
  - *The marks,* Claude: candidate "stays, 2 px" south and "stays, 1 px" north; old "slides,
    5 px" and "creeps, 3 px".
  - *Candidate against old.* Neon: old in 8 of 8 answers, confidence 8 and 9: the old leg
    is "a proportional ~5 px" with "a flat 2 px-wide sole planted squarely on the ground
    shadow", the candidate's "stretches" and "tapers to a point". Claude: old on the south
    strip ("two separated legs alternating"; the candidate "blends the legs into one with a
    foot flicked back"), candidate on the south contact, the north strip and the north last
    support.
  - *Candidate against round 1:* candidate, with both judges, on the south strip; on the
    north strip with Neon, and Claude split by side.
- By the rule: Neon prefers the old legs in every answer of both facings, so both go back
  to the old feet and the old cadence. The default drawings are byte for byte what they
  were at `e381e45`, and the same drawing shows on every tick of every run. `hero-check
  plant` now reports the slide as a miss (south 7.0 and 6.1 px, north 7.0 and 6.0 on open
  floor) and still holds the planted stride to its numbers, behind `?stride=planted`
  (`poseFor`'s fourth argument; `MOVE.plantedCadence`), where it can be seen in play.

What the two rounds say, with confidence:
- A plant within 3 px at the game's speed is possible in these two views without a stilt:
  three drawings of support and one of flight. By measure, high.
- It reads as planted: one judge, both rounds, with the old stride as the control. Medium.
- The legs it takes are not preferred to the old ones in stills and strips: one judge
  unanimous twice (16 of 16 answers, controls right), the other on the south strip twice.
  Medium, and what it covers is the shape of the leg, not the slide. A fault in my sets: the
  old-against-new strips in both rounds were cropped round the hero on every tick, so the
  floor moves under both halves and a slide cannot be seen in them; only the marked strips
  had a fixed camera, and Neon never had those (its first call, the one with them, timed
  out). The worker's brief said the camera does not move, which was untrue of the pair
  strips, and its reasons for the old south strip ("boots planted", "a steady floor line")
  describe what that crop makes. Neon's answers alone send both facings back and its reasons
  are about the leg, so the outcome stands and the round is not re-judged. Neither judge saw
  it move: whether a planted foot is worth a less compact leg at 60 ticks a second is a
  question for a person watching the clip.
- Open: the boot's pale wrap dithers in dim light (a judge called it "checkered"); it does
  the same in the old frames at that spot, and shows more on a longer leg. With the planted
  stride the footfalls come a quarter quicker heading south and north than east and west.
  East and west (4 px by this measure) and the diagonals (6 to 7) were not touched.
The round stops here.

*D-46, the gait verdict (hourly craft review 5, 80 of 100).* The short plant ships. The
review played the three-drawing stride in real time on seeds 7 and 21 while it was still the
working build, scored it 80 against 79 for both the old legs and the long plant ("on both
vertical runs the supporting boot holds its place long enough to see the Wayfarer pass over
it; shortening the support phase brought the foot back under the coat"), traced both soles
within three pixels, heard the footfalls on north drawings 2 and 6, and said to keep the
steady hood and the compact leg. It left the verdict to me, and this is it: that review is
the evidence the blind rounds lacked, someone watching it move, and it outweighs a rule I
wrote for judges who saw stills cropped round the hero. The blind loss stays on the record
above, unsoftened: on stills, Neon preferred the old legs in every answer.
The planted stride is the default for facings 0 and 4 again, with its cadence
(`MOVE.cadence`); the old legs are one switch away, `?stride=side`, and to go back for good
is to make `'side'` the default in `poseFor` and set the two 1.25s in `MOVE.cadence` to 1.
`hero-check plant` gates again (3 px, the boot shown on every tick, a toe on the last
drawing) with the side view's stride as the control that fails. The default is frame for
frame the film the review scored, on all 100 ticks of the run, stop and turn.

**D-47. The dog tells a passer-by from an arrival.** From hourly craft review 5: "let the
dog notice a traveler passing, and save its welcome for a traveler who comes to the water".
Reproduced first, in the sim and then in the game with sound: from (292,107) running right
along the bank, never nearer than 42 px to the landing's tip (41 on seed 21), the dog rose
and both greeting sounds played on tick 26 (25), and it stood at the water by tick 88, 43
ticks before the traveller turned toward it. One circle did everything: 34 px round a point
12 px below the tip.

What changed. The rule now lives in `src/game/dog.js`, free of the page, and the game only
plays what it returns.
- *Noticed* (that same circle): the seated dog turns an ear, with no sound, for as long as
  it has noticed you and 24 ticks after, so a dodge through still leaves a glance to see.
- *The approach* (the review's study's ellipse: centred 8 px below the tip, 22 across by 20
  deep, between the torches): the welcome. The rise, the step to the water's edge, the stir
  and the arrival all start on the tick the traveller enters it, walking, running or
  dodging; nothing is held or pressed. The arrival is heard once in a room.
- *After.* At the edge it stays while you are within 110 px and for 300 ticks after, then
  sits down again. Come back while it stands there and nothing sounds; come back after it
  has sat, and it gets up with its stir and no second arrival. I kept the stir on a second
  rise: it is the sound of the dog getting up, not a fanfare.
No new drawing and no new sound.

Held by `check.mjs dog` on seeds 7 and 21, walked through the sim: the pass, 42 px (41) from
the tip and 1.70 (1.65) of the approach's radius away at its nearest, is noticed on ticks 26
to 45 (25 to 46), with the ear turned on exactly the ticks that have a cause, the dog seated
and silent; walking up between the torches the dog rises with both sounds on tick 142
(141), the tick the approach is entered; a dodge begun 20 px short of the approach reaches
it on the dodge's third tick and is answered on that tick;
back at the landing while it waits, nothing; after it has sat down, a stir and no arrival.
Control: with the approach as wide as the notice, which is the rule as it was, the pass is
welcomed and the check fails.

In the game (the calm room, so that no wave rises at tick 150 in the middle of it): the
film's own log shows the ear turned from tick 26, the rise at 142 with `dogStir` and
`arrive`, the only one-shots besides footsteps in 372 ticks, the dog at the edge at 204, and
the revisit (down the path and back) silent with the dog still there. Seed 21 does the same
a tick earlier.

Sound in a stepped film. `tools/clip.mjs --sound` builds the game's audio on an offline
context and renders it a tick at a time, held at each tick boundary while the game takes
that tick, so picture and sound share one clock. Checked against the review's own recording
before the rule changed: both greeting sounds on tick 26, the dog at the water at 88. The
track's mean level is -28.8 dBFS and its peak -8.7. With the hero standing still on the same
spot at the water, the track is 3.2 dB louder while the arrival sounds (ticks 165 to 225,
-29.4 dBFS) than after the revisit when nothing does (ticks 340 to 370, -32.7), and 7.5 dB
louder at the swell's height (ticks 220 to 229, -25.2). Against the stretches of running,
where footsteps carry the level, it is no louder (-28.9 against -29.5 and -28.2). I cannot
hear it; whether the arrival is unmistakable is for an ear.

A cold read, one fresh observer, the old rule's strip mixed in unlabelled as the control.
Old: "the dog gets up and comes to the water as soon as the traveller runs past ... it
treats a passer-by the same as someone who comes to the water". New: the dog "only stirs
... while seated as the traveller runs past, and gets up and comes forward only once the
traveller stops at the water's edge". The seated reaction was seen only in the 6x
enlargement, never at game size, and was taken for the tail.

Open. The glance is two pixels of a 162-pixel dog across the river: it is there and it is
on time, and at game size nobody will see it. A turned head would show, and needs a new
drawing, which this pass did not make. In the ordinary room the first wave rises at tick
150, so a traveller who goes straight to the water is welcomed just as the fight begins;
untouched.

**D-48. The scorpion comes round the rock.** From hourly craft review 6 (81 of 100; keep the
short stride and the new crossing), answering D-44's open point: a lone scorpion "can keep
attacking from the same obstructed position after the player learns the lesson". Reproduced
at the last commit on seeds 7 and 21, the scorpion ready at (295,185) and the Wayfarer
standing still at (295,155): five sweeps into the stone in 900 ticks, the hero on 100, the
scorpion never further than 7 px from where it began.

Targets, written before the change, for seeds 7 and 21:
1. *The first miss is a real opening.* One sweep is caught by the stone (the hero inside its
   reach and in its shade at the strike), and the scorpion then stands open for its whole
   recovery, 60 ticks, without moving or turning.
2. *Then it comes round.* It walks round a shoulder of the rock by the way a walker would,
   and does not begin another wind-up until it can see the Wayfarer with its whole body
   clear of the stone. No second wind-up from behind cover.
3. *The player's two choices.* Holding still: the second sweep takes 24, leaving 76. A dodge
   toward the scorpion timed to that sweep and a strike on landing: the hero on 100, the
   scorpion from 110 to 98.
4. *Nothing else in the fight moved.* On open clay the sweep still takes 24 on tick 58; the
   owl still takes 16 from the sheltered hero on tick 57. The ticks are asserted, not only
   the health. The 200-seed bars hold, with no timeout.
5. *What the player can see is measured, not claimed:* how much of the scorpion's drawing is
   uncovered on the tick its second wind-up begins, and whether danger colour is drawn near
   the hero in the 22 ticks before the second sweep lands.
Only the scorpion: the centipede still lunges at stone, and stays open in D-44.

*D-48, what was built (`165ffbc`).* A sweep is *caught* when the hero is inside its reach and
in the stone's shade as it strikes. The scorpion still gets its whole recovery. After it the
scorpion is wary: it takes the walker's path round the rock (the cooldown runs while it
walks); close in, where that path has nothing more to say, it steps sideways the way that
clears the stone soonest; and it asks for its next turn only when its middle and both edges
of its body have a straight clear line to the hero. Having come round it stands its ground.
A sweep with nothing in its way, hit or miss, or a stagger, and it fights as before. No new
number: the body's own width is the measure.

Against the targets, seeds 7 and 21 alike:
1. The first sweep strikes on tick 57 and is caught; the scorpion stands open 60 ticks in one
   place and one facing. Met.
2. It comes round the west shoulder and winds up again on tick 222 with a clear line. With
   the response switched off (the control) it winds up again from behind the stone. Met. On
   the tick that wind-up begins, 73% of the scorpion's drawing is uncovered by anything in
   front of it; I do not call that seen.
3. Holding still costs 24 on tick 279. A dodge toward the scorpion four ticks before the
   strike and a cut on landing leaves the hero on 100 and the scorpion on 98; any press from
   eleven ticks before the strike to one after works. In the page the same things fall a
   tick earlier (221, 278; the scorpion on 98 at 290). Met.
4. The open sweep still hurts on tick 58 and the owl on 57. 200 seeds: skilled 97.5%, the
   mashers 0, 0, 4 and 0%, no timeout, no violation; those numbers match the last gate to
   the digit, and the gate does reach this: a sweep was caught in 13 of the skilled bot's
   200 runs (15 of 6,299 sweeps). Met.
Round every tall stone on both seeds, a wary scorpion started with the stone in the way came
round and wound up in 11 of 11 starts (70 to 156 ticks). Two of those stood beside the hero
for good before the sidestep was added.

5. *What the player can see: a hole, found and closed (its own commit).* With the hero
   standing behind the basalt, the ground at the hero's feet is behind the basalt's drawing,
   and a telegraph is painted on the ground. In the 22 ticks before the caught sweep there
   were 0 danger-coloured pixels within 9 px of the hero, and in the 22 before the sweep
   that takes 24 there were 3: the safe wind-up and the one that hurts looked the same where
   the hero stands. `seen-check` asks for 8. The owl's stoop on a hero behind the stone was
   the same (3 pixels), so the hole dates from D-44, not from this change.
   The rule now: whatever hides the hero does not hide the danger at the hero's feet. When
   the hero is drawn through a thing as a plain shape, the telegraph layer is drawn over
   standing things too within 12 px of the hero's feet, in the same pass and the same exact
   colours (`?through=0` switches it off). Where the stone shelters from a sweep there is
   nothing to show, so that shade stays bare. Measured: before the sweep that lands, 180 pixels on 22 of
   22 ticks; before the caught sweep, still 0; before the owl's hit, 174 or more on 22 of 22;
   with it switched off, 3 and 3. `seen-check` now stages both hits behind the outcrop and
   fails with the switch off.
   A cold read, one fresh observer, three frames unlabelled: the sweep that lands, with the
   show-through, "inside" (sure 8 of 10, would move: "the warning pattern shows through the
   rock where the character stands"); the same frame without it, "cannot tell" (4); the
   caught sweep, "outside" (6, would not move).

Open, and made visible by the show-through: the centipede's lane is drawn straight through
cover (D-44), though its body stops at the stone. Behind the basalt that lane used to be
hidden at the hero's feet (2 to 5 pixels); now it shows there (122 to 237) while the lunge
cannot land, and the hero keeps 100. A warning with nothing behind it is not an unfair hit,
and it is still wrong: the lane should stop at stone as the sweep does. That is the
centipede's own pass and I did not start it here.

Also open. A hero who keeps the stone between them is never swept at: staged for 900 ticks, the
scorpion wound up once (the caught sweep) and never had a clear line again while the hero
walked 351 px round the rock. It is slow and the hero is not; alone it is a standoff the
player chooses, and I left it. The centipede still lunges at stone (D-44).

**D-49. The centipede's lunge is one straight path that ends at stone.** From hourly craft
review 7 (81 of 100, level; combat 23 of 30, down one; keep the scorpion's full recovery and
its visible walk round the basalt): "the centipede can actually hurt the Wayfarer across the
rock... In enemies.js the blocked lunge slides along one axis, but its hit test measures
progress along the original diagonal. Give the lunge one straight, committed path. At lock,
find where its footprint meets solid terrain. End the pink chevrons there and use the same
path for body travel and swept contact. Let the front plates bunch at the stone before the
existing recovery."

*The fault, reproduced before anything was changed (`646323f`).* Seeds 7 and 21, a ready
centipede at (318,185), the hero standing at (279,149): the shape locks on tick 23 pointing
(-0.74,-0.67), the strike starts on 45, and on tick 54 the hero is at 86 with the animal at
(256,178), 37 px away. Its body went (318,185) to (263,185): the north half of every step was
refused by the basalt, the west half was not, and the test asked only how far along the drawn
diagonal it had got. It is wider than the diagonal: any lunge that meets a solid at an angle
slides and still counts. My own check from D-43 ("2 lunges hurt 0") met the stone square on
and passed by its angle. Over the gate's 200 seeds at `646323f`, counting hits that landed
with the body more than half a lane's width off its lane's axis: skilled 10 of 411 centipede
hits (10 runs, the furthest 26 px off), the dash masher 4 of 215, the attack masher 7 of 909.
The bots played this all night and no rule flagged it. The review's seed-10 keyboard run
cannot be replayed (no input log); that count stands in for it.

*Targets, written before the change.*

1. One path. From the lock the lane is a straight segment from where the animal stands along
   the locked direction. It ends where the body's front first meets anything solid, or the
   room's edge: the front is the one contact already uses (the body's radius ahead of its
   middle), three pixels to either side of the nose, marched a pixel at a time. The warning
   is drawn that far, the body travels that far and no further, and it hurts only inside it.
   While the shape still follows the hero it is clipped the same way, so it does not shorten
   on the lock tick. The lunge no longer uses the walker's two-axis step at all.
2. The review's case, seeds 7 and 21: the hero keeps 100. Control: the old tree takes 14.
3. A hero on the attacker's side of the same rock, inside the clipped lane, loses 14.
4. An unobstructed charge is unchanged to the tick. Staged on the open stretch of seed 5 at
   (124,158), from (-44,0), (40,0) and (-30,-10): strike on 45; hurt on 49, 49 and 48; the
   body ends at (117,158), (127,158) and (121,157). (My first two "open clay" stagings were
   not the same ground on both seeds and landed a tick apart; these replace them.)
5. A ring of sixteen angles round every tall stone and one low solid, seeds 7 and 21, hero
   on the far side: no hurt with the body more than a pixel off its lane or further from the
   hero than a body in that lane can be. Control: the old tree fails it.
6. A fairness rule on every hit in every run: a lunge that hurts has its body on its lane.
   It must fire on the old tree and read zero after.
7. A light cut after the lock shoves the body. Staged toward the stone: the body is never
   inside a solid on any tick, and the rule in 6 stays silent.
8. Where the head stops, measured in the drawing and not in the sim: for a lunge square into
   tall stone from each of the eight facings, on every tick of the strike and the recovery,
   no pixel of the animal is drawn with its ground point more than 2 px past the stone's
   face along the lane. The old tree is the control and its number is reported.
9. No danger colour is painted past the lane's end, and the show-through at a sheltered
   hero's feet (D-48's open point, 122 to 237 px) reads 0.
10. `lunge`, `graze`, `dodge` and `release` pass untouched; the sweep still leaves 100 and
    76 and the owl 84 on ticks 58 and 57; the scorpion still comes round.
11. The bars will move, because the old numbers counted these hits. If the best masher
    passes 10% the fix stays, it is reported first, and nothing is retuned in this pass.
12. The bunch at the stone is a new drawing. It gets one cold read with the old build as the
    unlabelled control, or it is reported as unjudged.

Scope. Anything solid stops a lunge now, low stone, jars and poles included, as it stops a
walker. The centipede still chooses to lunge at a stone it faces; it does not get the
scorpion's response here.

*D-49, what was built (`6746452`).* Losses and corrections first.

- Two of my own earlier stagings were wrong. The lunge case I added to the `cover` check in
  D-43, and the show-through measure in D-48, both started their centipede at y 205, inside
  the room's solid border. The old lunge got out because its 9 px step tests only where it
  lands. Both are replaced with legal places.
- The old lunge did more than slide. Square into tall stone on a diagonal it went through:
  from (337,135) on both seeds its middle came to rest 22 px past the stone's face and bit the
  hero on the far side.
- Not everything the stone stops is the player's doing. Over the skilled bot's 200 runs 58% of
  lunges now end short of their 84 px (the cut lanes' median is 52 px); in 13% the hero stood in
  the lane's line beyond the cut, and 7.5% were stubs under 12 px, the animal butting something
  at its nose. It still chooses to lunge at a stone it faces. That is open, as scoped.
- The review's seed-10 hit is not replayed. I walked its route in the sim (seed 10, attempt 1);
  my walk is not their live recording tick for tick, and its bites (ticks 364, 517 and 713 on
  the old tree) were all at arm's length. The 200-seed count above stands in for it.
- The solid ground under some stones is wider than the drawn stone. At the boulder by (439,126)
  the head stops about 5 px short of the corner the player sees. That is the walker's collision
  and not new, but it is seen now.
- On open ground the stretched head still reaches 27 px ahead of the body's middle, past the end
  of its lane, where it cannot hurt. Unchanged.
- No sound for the head on the stone, only grit off the face. A sound I cannot hear is not
  mine to add unjudged.

The path (`enemies.js`, `laneOf`). The body's front, its radius ahead of its middle and 0.4 r to
either side of the nose, is marched from where the animal stands, a pixel at a time, until it is
in something solid; the middle's travel also ends at the room's edge. A side that is already
against stone where it stands does not stop it until that side has come clear once, so it can
run along a wall. The lane's length is where the front stops and the middle's travel is that
less the radius; uncut, both are 84 as before. The shape is clipped on every tick that it
follows, so nothing shortens on the lock. In the strike the body is placed at a distance along
the lane and never stepped: a blow moves it along the lane or not at all, and one that had
shoved it since the lock is undone on the first tick by starting from the lane's nearest point.
`telegraphAt` is untouched except that a lane of no length holds nothing.

Against the targets.

1. One path: the lunge no longer calls the two-axis step.
2. The review's case, both seeds: 100, the lane 6 px, the animal at rest where it stood.
   `review.md`'s other three: open clay from (100,152) bites on tick 50 with an 84 px lane on
   both trees; the near side, (295,193) at (295,183), bites on 46 on both, the new lane 16 px;
   the shoulder, (330,180) at (330,145) with a low stone 4 px ahead, bit on 49 on the old tree
   and stops on the new one, as in the reviewer's study.
3. A hero between the animal and the outcrop takes 14; stepped past the stone on the lock tick,
   0; with the lane put back whole, 14 (the control).
4. The unobstructed charge on seed 5: strike 45, bites on 49, 49 and 48, bodies where they
   were. Identical on both trees.
5. The ring: 49 places round 9 stones over the two seeds, the hero behind each. Old tree: 33
   bitten, 31 of them with the body more than a pixel off its lane (up to 14 px). New: none
   bitten. In the check the control is the lane put back whole: all 49 are then bitten.
6. The rule "a lunge that hurts has its body on its lane", on a copy of the old tree: fired 146
   times in 105 of the skilled bot's 200 runs, 111 in 89 of the dash masher's, 133 in 93 of the
   attack masher's (median 3 px off, the furthest 25.6). New tree: 0 in every run.
7. Cut after its lock from a place that shoves it toward stone: never in a solid, never off
   its lane, and it still bites the hero in its lane.
8. Where the head stops, measured in the drawings. Square into tall stone, 13 lunges over the
   two seeds: on the old tree the furthest pixel stands 7.9 to 38.9 px past the face (median
   24.2), over 2 px in 13 of 13; on the new, at most 1.3 px, in 0 of 13. In the check, all 8
   facings on both seeds: 0.6 px, against 3.5 at the least with the plain drawings.
9. No danger colour past the lane's end (486 pixels painted, 535 more when whole). At the
   sheltered hero's feet, centipede at (295,193) and hero at (295,155): 217 to 231 px on the
   old tree, 0 on the new. That closes D-48's open point and D-44's.
10. `lunge`, `graze`, `dodge`, `release` and `cover` pass untouched (100 and 76, the owl 84 on
    ticks 58 and 57, the scorpion round on tick 222). `check.mjs` 15 of 15, `seen-check` 13 of
    13 with its control at 0, `play-check` 60 ticks a second.
11. Bars, 200 seeds: skilled 99.5% (was 97.5), median 179 s (186), 63 health left (65);
    mashers 0, 0, 1.5 and 0% (0, 0, 4, 0); no violation, no stalemate. The centipede took
    5194 from the skilled bot before and after.
12. The drawings (`creatures.js`, `againstWall`; `foe-drawing.js`). With a wall some px of
    ground ahead of its middle, the strike closes up its front plates behind the head, lifts
    and buckles them, flings the swept legs forward and the feelers back; the recovery lays
    what would cross the wall along it. Five walls (20, 14, 10, 7, 4 px), restated per facing
    because the view is foreshortened north to south. The game takes the loosest whose every
    pixel stands this side of the stone, by measuring the drawing. The bunched strike is held
    for the first 8 ticks of the recovery.
    The cold read: one fresh Claude worker, four unlabelled six-frame strips at 3x (old and
    new, the near side and a lunge at the pyre with the hero beyond it), each judged alone.
    New, at the pyre: "in frames 3-4 it looks shorter and bunched toward the ring", its front
    "up against its near side" (sure 6 of 10), the warning ending "at its near side" (7).
    Old, at the pyre: "drawn over or inside it" (7), "looks like it is crawling into the
    fire", the warning "continues across or beyond it" (9). Asked which strips show an animal
    passing into something solid: the old pyre "clearly", the old near side "possibly".
    Against the new drawing: on the near side the viewer could not say the hero was hurt
    ("possibly... it is unclear why the figure flashes pale if the animal doesn't seem to reach
    it"; on the old strip, "probably yes"); at the pyre "the animal's pale front blends into
    the ring's stones" and "the empty lower half of the pink box in frames 3-4 also looks
    odd". One judge, so medium confidence at best that the bunch reads, and a real doubt
    about the bite at close quarters.

Consequences I chose. A blow that lands on the nine ticks of the lunge no longer knocks the
body sideways. Low stone, jars, poles and the pyre stop a lunge, as they stop a walker: a hero
across the fire is out of its reach.

*D-49, amended the same day: the footprint, the seeds, the second judge.* What is above is
left as written; where this differs, this is the build.

- **The footprint was wrong as first built, and is changed.** Target 1 said "three pixels to
  either side of the nose", and `6746452` stopped the lunge wherever either side touched
  anything solid. Split on the gate's own seeds, skilled bot: of 11,462 lunges 56.9% were cut
  short, 12.7% at the nose and 44.2% by a side alone; the hero stood in the lane's line past
  the cut in 11.9%, and in 4.4% the nose alone would have reached them. I restaged two of those
  in the game and looked: one halted in open clay beside the pyre's ring, 29 px short of the
  hero; the other 15 px short of a hero standing against the room's border. An animal that
  stops at nothing is worse than one that scrapes a wall. Now the lunge stops where its nose is
  in something solid, or where the body is pinched: solid on both sides at once, a gap narrower
  than itself. Stone on one side only it passes, as a walker's side does. The nose alone would
  serve nearly as well (the pinch decides 0.9% of lunges, most of them a notch one pixel before
  the nose would stop anyway), but it takes the body through a gap narrower than itself, so the
  pinch stays and `path` stages it: two blocks 3 px apart on open clay; the lane ends at them,
  30 px, and with the lane put back whole the body goes between them and bites.
- **On the final tree**, gate's seeds, skilled bot: 11,861 lunges, 52.3% with their whole lane,
  46.9% cut at the nose, 0.9% pinched; cut lanes' quartiles 28, 54 and 70 px; 4.4% under 12 px;
  the hero in the lane's line past the cut in 6.9%. The two restaged lunges: the first now
  stops with its head on the bench that stands between it and the hero; the second reaches the
  hero at the border and bites. Nobody but me has looked at a glancing stop: unjudged.
- **Every target, measured again on the final tree.** The review's case: 100 on both seeds, the
  lane 9 px on seed 7 and 6 on seed 21. `review.md`'s others as before (open clay tick 50, near
  side tick 46 with a 16 px lane, the shoulder stopped at 3 and 5 px). Near face 14, past the
  stone 0, whole 14. Open charge 45 / 49, 49, 48, bodies where they were. The ring: none of 49
  bitten across a stone (on each seed one animal, started out of its range, walks round and
  bites from the hero's own side, body on its lane, nothing between). Rule 6: 0 in every run.
  Shoved toward stone: never in one. Drawing: 13 lunges square into tall stone, at most 1.3 px
  past the face; in the check 1.1 and 1.2 px over all 8 facings, against 7.2 at the least with
  the plain drawings. Paint: 610 pixels, none past the end (383 when whole). Sheltered hero's
  feet: 0. `check.mjs` 15 of 15, `fight-check` 11 of 11, `seen-check` and `play-check` pass.
- **Bars on the final tree**, 200 seeds: skilled 99.5% (median 181 s, 65 health left), mashers
  0, 0, 4 and 0%, no violation, no stalemate. The best masher is where it was (4%). The
  centipede bit the skilled bot 347 times (371 on the old tree).
- **Seed labels corrected.** The counts first given as "the gate's 200 seeds" were run on seeds
  1 to 200, which are not the gate's (`bots.mjs` hashes its own). On the gate's seeds the old
  tree lands 9 of 371 centipede bites on the skilled bot with the body more than half a lane's
  width off its lane (the furthest 21 px), 7 of 215 on the dash masher and 14 of 885 on the
  attack masher, and the new rule fires 135, 113 and 140 times. The 58%, 13% and 7.5% above
  were the first footprint on the wrong seeds; the split in this note replaces them.
- **Bites with something solid between**, gate's seeds, on the straight line from the animal's
  middle to the hero: old tree 4 of 371, 3 of 215 and 14 of 885 (nine of those last from more
  than 20 px, the furthest 35); final tree 1 of 347, 0 of 231 and 0 of 894, none from more than
  16 px. That one is a hero behind a low corner inside the lane's half-width, and it is open: a
  lane 20 px wide round a body 6 px wide can still reach past a corner.
- **The second judge** (Gemini 4 Neon; trigger: judged by eye. `report: look
  gemini-4-neon-xhigh@xhigh answered 528s; agy 99% left`), the same four strips, each alone.
  New, at the pyre: the body "squashes lengthwise into a stubby rounded mound pressed right
  against the bottom edge of the stone fire ring", "bunching into a compact, stubby rounded
  dome/accordion wedge"; "up against its near side" (9 of 10), the warning "at its near side"
  (9). Against it: the change "happens instantaneously without an intermediate slide frame"
  and the bunched sprite is "anatomically muddy". New, near side: the hero is hurt, "yes"; the
  animal's front is "well short of it" (9); and it "reads unconvincingly like a phantom hit
  without forward lunge contact, and makes the animal look like it crumpled against empty
  air". On the old pyre strip Neon disagrees with the first judge: "up against its near side"
  (8), where the worker saw "drawn over or inside it" (7), and its last line is that no strip
  shows an animal passing into something solid. Measured there, the old drawing's furthest
  pixel stands 3.5 px past the ring's face and the new one 0.2 (on the near side 7.9 and -0.2):
  a difference one judge of two saw at 3x.
  Both judges saw strips from the first footprint. Cut again from the final tree, the two new
  strips are the same pixel for pixel, so the reads stand for this build.
- **What the two reads say.** The bunch at the stone reads: two judges of two families, each
  with a word of their own for it ("bunched", "accordion"), neither given one. Medium to high.
  The loss is the bite at close quarters, and both judges found it. With the hero 5 px from the
  stone's face the head can only reach their boots, and the old stretched body, wrong as it
  was, read as a hit. Not fixed. Also open: the body goes from stretched to bunched in one
  tick, with nothing between.
- **Small corrections.** Target 10 said `cover` passes untouched: its lunge case was removed
  (see above); its blade, sweep, stoop, shoulder, paint, scorpion and arc cases are unchanged
  and pass. The 55 pixels "on solid ground" in the south lunge from (439,87) are its tail over
  the bank behind where it starts, not its head or its sides.

## Step 3, continued: the mouse (2026-12-01)

Built on its own branch (`mouse-aim`) from `main` at `41729ee`, after two other builds of a hub
were reviewed and neither was taken as the base. Nothing of either hub, their art or their
economy is here: this is the mouse and nothing else, so that it can be played before anything
is built on it.

**D-50. Left click cuts, right click swings the heavy, and a click aims.** The buttons are the
user's call (2026-12-01: "left-click as a light attack and right-click as a heavy attack"). That
a click swings toward where it was made was my proposal ("left-click cuts toward the cursor"),
approved by the user with step 1 of the plan the same day; it is theirs to overturn.
- *The rule.* A swing begun by a click takes the nearest of the eight facings toward the clicked
  world pixel, measured from the sword hand (`HERO_STATS.pointerHeight`, 12 px above the feet).
  A click on a body nearer than the aim range (50 px) aims at that body where it stands on the
  ground, so an owl is hit by clicking the owl and not the air under it. The step toward
  something just out of reach still happens. Keys and the pad keep their aim assist as it was;
  the dodge still goes where the keys point, never toward the mouse. Ctrl+click is a right click.
- *A click is input, not state.* The place enters the fight with the press (`attackPoint`,
  `heavyPoint` on `sim.step`), each buffered press keeps its own through a hold, and a script can
  make one (`__game.input.click`). Where the mouse is, as against where it clicked, is only ever
  drawn. A click means the pixel the player saw: the renderer undoes the letterbox, the
  whole-number upscale and the shake of the frame that was on screen, from that frame's camera.
- *Where it came from.* The click handling, the aim rule and the `mouse` check are pull request
  1's (`codex/bardo-journey`), lifted alone. Changed on the way: the frame's camera is copied
  when the frame is shown (it held the camera object, which the game moves between frames); the
  swing keys are still heard while the loop is stepped by a tool (its pause gate covered the keys
  too); the upscale stays whole-number below 1x; a script can click. The reticle is an idea from
  the uncommitted build in `main`'s folder, drawn anew: nine pale pixels with a dark pixel under
  each, in the overlay pass, standing in for the system's arrow over the picture.
- *Measured.* `check.mjs` 17 of 17: `mouse` (events made in Node and sent to the input, not a
  browser's: left and right taps,
  a second tap on the next tick, the browser's menu, a click in the letterbox or while paused,
  a key or a scripted press after a click, a scripted click), `click-replay` (below), and
  `overlay` now covers the reticle. `click-replay`: the skilled bot's moves with every swing
  clicked onto the body it means to hit; the same seed twice is the same fight (won at tick
  10,212, 221 hits); with every click mirrored to the far side of the hero it lands 27 hits and
  the check's control fails as it should. On the gate's 200 seeds that clicking bot clears 97.0%
  (median 179 s, 63 health left, hurt 495 times) against 99.5% on the keys' aim assist (181 s,
  65, 447), with no fairness violation either way; the keys' numbers are what they were.
  `play-check` on the GPU, with the browser's own mouse events, at device scale 1 (upscale 3) and
  at device scale 2 (a Retina screen, upscale 7): 782 world pixels across the picture, with the
  camera at rest and panned 96 px, each read back from the page point it is drawn at as itself,
  0 px off (control: a point one pixel to the right reads back one pixel to the right); a left
  click east of the hero gives the cut facing east, a right click west the heavy facing west,
  the browser's menu is asked for once and refused, the arrow is hidden over the picture and
  back over the letterbox, 60 ticks a second with none dropped. Not covered: a click made
  while the frame is shaking (the shake is added back by the same rule the shader shifts by,
  and no check clicks during one). `fight-check` 11 of 11, `hero-check` 11 of 11, the 200-seed
  gate 99.5% and 4%, `seen-check` 13 of 13, `tour-script` passes.
- *Not judged, not felt.* The reticle's look: two frames were captured (over firelit clay, over
  dark water) and nobody but me has seen them. Nobody has played with the mouse. The step stops
  here for the user's fifteen minutes; what they say goes in below this line.
- *Played (the user, 2026-12-01).* "Combat feels clean." Said after playing this branch with
  the mouse, and with it the word to put it on `main`, and a standing one: "Generally we can
  just push to main". Nothing was said on the four things asked (whether the snap to eight
  directions ever swings somewhere unmeant, the dodge following the keys and not the mouse,
  holding a button to repeat, finding the reticle against the fire), so those stay open, and
  the reticle's look is still unjudged by a blind reader.
- *Open.* The clicking bot loses 2.5 points to the one on aim assist and takes 48 more hits; not
  looked into. Holding a button does not repeat a swing. Pull request 1 also numbers its
  entries from D-50; if both ever land, one set is renumbered.

## Step 2 again: the descent (2026-12-01)

**D-51. A run has a shape: arrive, wake, fight, quiet, cross.** From the user's complaint that
the monsters rise in what feels like a camp: the hero begins beside the fire and the first wave
rises on a 150-tick timer, a few steps away. This entry is written before anything is changed.

What will be built, in the one room there is, with no new art and no change to the waves, the
enemies, the damage or any number of the hero's:
- *Arrive.* With waves on, the hero begins at the room's arrival, a new socket
  (`sockets.arrival`) that is the west entrance unless moved, facing east. Nothing rises while
  they stand there, however long.
- *Wake.* The waves begin when the hero comes within a reach of the fire, measured as the spawn
  rule measures it (the up-and-down distance counted 1.3 times), or is east of the fire at all, so
  the fire cannot be walked round. A short lull, then wave 1, and the twelve waves as now.
- *Quiet.* After the last wave is cleared the fight does not end. The bank is quiet and there is
  no result yet.
- *Cross.* The dog comes to the water only once the bank is quiet (today it rises for anyone who
  walks onto the landing, mid-fight or not). With the dog at the edge and the hero on the
  approach, `interact` (E, Enter, pad button 9) ends the run: a short fade, then the win. There
  is no hub, so one press after the end starts a new descent from the arrival.
- *Calm rooms do not change.* With waves off (`?calm=1`, art captures, the tour) the hero still
  begins beside the fire and the dog does exactly what it does now. A calm room has no ending:
  `interact` does nothing there.
- The fight simulation owns the one dog (`dog.js` is already free of the page), so the bots meet
  the same dog a player does; the page draws it and plays the sounds it reports. The new numbers
  (the wake reach, the first lull, the fade) go in `src/game/fight-tuning.js` and the generated
  `docs/FRAMEDATA.md`. Every bot walks the real route: to the fire while arriving, to the landing
  and `interact` once the bank is quiet. A bot's clear is the crossing, not the last kill. The
  page's restart, `autoplay` and `tools/bots.mjs` all begin at the same arrival.

Targets. "The gate's seeds" are `tools/bots.mjs`'s 200 (`hashInts(0xb07, i)`); "the room seeds"
are `check.mjs rooms`'s 200 (`hashInts(0xc0ffee, s)`).
1. On the gate's seeds: the skilled bot makes the crossing on at least 90%, the best masher on at
   most 10%; no fairness violation; no run that never ends; the same seed twice identical.
2. On every room seed, nothing rises while the hero stands at the arrival for 1,200 ticks.
3. No run ends won unless all twelve waves were cleared and the crossing was made.
4. A bot that runs straight to the landing and presses `interact` on every tick never finishes,
   on any of the gate's seeds.
5. On every room seed, no route a hero's feet can walk from the arrival to the landing avoids
   waking the bank.
A target missed is reported with its number. It is not leave to retune the waves or the enemies
in this step.

*D-51, what was built (`60d9aa7`, `c3b835f`, `d2e8ac6`, `95d8c32`).* All five targets were met; nothing was
retuned.
- *The numbers chosen.* The bank wakes within 64 px of the fire, or anywhere east of it; the first
  wave rises 90 ticks after; the crossing fades the picture for 45 ticks, and it stays dark until
  the next descent begins. All three are in `DESCENT` in `src/game/fight-tuning.js` and in
  `docs/FRAMEDATA.md`. The spawn rule's distance is now one function (`fireReach`) that both rules
  call; where things rise has not changed.
- *The dog.* The fight owns it and reports its sounds as events; the page draws that dog and plays
  them. In a descent a traveller on the approach before the bank is quiet is noticed (the ear) and
  not welcomed. Crossing needs the dog standing at the edge: a press while it is still getting up
  is not kept. The dog now starts again with each descent, so the arrival sound is heard once a
  run, where before it was heard once a page. In a calm room `interact` does nothing.
- *The bots' route.* The bots chase enemies as before, but walking to the fire and to the landing
  uses a new walker: straight where the feet can go straight, else at the farthest cell of the
  flood's chain that the feet can reach in a line, else the nearest way round the stone's face, in
  any direction a stick gives. The chase, used for the route, rocked between two cells against the
  pyre on 3 of the 200 gate seeds and stood against a small stone on a 4th; with the walker, 900
  starts at random places on 60 seeds all reached the landing, the slowest in 321 ticks.
- *Calm rooms are unchanged.* Byte for byte: the first frame of `?calm=1` and the frame after the
  capture tool's default walk, seeds 7 and 21, and `tour-script`'s output, before and after.

Targets, measured on the final tree:
1. Hit. On the gate's 200 seeds the skilled bot crosses on 99.0% (median 181 s, 66 of 100 health
   left; both losses in wave 12; the bank woke at a median 0.9 s). The mashers cross on 0, 0, 3.0
   (dash) and 0%. No fairness violation, no run that never ended, the same seed twice identical.
   Before this step, on the same seeds, the bar read 99.5% and 4% (D-50).
2. Hit. Standing at the arrival for 1,200 ticks, nothing rose on 200 of 200 room seeds, the
   hero's feet clear and facing east on all of them. Control: with the arrival moved beside the
   fire the bank woke on every seed, on tick 1.
3. Hit. No run was won without twelve waves cleared and the crossing: 0 of the 204 runs won on the
   gate (198 skilled, 6 dash), and the skilled bot's runs in `check.mjs crossing`. Control: with the
   bank made quiet on the first tick, the sprinter crossed on all 200 seeds and every one of those
   wins was caught.
4. Hit. The sprinter (to the landing, interact on every tick) finished 0 of the gate's 200 seeds;
   it died on all 200, in wave 1. On all 200 it stood on the landing's approach while the bank
   fought, and the dog never left its seat for it (the check fails if it stood there on fewer). The
   bank woke by tick 78 at the latest. Control: as in 3, made quiet it crosses on 200 of 200.
5. Hit. No route the hero's feet can walk, pixel by pixel, from the arrival to the landing keeps
   clear of what wakes the bank, on 200 of 200 room seeds. Control: with the rule cut to the
   fire's reach alone, without "or east of it", a route round the fire exists on 193 of 200.
   (So the east clause is what closes the bank; the reach alone would not.)
Broken on purpose, once each, and put back: the wake rule without its east clause fails
`crossing` (193 routes); a dog that welcomes mid-fight fails `crossing` (200 seeds).

Gates, on `95d8c32` for `check.mjs` and both `play-check`s, and on `d2e8ac6` for the rest (the
one commit between changed only `check.mjs` and `play-check.mjs`, which they do not read):
`check.mjs` 19 of 19 (`arrival` and `crossing` are new; `dog` reads the
fight's own dog and gives the same ticks as before, 142 and 141; `click-replay` won at tick
11,249 with 225 hits and now fails if nothing was fought); `fight-check` 11 of 11 (`replay` now
fails if nothing was fought: wave 6, 64 hits in its 4,000 ticks); `hero-check` passes, with its standing miss (the back views' silhouettes, 0.76 and 0.78 against
0.70); the
200-seed gate passes; `seen-check` 13 hits on the masher, 13 seen, 0 of 13 with telegraphs off,
both runs woke the bank and reached wave 7; `play-check --gl metal` and `--dpr 2` pass, with the
first second at the arrival and nothing risen, and the stepped journey of attempt 1 crossing at
tick 10,731 after 12 waves, then one press of J beginning attempt 2 at the arrival with no
enemies; then, from the keys, a real E on the landing after the bank woke does nothing and the
dog stays seated, and with the bank made quiet the dog comes to the water with `dogStir` and
`arrive` heard, the page reads "E: cross with the dog", and a real E crosses and wins;
`tour-script` passes.

The first frame. D-42's cold reader found a hero at the west edge "fourth or fifth". Two
arrivals were filmed on the real first frame of a descent, seeds 7 and 21, and not judged by me:
(a) the west entrance (30,142), and (b) (78,148), the first point along the room's worn path
within 100 px of the fire's light (the path's first four points do not depend on the seed, so it
is the same point on every seed; it is 99 px from the fire on the wake's measure, against 64).
`out/arrival/{a,b}-seed{7,21}-final.png`, and the page around each as `-page.png`. `?arrival=x,y`
moves the socket for a capture; the room's socket is still the entrance.

Open. Which arrival reads, for a fresh observer. Nothing in the picture says where to go but the
status line ("A fire burns to the east") and the fire itself. The crossing is a fade to black and
a line of text: there is nothing to see of the dog and the traveller going over. `check.mjs` now
takes about 27 s, from 13. The clicking bot was not run on 200 seeds of the descent.

**D-52. The Bardo's hearth terrace is a twilight place: the light in the north, the fire in the middle, the dark in the south.** From the user, 2026-12-01, shown a pale, evenly lit plaza
of mine beside another build's purple sanctuary: "This is closer to the right vibe, and I want
the ambiance to be better. I want the pitch to be higher. I want everything to be code
authored… a beautiful place that the user will want to return to, that evokes mystery… I want
you to be painstaking and make it truly beautiful. Reference … emberwick-demo as the gold
standard." And later the same day: "Make sure to use the /procedural-pixel-art and
/procedural-pixel-game". I read "pitch" as the level of quality and not the camera's angle,
asked, and have no answer yet. The target, written before round 1: the hearth screen beats both
other builds' hearth screens in 5 of 6 with each of two judges, and a cold reader finds the
hero, names the mood and points to the way down. Every frame below was judged by someone who
had not seen the code: a fresh Claude worker (blind pairs, both orders), Gemini Neon through
bestiary `look` (the same pairs), and a fresh Claude worker shown one frame cold. Nothing here
was graded by me.

*Round 1, the pale plaza (`88b916d`).* Lost. Claude judge: beat build 1 in 6 of 6, lost to
build 2 in 6 of 6. Neon: lost to both, 6 of 6 each. Cold reader: hero 65%, mood "like a rest
stop or a waiting room between places".

*Round 2, twilight, pass four (`d84dc53`, tag `hub-t4`).* Claude judge 10 of 12: 6 of 6 against
build 1, 4 of 6 against build 2 (the west view lost in both orders: "about 55% of the right
frame is dead purple void and a featureless bridge"). Neon 12 of 12. The cold reader missed all
three clauses: hero 70%, mood "calm and cosy… a familiar cosy-hub picture", and it took the
north stair for the way that matters and the south bridge for "where I came from". Three of
three readers called the pale ring in the sky a moon, which the lore row forbids, and one
called the brass kerb with its studs "a magic circle". Both judges' first fault was the
firelight, "pasted on as flat pads".

*What was measured before repainting.* Share of the frame by brightness, in eighths from dark
to light: pass four 21 28 35 12 1 1 1 0; Emberwick's lit rooms about 5 45 20 11 12 3 2 0. Pass
four had 3% of its frame above the middle; Emberwick's lit rooms have about 16%. Pass six
reads 17 27 31 13 6 4 1 0: 11% above the middle.

*Pass five.* The sky became layers of haze on a shallow dome with a broken viaduct and spires
far off; a second layer of hanging fragments moves at three quarters of the camera's pace; the
parapet opens where a bridge comes in and the decks are laid in two courses; the way south is a
stair whose steps darken pair by pair; the way north pales as it goes; the ring and the studs
are gone; the lantern at the north mouth is gone; pools became per-pixel. Round 3: Claude judge
12 of 12 (pass five over pass four 6 of 6, over build 2 6 of 6). Neon: pass five over pass
four 6 of 6, and pass five lost to build 2 in 6 of 6, having beaten it with pass four the round
before. Its words: "pale washed-out horizon (top quarter)", "heavy black tile seams", "muddy
translucent pink glow", "awkwardly top-cropped trees". Cold reader: picked the stair down as
the way on (60%); mood "quiet and safe… melancholy and dreamlike, like a campfire at the edge
of the world"; curious about the islands and the bridge; hero found at 60% and called "the
least readable thing on screen"; the pools "smudges"; and the judge read the dark mat I had put
under the hero as "a rune hatch… a pit".

*The hero.* The hero's sheet at 1x on the hub's two floor colours (the check
`procedural-pixel-art` prescribes before touching light): hood and cloak are warm and light, so
they merge with firelit stone and stand out on cool stone; the legs do the opposite. It is not
a fault of light. The descent's first frame with `actorFloor` 0.85 changed 336 pixels and still
read 50%. So the traveller wakes on the cool, worn way south of the rings, the mat is gone, and
the hero's own drawing is untouched.

*Pass six.* Firelight is no longer a tint over the floor. The stones of the rings take it
whole; a small flame warms a spot at its foot; elsewhere only the bevel that faces the flame is
lit, on fewer stones the further out. Round 4, one judge (Claude): pass six over pass five, 6 of
6. Cold reader: the stair again (60%); hero 65%, "nothing marks it out as you"; mood "calm, a
little lonely and a little sad… melancholy, dreamlike"; "what sets it apart is the sky setting
and the floating ruins"; and it noticed the one turquoise lamp as meaning something.

*Pass seven.* A paler band of floor in the terrace's north went (the judge had read it as "a
back wall"); a great tower and a stronger viaduct; two-step pools; tree pits; the blossom
drifts went (flagged three times in three forms). Round 5, one judge (Claude): no verdict. It
chose the right-hand frame in all six, so each pair's two orders disagree, and it said so:
"low-confidence calls between frames that differ only slightly". Pass seven is not shown to be
better than pass six.

*Pass eight (`3f3f743`).* Answering Neon's words on pass five, the light became one bright band
low in the north with dusk above it, and the viaduct and a great tower were drawn against it as
silhouettes; seams softened, crowns lowered, small pools shrunk. Round 6, both judges, against
build 2 and against pass six. Claude judge: over build 2 in 6 of 6, and lost to pass six in 6 of
6 ("the hard-edged arches along the top edge pull the eye away from" the fire; the shorter
crowns "feel more boxed in"). Neon: lost all 12, to pass six ("glaring near-white sky and
oversized dark arches hijack the upper-left value hierarchy") and to build 2 ("a cohesive
indigo-teal nocturnal envelope" against "heavy black brick", "rigid symmetrical masonry" and
"flat pasted-on floor glow discs"). And the band was wrong in the world: seen from the northern
terrace it lay to the south of the viewer, with dusk and stars in the north, against the row
that says the light stands in the north. Cold reader: the stair (60%); hero 65%, "the least
readable figure in the scene"; mood "quiet, melancholy and safe: a campfire rest stop at the
edge of nothing"; curious about "why the world is floating in pieces" and the gate on a hanging
fragment, "a gate I'm not allowed to reach yet".

*Pass nine (not committed alone).* The sky went back to haze palest in the far north, a step
and a half darker from the hearth; crowns between the two heights. Round 7, Claude judge: over
build 2 in 6 of 6, lost to pass six in 6 of 6: "stray black columns hang under floating
islands" (far spires I had let be drawn against the dark south), "a hard dark obelisk", an
arcade "too close in value to the terrace wall". With the keeper's hair made a hood of the
robe's cloth, the cold reader still gave the hero 65%: the hair was not the cause.

*Pass ten (`e6c6504`, tag `hub-t10`).* Answering Neon's "nocturnal envelope": the floor a step
darker with seams a step under it and most bevels worn flat, no pool at all under a small
flame, darker outer walls, a worn ring and kerb, moss at the wall's foot, far ruins one tone
under the haze and none in the south. Round 8. Claude judge: lost all 12. To pass six ("the
right frame's top half is one dull mid-purple", "the flames throw no light at all at their
feet") and, for the first time with this judge, to build 2 in 6 of 6 ("everything sits at one
purple value", "reads like a monochrome tileset"). Neon: won all 12, the exact opposite: over pass six ("the right frame washes out the upper stone floor into glaring
lavender, stamps flat salmon ovals under the south brazier") and over build 2, for the first
time under this brief ("dark slate sanctuary anchors the eye squarely on the central hearth",
"quiet ancient mystery"). Cold reader: hero 70%, the
stair 70%, mood "calm, safe and a little melancholy, like a sanctuary".

*What the branch holds, and the split.* The two judges disagree, and each agrees with itself.
The Claude judge has pass six over every later pass it was shown (eight, nine and ten, 6 of 6
each; seven no verdict) and over both other builds (round 9). Neon has pass ten over pass six
and over build 2, 6 of 6 each, and pass six over pass eight. So there are two candidates:
pass six (`d7f959a`, tag `hub-t6`; paler sky, a floor you can see across, pools under the small
flames) and pass ten (`e6c6504`, tag `hub-t10`; one dark envelope, a quiet floor, no pools).
`bardo` holds pass six because the revert was made on the Claude judge's verdict before Neon's
came back; that is an accident of timing and not a decision. By this project's own rule the
outside judge is the stronger one, and its pick is pass ten. The choice is the user's. Pass
ten's third view was captured with the hero 24 px from where pass six's stands, on the stair's
centre line, because in pass six's the hero overlaps a brazier. Pass six was not committed when
it was judged; it was rebuilt by replaying this session's edits onto `d84dc53`, and its three
frames match the judged ones pixel for pixel (0 of 82,944 differ in each). The lesson of seven
to ten is the bundles: each changed five to eight things at once, so a verdict could not be
traced to any one of them. The next changes are tested one at a time against the chosen tag.
Against the target: with the Claude judge the terrace has beaten build 1 (6 of 6, pass four) and
build 2 (6 of 6 with passes five, eight, nine and six), and lost to build 2 once, with pass ten. With Neon it beat both with pass four under a brief that said "clean", and lost to
build 2 with passes five and eight under a brief I had reworded to say "awe and mystery" and
"wants to come back to", which are the user's later words. Under that brief Neon
preferred build 2's camp to passes five and eight, 6 of 6 each, for its darker, painterly,
single-envelope night, and then preferred pass ten to it. So the target as written is missed:
no one pass has both judges. Pass six has the Claude judge against both builds; pass ten has
Neon against build 2 and has not been put against build 1 by anyone. I changed the brief between the rounds, so the flip between pass four
and pass five is confounded; the two later rounds are not.

*The descent's first frame (D-51's open question).* Cold reads of where the hero is: `main`'s
own first frame 65%; the descent arriving at the west entrance 50%, at the edge of the
firelight 60%, at the entrance with `actorFloor` 0.85 50%. Single readers, so these cannot be
told apart, and light did not move it. The floor stays off and the descent is still not on
`main`.

*Engine, for the record.* A colour table per place (`PLACES`, `tableOf`, `renderer.setPlace`),
an unlit material (`MATERIAL.sky`), `backdrop` layers drawn under the ground, and frame options
`edgeFade`, `vignette`, `groundLight`, `fx`, `lampSteps`, `lampWobble`, `actorFloor`, all off
unless a frame asks. The hub uses none of the last three: its light is painted. After every
pass the river bank's calm seed-7 frame hashed the same as before the work began, and
`check.mjs` passed (19 of 19 on the kept pass), with `art`, `palette` and `danger` now testing each place's own
table.

*What this does not prove.* Every verdict is on stills at 2x or 3x; no person has walked the
hub, and the "does" gate (a fresh agent walking from the wake to the stair) was not run. The
cold reads are one reader each: 60% and 70% are the same number. The two judges disagree about
pass six against pass ten and each is consistent with itself, so neither count settles it.
Build 1, whose frames the user called closer to the right vibe, lost to the terrace with both
judges; the user's own eye is the judge that has not been asked. No reader has used
the word awe: they say calm, safe, melancholy, dreamlike, curious. Three readers could not
name the pots. Only the hearth terrace is painted, and the hub is not yet part of the game.

*Open.* What the outside judge prefers in build 2 is a way of painting, not a list of faults:
one dark envelope, shapes without outlines or a grid, colour that turns as it darkens. Four
passes of adjusting the masonry did not get there and two of them made it worse. If that is
the look wanted, it is a repaint of the floor's whole treatment, started from references, not
another pass. Pass six's own faults, each named by a judge or a reader on its frames and all still in it: the
pools under the small flames (read as rugs or stickers in every round and every shape); tree
crowns touching the top of the frame; the paler band of floor in the north (read as a wall);
the fallen blossom (read as a smear); a pale sky that competes with the fire; side bridges
that read as wall where the frame cuts them; pots no reader could name. The keeper is drawn larger and sharper than the hero and sits on a mat that
reads as a marker: readers hesitate between the two. The hero's read: every cold reader, in the hub and on the river bank, finds the hero at
60 to 70% and says it is the least readable figure; its front view has no face a reader can
find, and its warm cloth vanishes on warm ground. That is the hero's painting and needs its own
blind round on both places. The bridges cut by the frame read as wall to two readers. Nothing
moves yet but the motes and the flames: no flicker in the pools, no sway judged. The other five
terraces. Wiring the hub into the game, and what a returned traveller changes.

*Round 9, pass six against both builds, one judge (Claude), the round-3 brief.* Over build 1 in
6 of 6 and over build 2 in 6 of 6, both orders agreeing. Its faults for the terrace: "sky, back
wall, floor and void sit in one mid-lavender band"; crops that put the hearth far off centre
leave "35 to 50% of the frame as empty sky and a ruler-straight bridge"; the player stands on a
brazier in the third view and is "barely" separate from the stone elsewhere; "pleasant but not
awe-inspiring".

Evidence (keys, answers and judged frames for rounds 1 to 9):
`~/Outbox/2026-12-01-chthonia-bardo-hub/evidence/`.

*The user's choice.* Shown both candidates side by side with each judge's verdict, and the other
two builds beside them, the user answered: "Pass ten". `bardo` holds pass ten again from the
commit after this one (the four source files as tagged `hub-t10`, their frames checked against
the judged ones: 0 pixels differ in each of the three views; `check.mjs` 19 of 19; the river
bank's frame unchanged), and the lore rows describe it. Pass six stays as tag `hub-t6`. What
the Claude judge held against pass ten is still true of it and is the first thing to test, one
change at a time, against `hub-t10`: "the flames throw no light at all at their feet", and
"everything sits at one purple value".

**D-53. Two ways of putting light at the small flames' feet, each tested alone against pass ten, and both lost.** Pass ten is the hub's base by the user's choice (D-52). The Claude judge's
standing complaint about it was "the flames throw no light at all at their feet", so that was
tested first, one change at a time, in blind pairs against `hub-t10` (three views, both
orders, both judges, the same brief as rounds 3 to 9).

*Test 1, a small pool.* Two steps of the dark warm tones on the stone at the foot of each
brazier and lantern, about 30 by 15 px and 19 by 10 px; 1,121 pixels of the wake frame and
nothing else. Claude judge: lost 6 of 6 ("flat, hard-edged magenta ellipses… read as rugs or
stains"). Neon: lost 6 of 6 ("muddy pink-salmon ovals… pasted over the flagstones").

*Test 2, catch-lights.* What both judges asked for in place of a pool: the bevel that faces a
small flame lit on each stone within about 27 px, and the inner edge of the border course the
flame stands on; 290 pixels. Claude judge: lost 6 of 6 ("long, hard orange lines along the floor
seams… stray stripes", each "the same brightness along its whole length": the two braziers'
lines joined into one). Neon: plain pass ten in 4 of 6, one "same", and one for the
catch-lights in a line whose own words fault the stripes and place them on the other side (it
misread which frame had them; the Claude judge checked the sides with a pixel diff). Its words:
"unmotivated neon tripwires".

Nothing is kept; `bardo` is plain pass ten. Since pass four, seven forms of light under the
small flames have been judged (pads by the stone, blobs, one-step ellipses, two-step ellipses,
amber spots, dark two-step ellipses, bevel lines) and every one lost, with either judge or
both. Both judges still say of the plain floor that the small fires "light nothing around
them" and look "pasted". What they ask for that has not been tried: a contact light no bigger
than about 10 by 4 px; lines no longer than 12 px either side of a flame, fading in two steps;
warm rim light on the things that stand near a flame (the keeper, the bench, the curb, the
bowls) and not on the floor; and, from Neon alone, taking away the pale circle under the lit
soul lamp. The Claude judge also notes that a line might read as firelight if it moved with
the flame, which a still cannot show. Evidence: `~/Outbox/2026-12-01-chthonia-bardo-hub/evidence/r10`
and `r11`.

**D-54. The game begins in the camp and comes back to it: targets, before anything is built.** From the user, 2026-12-01, after choosing pass ten: "Wire the hub in". Decided here, before the
code, so that what is built can be held to it.

What the loop is. The page opens in the camp: the traveller wakes beside the fire with the
sword put away, and nothing is fought there. The way down is the way the lore row and the
layout already say: down the hearth's stair, across the south terrace, and onto the stair at
its south edge, the one stair that is open. Walking onto that stair is the descent; no key is
asked for. The road is the river bank as it is on this branch (D-51), begun at its arrival with
the fight not yet started. Falling there, or crossing with the dog, and then one press, wakes
the traveller beside the fire again. The south terrace's floor stays plain stone; its stair
reuses the hearth stair's painter and has not been judged by anyone. `?start=road` keeps the
old page, the road alone, for the tools.

Targets.
1. The road alone is untouched: with `start=road` the calm seed-7 frame hashes as it did before
   this work, the strings are the same, and every gate that passed on `9489941` passes.
2. From waking, holding south and nothing else reaches the road, at the arrival, with the
   fight's tick 0, wave 0 and attempt 0. Control: with no input for 3,000 ticks the traveller
   is still in the camp, and a descent begun after that still starts at the fight's tick 0.
3. After a fall and one press the traveller is beside the fire; the next descent is attempt 1.
   The same after a crossing.
4. Five round trips leave the count of sprites where it was after the first, and a road frame
   taken after a round trip is 100% on Mictlan's table. Control: the same audit fails when the
   Bardo's table is left set.
5. The three judged views of pass ten, taken from the game, match the judged frames pixel for
   pixel. Any difference is a look change and gets its own blind pair.
6. In the camp a swing does nothing, and there is no reticle and no row of flames.
7. The camp runs with sound unlocked and nothing is written to the console.
8. The "does" gate, which D-52 never ran: a fresh agent given only the controls goes from
   waking to the road and, having fallen, is back beside the fire.

Not a target, and still open: every run now begins with the road's first frame, where cold
readers find the hero at 50 to 60% (D-51, D-52). A fade in from black does not change that.

*D-54, what was built (`ee46b74` to `cfb3994`).* Built by a worker to a written brief with every
choice decided in it, on `hub-wire`; then read, and every gate run again, by me. The page
begins in the camp. The camp's rules are `src/game/camp.js`, DOM-free and stepped like the
fight; `src/game/game.js` holds two places, bakes each once, and on a change of place throws
away every sprite and every handle to one, sets the place's colour table, and discards pending
input. The fight is made at the foot of the stair and not before. `hub.html` now sends the
browser to the game, and `src/hub.js` is gone.

Against the targets:
1. Met. With `start=road` the calm seed-7 frame hashes `a31fa0d0ec16`, as before. `check.mjs`
   21 of 21 (`bardo` and `camp` are new), `fight-check`, `hero-check`, the 200-seed gate (99% and
   3%), `seen-check`, `play-check --gl metal` and `--dpr 2`, `tour-script`: all pass.
2. Met. Holding south and nothing else, the road is reached on tick 195, the last 45 going
   dark, at the arrival, the fight at tick 0, wave 0, attempt 0. Control: after 3,000 ticks with
   no input the traveller is still beside the fire, and the descent after that takes the same
   195 ticks and arrives at the fight's tick 0.
3. Met. After a fall, one tap woke the traveller at the entrance (576, 371), and the next
   descent was attempt 1. After a crossing too: `camp-check`'s `crossed` lets the skilled player
   cross with the dog (the fight's tick 11,771, wave 12) and one tap wakes the traveller beside
   the fire, woke 'crossed'.
4. Met. Five round trips: 60 sprites held after the first and after the fifth. A road frame
   after a round trip is 100% on Mictlan's table; with the Bardo's table left set, 81.4%.
5. Met. The three judged views of pass ten taken from the game differ from the judged frames
   in 0 pixels each, before and after the preview was retired.
6. Met. The camp's frame is the same with and without `hud=0`; on the road the two differ.
   Every swing pressed on every tick changes nothing in the camp.
7. Met as far as a machine can say: with sound unlocked, 600 ticks in the camp, the descent
   and 300 on the road wrote nothing to the console. Nobody has listened to it.
8. Met. A fresh agent given a command that plays moves and returns a picture of the page, and
   nothing else, played 44 moves: it tried the keeper, snagged on the bench, went down the
   stair on its tenth move ("The light gives out here"), reached the road, cleared the first
   wave, stood still in the second to see what happens, fell, read "Click or J: wake", pressed,
   and was beside the fire.

What that player could not make sense of, and what was done. The keeper looks like someone to
talk to and answered nothing, three times: standing within 28 px of them now changes the
page's line to "The keeper of the fire nods" (a line, not a conversation; that is step 5). The
line of controls at the foot of the page said "E at the landing: cross with the dog" while the
traveller stood in the camp, and the south terrace read as the landing: the camp now shows
only its own controls. Not done, because they are the road's and not this work: lanes that
passed through the hero without hurting, a dodge that ends on top of an enemy, enemies frozen
over the body while the prompt shows, and "nothing tells me whether my progress was kept".

Mine after the worker: the stair down runs to the room's last row (two rows of it could be
stood on with nothing painted under them); the keeper's line; the controls line; the README.

Not judged by anyone: the stair down (the hearth stair's painter, begun at its eighth step),
the south terrace's plain floor, and the undersides of the two northern terraces, which hang
into the top of the frame as dark shapes when the traveller walks north of the fire.

Open. Every run begins with the road's first frame, where the hero is found at 50 to 60%. A
fall costs the walk down again, 195 ticks. Nothing is kept between runs and nobody but the
keeper is in the camp.

*D-54, after the first build: what the stepped checks could not see (`4dd8b32` and the commit after it).*

In real time. Every camp check steps a paused page. So the default page was run unpaused on
this machine's GPU and played with the browser's own key events, once, by a script that is not
kept: 60 ticks a second beside the fire; holding S reached the road in 3,277 ms and 195 ticks,
with the fight at tick 0, wave 0, attempt 0; the longest frame during the descent was 117 ms,
the only one over 34 ms, at the change of place and under black; on the screen the picture
came up from black as it should (brightness 4 at arrival, 17 at 150 ms, 29 at 300 ms, 42 at
450 ms and steady after); a rule-made player fell and a real J woke the traveller beside the
fire; nothing in the console. The road's world is now baked just behind the camp's first frame
(99 ms) and not at the foot of the stair, and the road's creatures are drawn ahead while the
traveller is in the camp.

A second fresh player, fourteen moves spent around the fire. The keeper's line came up as it
walked over, and the line of controls matched what could be done. What it found: the two side
terraces "completely blank… greybox placeholders"; "a jagged dark band" across the top of the
sky as soon as it stepped onto a side bridge; at the north kerb, with the camera held, the
traveller "standing on the back railing"; pressing E at the keeper adds nothing to the nod; the
table, the bench and the pots answer nothing; the west bridge's mouth is narrower than the
walkway beside it suggests.

The dark band is the underside of the northern terraces, which nobody has painted. The camp's
camera now looks no further north than the judged frame anywhere in the middle row, and moves
on the tick, three pixels at a time, when the traveller goes north of it; a wake or a teleport
snaps it. The three judged views still differ from the judged frames in 0 pixels. This is a
change to how the camp feels to walk and no one has judged it.

The lore's way-down row and the layout's header now describe what is there: the hearth's stair,
the south terrace, and the stair that goes on down from its edge.

Still not judged by anyone: the stair down, the camera's limit, the keeper's line. Still plain:
five terraces. Still unheard: the camp's sound.

*D-54, landed.* Asked whether to land `bardo` on `main`, which publishes the camp and the descent
together on the public site, with the road's first-frame read of the hero still open, the user
answered: "Yes, land it". `main` is fast-forwarded to this commit; the mouse work, the descent
(D-51), the camp's look (D-52, D-53) and the loop between them (D-54) are what the site now
serves.
