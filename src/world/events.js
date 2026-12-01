// Interactive Mythic Events along Apanohuayan (the Water Passage of Mictlan).
// Every encounter is grounded in primary Mexica sources recorded in docs/LORE.md
// (Sahagún FC 3 App., Leyenda de los Soles, FC 1 ch. 3). Mechanical choices and
// outcomes are OURS. No dead person is ever fought, mocked, or looted; no dog is
// ever harmed. 100% DOM-free and deterministic via src/engine/rng.js.

import { createRng, hashInts } from '../engine/rng.js';

/**
 * @typedef {{
 *   log: string,
 *   heal?: number,
 *   maxHpDelta?: number,
 *   hpCost?: number,
 *   chalchihuitl?: number,
 *   grantBoon?: string | boolean,
 *   deity?: string,
 *   grantArtifact?: string | boolean,
 *   curse?: string,
 *   temperDelta?: number
 * }} EventOutcome
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   outcomeHint: string,
 *   canPick?: (run: any) => boolean,
 *   apply: (run: any, rng?: ReturnType<typeof createRng>) => EventOutcome
 * }} EventChoice
 *
 * @typedef {{
 *   id: string,
 *   title: string,
 *   subtitle: string,
 *   source: string,
 *   propArt: string,
 *   text: string,
 *   choices: EventChoice[]
 * }} MythicEvent
 */

const hpOf = (run) => run?.hp ?? 100;
const maxHpOf = (run) => run?.maxHp ?? 100;
const currencyOf = (run) => run?.chalchihuitl ?? 0;

