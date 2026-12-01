// The four waiting travellers. Each occupation gets a distinct silhouette at the native
// pixel grid. Boots and stool hold their registration while the hands and equipment move.
import { registerArt } from '../../registry.js';
import { grid, R } from '../../paintkit.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';

export const RESIDENT_ANCHOR = { x: 18, y: 34 };
const size = { w: 40, h: 38 };

// The high cheek and the light-facing edge of the cloth catch the sky. A lamp's core is
// emissive, while silver, brass, skin and fabric all respond to the lights in the camp.
const COMMON = {
  o: R('indigo', 0), k: R('stone', 1), i: R('stone', 3), j: R('ash', 3),
  b: R('silt', 2), B: R('silt', 4), t: R('umber', 3), T: R('umber', 6),
  d: R('umber', 4), s: R('umber', 6), S: R('umber', 7),
  m: R('stone', 4), M: R('obsidian', 5), W: R('bone', 6),
  g: R('silt', 5), G: R('ember', 6), f: R('ember', 5), F: R('ember', 7),
};
const WARDROBE = {
  keeper: { a: R('water', 3), A: R('turq', 3), p: R('turq', 5), c: R('bone', 3), C: R('bone', 5) },
  smith: { a: R('silt', 3), A: R('umber', 5), p: R('umber', 6), c: R('water', 4), C: R('water', 6) },
  weaver: { a: R('indigo', 2), A: R('indigo', 4), p: R('indigo', 5), c: R('turq', 3), C: R('turq', 6) },
  pilot: { a: R('water', 3), A: R('water', 4), p: R('water', 6), c: R('silt', 5), C: R('bone', 4) },
};

/** Nell shields the lamp with her free hand as it swings back toward her. */
function keeper(draw, frame) {
  draw(11, 26, [
    '...aaaaaacc', '..aAAaaaccC', '..aAAaaaccC', '...oBBooBB',
    '...oBBooBB', '...obb..BBo', '..oBBbo.BBbo', '..ooooo.oooo',
  ]);
  const y = frame === 1 ? -1 : 0;
  draw(8, 13 + y, [
    '.......ccC', '.....pACCCca', '....pAcCCCaAA', '...pAACCCaaAAA',
    '..pAAACaaAAAAaa', '.pAAApcCCAAAAaaa', '.aAApAcCCAAAaaaa',
    'aAApacccCAAAaaaa', 'aAaaaAcCAAAaaaAa', 'aAaaAAcAAAaaaAAa',
    '.aaAAAcAAaaaaAaa', '..aAAcaAAaaaaaa', '...aaaAAaaaaaa',
    '...pAAaaaaaaac', '..aAAAaaaaaccC', '..aaaaaaaaaCC',
  ]);
  // Swept hair, a low silver bun at the nape, and her face in three-quarter profile.
  draw(9, 5 + y, [
    '......jjjW', '....jjWWWWWj', '...jjjjjWWCCj', '..iiijjjjsss',
    '.jjjiijjsSSS', 'iWWWjiidsSoS', 'ijWjjiiddsSSS', '.jjjii.dsss',
    '..ii...ddS', '.......ccCC',
  ]);
  // Raised wrist and the loop of the lantern stay connected as its body rocks one pixel.
  draw(20, 17 + y, ['aAApp', 'aAApSsd', '.aAAssSsd', '..aaad.ss']);
  const swing = frame === 2 ? 1 : 0;
  draw(26 + swing, 19 + y, [
    '..gg', '.g..g', '.g..g', 'ggGGgg', 'ogffgo', 'ogFFgo', 'ogWFgo', 'ogffgo', '.gGGg', '..go',
  ]);
}

/** Orris rests the hammer head on his left shoulder, rubbing the nick at the haft. */
function smith(draw, frame) {
  draw(9, 25, [
    '...aaAAaaAAAaa', '...aAAa.aaAAaa', '...BBa...BBBao', '..BBBb...BBBB',
    '..BBBB...oBBB', '..BBbb...oBBBo', '.oBBBbo..oBBBBo', 'oBBBBbo..oBBBBBo', 'oooooo...ooooooo',
  ]);
  const y = frame === 2 ? 1 : 0;
  draw(8, 13 + y, [
    '......ccCcCCc', '....cCWCccCCCc', '..ccCCCpAAccCCC', '.cCCCcaAAAAacCCC',
    '.cCCsdaAAAAaacCC', '.ssSSsaApAAAAssS', 'dsSSSdApAAAAAsssS', 'ddsssdApAAAAAdssSS',
    '.ddddaAApAAAAdSSSs', '...bdAAbbGGbbdSSs', '....aapAAAAAAAdd', '...aaapAAAAAaaa', '...aapAAAAAaaaa',
    '...aaAAAAAAaaaa', '...aaAAAtaaapaa', '..aaaAAtTaapaa', '..aaaaaTaaaaaa',
  ]);
  draw(12, 5 + y, [
    '....iiii', '...iWWMMj', '..ijMMjjMs', '..iissSSsSd', '.iikgGggGGo',
    '.ijkgWGgWGo', '.jjiiddsssS', '..jMWWssds', '...jWMMWd', '....jMMj',
  ]);
  // A wide, slightly upturned iron head, with two bevels and a distinct eye for the handle.
  draw(3, 7 + y, [
    '..mMMM', '.mWWMMmm', 'mMMMMMTTm', '.mmMmTgMm', '..mmTTo', '...tTt', '....tTt',
    '.....tTt', '......tTt', '.......tTt', '........tTt', '.........tTt', '..........tTt',
  ]);
  draw(10, 16 + y, frame === 2 ? ['..sSS', '.sSSds', '.dsss', '..dss'] : ['.ssS', 'sSSSd', '.dsss', '..dd']);
}

/** Fen sits on a folding stool, drawing a loose blue thread through a wooden frame. */
function weaver(draw, frame) {
  draw(7, 24, [
    '..ttTTTTTt', '.ttTTTTTTtt', '.tTTTTTTTtt', '..ttt..ttt', '...tTt.tt',
    '...tTttt', '....tTt', '...ttTTt', '..tt..tTt', '.tt....tTt',
  ]);
  draw(11, 23, [
    '....aAAAaaa', '..aAAApAAAaaa', '.aAApAAAAAAaAa', '.apAAAAAAaaaAAa', '..aaaaAAa...aAa',
    '....aAaa....aAa', '....aAa.....bBb', '....bBb.....BBb', '....bBbo...oBBBbo', '...oBBBbo...ooooo',
    '...oooooo',
  ]);
  const y = frame === 1 ? -1 : 0;
  draw(7, 13 + y, [
    '......pppp', '....ppCCCaA', '...ppCCCCCAA', '..ppCCccCAAa', '.pAAcCAACCAA',
    '.AAAaaAAcCAA', 'aAAAaaAAAaaAa', 'aAAaaAAAAAaAA', 'aAaaaAAAAAAaa', '.aaaAAAppAAaa',
    '..aaaAAAAAppa', '...aaAAAapppA', '...aaAAApAAaa',
  ]);
  draw(9, 4 + y, [
    '.....kkii', '....ikjji', '....ijjji', '.....jjj', '....ppppp',
    '...ppAAAAs', '..ppAAkkssd', '..aAkkksSSS', '..akkiidsSo', '..aiiiiddsSS', '...ii.dsss',
  ]);
  // The open spaces inside the loom let the thread read against Fen's dark sleeve.
  draw(19, 17 + y, [
    '..gTTTTTTTt', '.gT.c.C.cT', '.T..c.C.cT', '.T..CcCccT', '.T..c.C.cT',
    'T..c.C.cT', 'T..CcCccT', 'TTTTTTTTt',
  ]);
  draw(16, 19 + y, frame === 2 ? ['.aAAdSSSCC', 'aAAAssd', '.aaa'] : ['.aAAdSS', 'aAAAssSSC', '.aaa...cCC']);
}

/** Vale's long parted coat and brass telescope take opposite angles as he sights the sky. */
function pilot(draw, frame) {
  draw(11, 24, [
    '..aaAAaaaaaaa', '..aAAaaaaAAaa', '..aAAa..aAAaa', '..aAAa...AAaa', '...aAa...aAAa',
    '...cCa...aCCa', '...bBb....BBb', '...bBb....bBb', '..oBBbo...BBbbo', '.oBBBBo...ooooo',
  ]);
  draw(7, 13, [
    '.......CCCa', '.....CppCccAa', '....pCCccAAAaa', '...pAAccApAAAaa',
    '..pAAAcaAAAAAAaa', '..aAAcAAAAAAAaaA', '..aAAAAaApAAaaa', '..aaAAaAapAAaa',
    '..aaaAAAppaAAa', '..aaAAAAbbGGbb', '..aAAAAaaaAAaa', '..aAAAaa..AAAAa',
    '.aaAAAa...aAAAa', '.aAApA....aAAAAa', 'aAApAa.....aAAAa', 'aAAAA......aAAAAa', 'aaa.........aaaaa',
  ]);
  // The upturned brim exposes one cheek and the ear beneath it.
  draw(8, 3, [
    '....CCcc', '...CCCCCc', '...CCCCCCcc', '...CCCCCcccca', '..ggGGgggcccaaa', '...ppAAAaaaaaaa',
    'pppCCCCCcccccaaaaa', '.CCCcccCCccccaaaa', '....kiiiddsS', '....kiiidsso', '....kkidddssS',
    '.....kGdddss', '......G.dds', '.......CCCC',
  ]);
  // Eyepiece narrow at the cheek, objective wider at the far end. Lift for a short look.
  if (frame === 2) {
    draw(20, 9, [
      '.............GM', '..........gGGMG', '.......gGgGMggg', '....gGgGMgggo',
      '.gggGMgggo', 'gGggggoSS', '......sSs', '.....ssS', '....pAss',
    ]);
  } else {
    draw(19, 15, [
      '............GM', '..........gGGM', '.......gGgGggo', '....gGgGMgg', '.gggGMggdsS',
      '.gGggg.ssS', '.....dssSS', '....pAAs', '...AAaa',
    ]);
  }
}

const TRAVELLERS = { keeper, smith, weaver, pilot };
for (const [id, paint] of Object.entries(TRAVELLERS)) {
  registerArt({
    id: 'bardo.' + id, kind: 'actor', size, anchor: RESIDENT_ANCHOR,
    variants: [{ frame: 0 }, { frame: 1 }, { frame: 2 }],
    bake({ frame = 0 }) {
      const b = new PixelBuf(size.w, size.h);
      const key = {};
      for (const [mark, c] of Object.entries({ ...COMMON, ...WARDROBE[id] })) {
        const e = mark === 'F' || mark === 'f' ? 0.9 : 0.12;
        key[mark] = (x, y) => ({ c, h: Math.max(1, RESIDENT_ANCHOR.y - y), e, n: [(x - 18) * 0.023, 0.26] });
      }
      b.ellipse(18, 33.7, 8, 2.4, { c: R('indigo', 1), h: 0, n: [0, 0] });
      paint((x, y, rows) => grid(b, x, y, rows, key), frame);
      return b;
    },
  });
}