/** @type {MythicEvent[]} */
export const MYTHIC_EVENTS = [
  {
    id: 'eighty_day_kin_fire',
    title: 'The Eighty-Day Kin-Fire',
    subtitle: 'Offerings arriving from the living',
    source: 'Florentine Codex, Book 3, App. fol. 26r',
    propArt: 'mictlan.pyre',
    text: 'Fresh split pine flares on the clay bank — an eighty-day burning from a grieving hearth above, arrived whole along the water passage. Its warm circle pushes back the dark.',
    choices: [
      {
        id: 'warm_hands',
        label: 'Warm Yourself by the Hearth',
        outcomeHint: 'Restore 40% HP',
        apply(run) {
          const heal = Math.max(1, Math.round(maxHpOf(run) * 0.4));
          return {
            log: 'Resinous pine heat steadies your breath and mends your strength.',
            heal,
          };
        },
      },
      {
        id: 'tend_pine',
        label: 'Tend the Pyre with Split Pine',
        outcomeHint: 'Blessing of Xiuhtecuhtli · +10 Chalchihuitl',
        apply() {
          return {
            log: 'Clean sparks spiral into the dark; Xiuhtecuhtli answers the tended hearth.',
            grantBoon: 'xiuhtecuhtli',
            deity: 'xiuhtecuhtli',
            chalchihuitl: 10,
          };
        },
      },
      {
        id: 'gather_cinder',
        label: 'Gather Greenstone Cinders',
        outcomeHint: '+10 Max HP · +30 Chalchihuitl',
        apply() {
          return {
            log: 'Beneath the white ash rests a smooth greenstone bead, warm against your palm.',
            maxHpDelta: 10,
            heal: 10,
            chalchihuitl: 30,
          };
        },
      },
    ],
  },
  {
    id: 'unbored_conch',
    title: 'The Unbored Conch',
    subtitle: 'An echo of Quetzalcoatl\'s trial',
    source: 'Leyenda de los Soles, pp. 120–121',
    propArt: 'mictlan.shrine',
    text: 'On a wet basalt slab rests a sealed white tecciztli conch with no holes, like the test once set by Mictlantecuhtli. Inside a damp drift log beside it, bees hum and small worms stir.',
    choices: [
      {
        id: 'summon_worms',
        label: 'Let the Worms Bore and the Bees Sound It',
        outcomeHint: 'Blessing of Ehecatl-Quetzalcoatl',
        apply() {
          return {
            log: 'A hollow note rolls across the dark river, answering the wind lord who walked this road before you.',
            grantBoon: 'ehecatl',
            deity: 'ehecatl',
          };
        },
      },
      {
        id: 'keep_shell',
        label: 'Carry the Bored Tecciztli',
        outcomeHint: 'Receive Bored Tecciztli relic',
        apply() {
          return {
            log: 'You tuck the perforated conch into your sash; crisp gusts gather at your heels.',
            grantArtifact: 'bored_tecciztli',
          };
        },
      },
      {
        id: 'force_breath',
        label: 'Force Breath Through the Seal',
        outcomeHint: 'Lose 12 HP · +1 Weapon Temper (this run)',
        canPick: (run) => hpOf(run) > 15,
        apply() {
          return {
            log: 'Your chest aches against the cold shell, yet a ringing tremor hardens the edge of your weapon.',
            hpCost: 12,
            temperDelta: 1,
          };
        },
      },
    ],
  },
  {
    id: 'white_and_black_dogs',
    title: 'The White & Black Dogs',
    subtitle: 'Two watchers on the wet strand',
    source: 'Florentine Codex, Book 3, App. fol. 26v',
    propArt: 'mictlan.bundle',
    text: 'Two small dogs sit on the clay strand. The white dog lifts its paws from the silt: "I have just washed myself." The black dog turns from the water: "I have just stained myself." Neither will swim the ford, yet both know the passage.',
    choices: [
      {
        id: 'share_cotton',
        label: 'Leave Loose White Cotton Between Them',
        outcomeHint: 'Receive Dog\'s Cotton Collar relic · Restore 20 HP',
        apply() {
          return {
            log: 'Both dogs sniff the unspun cotton with quiet gravity and nudge a knotted collar toward your boots.',
            grantArtifact: 'coci_collar',
            heal: 20,
          };
        },
      },
      {
        id: 'sit_patiently',
        label: 'Rest Quietly Beside the Strand',
        outcomeHint: '+15 Max HP · Restore 25 HP',
        apply() {
          return {
            log: 'You wait without haste. The damp chill off the river loosens its hold on your heart.',
            maxHpDelta: 15,
            heal: 25,
          };
        },
      },
      {
        id: 'follow_gaze',
        label: 'Search Where the White Dog Looks',
        outcomeHint: '+35 Chalchihuitl',
        apply() {
          return {
            log: 'Along the clean silt line lie smooth fragments of greenstone washed from the shallow bend.',
            chalchihuitl: 35,
          };
        },
      },
    ],
  },
  {
    id: 'half_burned_loom_shield',
    title: 'Half-Burned Loom & Shield',
    subtitle: 'Shelter sent against the blade-wind',
    source: 'Florentine Codex, Book 3, App. fols. 25v–26r',
    propArt: 'mictlan.loom_relic',
    text: 'Beside grey ash rest scorched offerings sent to shield the dead from the cutting cold: a half-burned chimalli shield and a weaver\'s wooden tzotzopaztli batten, both still faintly warm.',
    choices: [
      {
        id: 'take_chimalli',
        label: 'Shelter Behind the Half-Burned Chimalli',
        outcomeHint: 'Receive Half-Burned Chimalli relic · +10 Max HP',
        apply() {
          return {
            log: 'You bear the charred rim with care; the biting wind breaks softly against its edge.',
            grantArtifact: 'half_burned_chimalli',
            maxHpDelta: 10,
            heal: 10,
          };
        },
      },
      {
        id: 'take_batten',
        label: 'Carry the Tzotzopaztli Batten',
        outcomeHint: 'Receive Tzotzopaztli Batten relic · +15 Chalchihuitl',
        apply() {
          return {
            log: 'Smooth hardwood, worn by a lifetime at the loom, steadies your stance and rhythm.',
            grantArtifact: 'tzotzopaztli_batten',
            chalchihuitl: 15,
          };
        },
      },
      {
        id: 'strike_obsidian',
        label: 'Strike Obsidian Sparks Over the Ash',
        outcomeHint: 'Blessing of Itzpapalotl',
        apply() {
          return {
            log: 'Black glass catches dry ember; sharp sparks lift into the dark like clawed wings.',
            grantBoon: 'itzpapalotl',
            deity: 'itzpapalotl',
          };
        },
      },
    ],
  },
  {
    id: 'tezcatlipoca_mirror',
    title: 'Tezcatlipoca\'s Obsidian Mirror',
    subtitle: 'He who both afflicts and bestows',
    source: 'Florentine Codex, Book 1, ch. 3',
    propArt: 'mictlan.monolith',
    text: 'A round disc of polished black itztli stands upright in dark clay. Its face holds no flame, only thin smoke and a reflection that answers your motion a half-beat late.',
    choices: [
      {
        id: 'accept_pact',
        label: 'Look Deep Into the Smoking Mirror',
        outcomeHint: 'Blessing of Tezcatlipoca · +1 Weapon Temper · Curse: +20% damage taken',
        apply() {
          return {
            log: 'Your shadow parts cleanly from your heels, keener than steel, while a cold crack crosses your chest.',
            grantBoon: 'tezcatlipoca',
            deity: 'tezcatlipoca',
            temperDelta: 1,
            curse: 'glass_heart',
          };
        },
      },
      {
        id: 'cold_edge',
        label: 'Press Your Palm to the Cold Edge',
        outcomeHint: 'Lose 18 HP · Random relic · +25 Chalchihuitl',
        canPick: (run) => hpOf(run) > 22,
        apply() {
          return {
            log: 'The mirror takes its measure without malice and leaves a quiet offering in the silt.',
            hpCost: 18,
            grantArtifact: true,
            chalchihuitl: 25,
          };
        },
      },
      {
        id: 'pass_in_silence',
        label: 'Bow and Walk Past in Silence',
        outcomeHint: 'Restore 15 HP · +10 Chalchihuitl',
        apply() {
          return {
            log: 'Thin smoke settles smooth across the obsidian glass. Nothing follows you down the road.',
            heal: 15,
            chalchihuitl: 10,
          };
        },
      },
    ],
  },
  {
    id: 'paper_bundle_cairn',
    title: 'The Paper-Bundle Cairn',
    subtitle: 'Folded bark passes for the road',
    source: 'Florentine Codex, Book 3, App. fols. 25v–26r',
    propArt: 'mictlan.cairn',
    text: 'Basalt river stones stacked waist-high hold folded packets of amatl bark paper tied with loose cotton and chili-red thread — one bundle prepared for each passage on the road.',
    choices: [
      {
        id: 'take_bundle',
        label: 'Take a Folded Amatl Bundle',
        outcomeHint: 'Receive Amatl Paper Bundle relic',
        apply() {
          return {
            log: 'Crisp bark paper tucked under your mantle eases the crossing ahead.',
            grantArtifact: 'amatl_bundle',
          };
        },
      },
      {
        id: 'leave_greenstone',
        label: 'Weight the Cairn with Greenstone',
        outcomeHint: 'Spend 15 Chalchihuitl · Deity Blessing · +10 Max HP',
        canPick: (run) => currencyOf(run) >= 15,
        apply() {
          return {
            log: 'The stones settle with a low chime; a presence along the road turns to bestow its favor.',
            chalchihuitl: -15,
            grantBoon: true,
            maxHpDelta: 10,
            heal: 10,
          };
        },
      },
      {
        id: 'wind_thread',
        label: 'Wind the Chili-Red Thread',
        outcomeHint: 'Receive Chili-Red Cotton Thread relic',
        apply() {
          return {
            log: 'You bind the dyed red thread neatly round your grip, sharpening your follow-through.',
            grantArtifact: 'chilli_thread',
          };
        },
      },
    ],
  },
  {
    id: 'quiet_pyre',
    title: 'The Quiet Pyre',
    subtitle: 'In the place with no smoke hole',
    source: 'Florentine Codex, Book 3, App. fols. 24r & 26r',
    propArt: 'mictlan.jar_shrine',
    text: 'In the dark with no smoke hole and no fireplace, one low bed of coals still breathes beside an untouched earthenware comitl water jar set down for the journey.',
    choices: [
      {
        id: 'drink_comitl',
        label: 'Drink from the Comitl Water Jar',
        outcomeHint: 'Restore 50% HP · Receive Comitl Water Jar relic',
        apply(run) {
          const heal = Math.max(1, Math.round(maxHpOf(run) * 0.5));
          return {
            log: 'Cool clear water steadies your limbs for the ford ahead.',
            heal,
            grantArtifact: 'comitl_jar',
          };
        },
      },
      {
        id: 'stoke_blade',
        label: 'Stoke the Coals Around Your Weapon',
        outcomeHint: '+1 Weapon Temper (this run)',
        apply() {
          return {
            log: 'A single clean orange flare runs the length of your weapon before the ash settles back to grey.',
            temperDelta: 1,
          };
        },
      },
      {
        id: 'pour_libation',
        label: 'Pour a Libation onto the Clay',
        outcomeHint: '+20 Max HP · +20 Chalchihuitl',
        apply() {
          return {
            log: 'The dark bank drinks without sound; quiet endurance settles into your greenstone heart.',
            maxHpDelta: 20,
            heal: 20,
            chalchihuitl: 20,
          };
        },
      },
    ],
  },
];

/** @type {Record<string, MythicEvent>} */
export const EVENTS_BY_ID = Object.fromEntries(MYTHIC_EVENTS.map((ev) => [ev.id, ev]));

/** @param {string} id @returns {MythicEvent | null} */
export function getEvent(id) {
  return EVENTS_BY_ID[id] ?? null;
}

/**
 * Deterministically pick an unused mythic event for a given seed.
 * Falls back to the full pool once all 7 have been seen in the current run.
 * @param {number} seed
 * @param {string[] | Set<string>} [usedIds]
 * @returns {MythicEvent}
 */
export function pickEvent(seed, usedIds = []) {
  const used = usedIds instanceof Set ? usedIds : new Set(usedIds ?? []);
  const pool = MYTHIC_EVENTS.filter((ev) => !used.has(ev.id));
  const list = pool.length ? pool : MYTHIC_EVENTS;
  const rng = createRng(hashInts(seed >>> 0, 0x3e1e7, used.size));
  return rng.pick(list);
}
