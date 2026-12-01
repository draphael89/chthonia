// Pixel-art UI & Modal system for Chthonia.
// Manages the viewport-synced overlay stage, room whisper banner, diegetic proximity prompts,
// Boon / Artifact Selection cards, Mythic Event modals, Bardo Smith Forge, Chronicle Stone,
// and Victory / Death Run Chronicle.
//
// Palette invariant: uses Chthonia's bone / obsidian / ember / turquoise / indigo ramps only.
// NEVER uses the reserved cochineal crimson DANGER ramp.
// Full keyboard (1/2/3, WASD/Arrows, J/E/Enter, Esc), mouse, and gamepad navigation.

import { RAMPS } from '../engine/palette.js';
import { bakeArt, getArt, artIds } from '../art/registry.js';

const DEITY_META = {
  xiuhtecuhtli: { name: 'Xiuhtecuhtli', epithet: 'Lord of the Hearth & Year', whisper: 'Your kin burn pine that its warmth may reach the dark road.', icon: 'deity.xiuhtecuhtli' },
  itzpapalotl:  { name: 'Itzpapalotl',  epithet: 'The Obsidian Butterfly',   whisper: 'Sharp itztli wings cut clean through the creatures of ash.', icon: 'deity.itzpapalotl' },
  ehecatl:      { name: 'Ehecatl-Quetzalcoatl', epithet: 'Lord of the Wind', whisper: 'He who sounded the worm-bored conch in Mictlan offers breath.', icon: 'deity.ehecatl' },
  tezcatlipoca: { name: 'Tezcatlipoca', epithet: 'The Smoking Mirror',       whisper: 'Unseen lord who both afflicts and bestows along the passage.', icon: 'deity.tezcatlipoca' },
  artifact:     { name: 'Funerary Offering', epithet: 'Carried From the Living', whisper: 'Burned by kin so the traveller does not walk empty-handed.', icon: 'room.artifact' },
};

const ALL_SYNERGY_FALLBACK = [
  { id: 'syn_pyre_wind',        name: 'Pyre-Wind',        pair: ['Xiuhtecuhtli', 'Ehecatl'],     desc: 'Knocking burning foes triggers a blazing cinder gust.' },
  { id: 'syn_flayed_cinder',    name: 'Flayed Cinder',    pair: ['Xiuhtecuhtli', 'Itzpapalotl'], desc: 'Bleeding foes take intensified burn & ignite on rupture.' },
  { id: 'syn_hearth_mirrors',   name: 'Hearth of Mirrors',pair: ['Xiuhtecuhtli', 'Tezcatlipoca'],desc: 'Detonating a Mark erupts in a hearth-fire shockwave.' },
  { id: 'syn_obsidian_tempest', name: 'Obsidian Tempest', pair: ['Itzpapalotl', 'Ehecatl'],      desc: 'Wall-Slams apply heavy Bleed and trigger obsidian splinters.' },
  { id: 'syn_mirror_cut',       name: 'Mirror-Cut',       pair: ['Itzpapalotl', 'Tezcatlipoca'], desc: 'Shadow Echoes apply Bleed and can trigger Rupture.' },
  { id: 'syn_black_squall',     name: 'Black Squall',     pair: ['Ehecatl', 'Tezcatlipoca'],     desc: 'Gale gusts spread Smoking-Mirror Mark across nearby foes.' },
];

// ---- Built-in 12x12 pixel-art icons (100% PALETTE fallback if fx.icon not yet merged) ----
const FALLBACK_ICONS = {
  'deity.xiuhtecuhtli': {
    grid: [
      '.....3......', '....343.....', '....2343....', '...234432...',
      '..12344321..', '..12334321..', '.1123443211.', '.122333221..',
      '..12233221..', '...122221...', '....1111....', '............',
    ],
    map: { 1: RAMPS.ember[2], 2: RAMPS.ember[4], 3: RAMPS.ember[6], 4: RAMPS.ember[8] },
  },
  'deity.itzpapalotl': {
    grid: [
      '11........11', '121......121', '1231.44.1321', '.1231331321.',
      '..12344321..', '...123321...', '..12344321..', '.1231331321.',
      '1231.22.1321', '121..22..121', '11........11', '............',
    ],
    map: { 1: RAMPS.obsidian[1], 2: RAMPS.obsidian[3], 3: RAMPS.obsidian[5], 4: RAMPS.bone[6] },
  },
  'deity.ehecatl': {
    grid: [
      '....2222....', '..22333322..', '.2344222332.', '.2321111232.',
      '232123321232', '232134431232', '232123211232', '.2321112332.',
      '..23322332..', '...223322...', '.....22.....', '............',
    ],
    map: { 1: RAMPS.turq[1], 2: RAMPS.turq[4], 3: RAMPS.turq[6], 4: RAMPS.bone[6] },
  },
  'deity.tezcatlipoca': {
    grid: [
      '...112211...', '..12233221..', '.1233443321.', '.1231111321.',
      '123124421321', '123144441321', '123124421321', '.1231111321.',
      '.1233223321.', '..12233221..', '...112211...', '............',
    ],
    map: { 1: RAMPS.indigo[1], 2: RAMPS.indigo[3], 3: RAMPS.indigo[5], 4: RAMPS.bone[6] },
  },
  'weapon.sword': {
    grid: [
      '..........33', '.........343', '........342.', '.......342..',
      '......342...', '.....342....', '..2.342.....', '...242......',
      '..122.......', '.12.2.......', '11..........', '............',
    ],
    map: { 1: RAMPS.silt[4], 2: RAMPS.amber[3], 3: RAMPS.obsidian[5], 4: RAMPS.bone[6] },
  },
  'weapon.staff': {
    grid: [
      '........343.', '.......3443.', '.......2332.', '......122...',
      '.....121....', '....121.....', '...121......', '..121.......',
      '.121........', '121.........', '11..........', '............',
    ],
    map: { 1: RAMPS.silt[3], 2: RAMPS.silt[6], 3: RAMPS.ember[5], 4: RAMPS.ember[8] },
  },
  'weapon.daggers': {
    grid: [
      '33........33', '342......243', '.342....243.', '..342..243..',
      '...342243...', '....2332....', '...12..21...', '..11....11..',
      '.11......11.', '............', '............', '............',
    ],
    map: { 1: RAMPS.turq[4], 2: RAMPS.obsidian[3], 3: RAMPS.obsidian[5], 4: RAMPS.bone[6] },
  },
  'currency.chalchihuitl': {
    grid: [
      '.....11.....', '....1221....', '...123321...', '..12344321..',
      '.1234443221.', '.1234332221.', '..12332221..', '...122221...',
      '....1221....', '.....11.....', '............', '............',
    ],
    map: { 1: RAMPS.turq[2], 2: RAMPS.turq[4], 3: RAMPS.turq[6], 4: RAMPS.bone[6] },
  },
  'room.artifact': {
    grid: [
      '....2222....', '...234432...', '..23333332..', '..12233221..',
      '...123321...', '..12344321..', '.1234333221.', '.1233222221.',
      '..12222221..', '...112211...', '....1111....', '............',
    ],
    map: { 1: RAMPS.silt[3], 2: RAMPS.bone[3], 3: RAMPS.bone[5], 4: RAMPS.turq[6] },
  },
};

let knownArtSet = null;
function hasFxIcon() {
  if (!knownArtSet) knownArtSet = new Set(artIds());
  if (knownArtSet.has('fx.icon')) return true;
  try { if (getArt('fx.icon')) { knownArtSet.add('fx.icon'); return true; } } catch { /* not registered */ }
  return false;
}

/** Paint a crisp 12x12 pixel icon onto a <canvas> element. */
function makeIconCanvas(iconId, className = 'card-icon') {
  const cv = document.createElement('canvas');
  cv.width = 12; cv.height = 12;
  cv.className = className;
  const ctx = cv.getContext('2d');
  if (!ctx) return cv;
  ctx.imageSmoothingEnabled = false;

  // Prefer @art-director's registered fx.icon when present
  if (hasFxIcon()) {
    try {
      const buf = bakeArt('fx.icon', { id: iconId }, 1);
      if (buf && buf.w > 0 && buf.h > 0) {
        cv.width = buf.w; cv.height = buf.h;
        ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.color.buffer, buf.color.byteOffset, buf.color.byteLength), buf.w, buf.h), 0, 0);
        return cv;
      }
    } catch { /* fall through to built-in crisp pixel icon */ }
  }

  const fb = FALLBACK_ICONS[iconId] ?? FALLBACK_ICONS['room.artifact'];
  for (let y = 0; y < fb.grid.length; y++) {
    for (let x = 0; x < fb.grid[y].length; x++) {
      const ch = fb.grid[y][x];
      if (ch === '.' || ch === ' ') continue;
      const hex = fb.map[ch];
      if (hex === undefined) continue;
      ctx.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return cv;
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Create the pixel-art UI controller.
 * @param {{ audio?: any, onOpenChange?: (open: boolean) => void }} [opts]
 */
export function createUI(opts = {}) {
  if (typeof document === 'undefined') {
    return {
      isOpen: false, modalKind: null,
      syncViewport() {}, setChromeHidden() {}, setHelp() {}, showBanner() {}, tick() {},
      setPrompt() {}, openBoonDraft() {}, openEvent() {}, openSmith() {}, openChronicle() {},
      openRunSummary() {}, close() {},
    };
  }

  const stage = document.getElementById('ui-stage');
  const banner = document.getElementById('ui-banner');
  const bannerTitle = banner?.querySelector('.banner-title');
  const bannerSub = banner?.querySelector('.banner-sub');
  const promptEl = document.getElementById('ui-prompt');
  const modalEl = document.getElementById('ui-modal');
  const helpEl = document.getElementById('help');
  const audio = opts.audio ?? null;

  let modal = null; // { kind, index, count, onMove, onConfirm, onCancel, onDigit }
  let bannerTicks = 0;
  let lastPromptKey = '';

  const playSfx = (name) => { try { audio?.play?.(name); } catch { /* ignore */ } };

  function syncViewport(canvas, viewW, viewH, scale) {
    if (!stage || !canvas) return;
    const cw = canvas.clientWidth || window.innerWidth;
    const ch = canvas.clientHeight || window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const k = scale > 0 ? scale : Math.max(1, Math.floor(Math.min((cw * dpr) / viewW, (ch * dpr) / viewH)));
    const dw = Math.round((viewW * k) / dpr);
    const dh = Math.round((viewH * k) / dpr);
    const dx = Math.floor((cw - dw) / 2);
    const dy = Math.floor((ch - dh) / 2);
    stage.style.left = `${dx}px`;
    stage.style.top = `${dy}px`;
    stage.style.width = `${dw}px`;
    stage.style.height = `${dh}px`;
    const bottomMargin = ch - (dy + dh);
    stage.classList.toggle('chrome-below', bottomMargin >= 30);
  }

  function setChromeHidden(hidden) {
    stage?.classList.toggle('hidden-chrome', !!hidden);
  }

  function setHelp(html) {
    if (helpEl) helpEl.innerHTML = html;
  }

  function showBanner(title, subtitle = '', ticks = 165) {
    if (!banner || !bannerTitle || !bannerSub) return;
    if (!title) { banner.classList.remove('visible'); bannerTicks = 0; return; }
    bannerTitle.textContent = title;
    bannerSub.textContent = subtitle || '';
    banner.classList.add('visible');
    bannerTicks = ticks;
  }

  function tick() {
    if (bannerTicks > 0 && --bannerTicks === 0) {
      banner?.classList.remove('visible');
    }
  }

  /**
   * Position and display a diegetic proximity prompt over a world object.
   * @param {{ key?: string, label: string, sub?: string } | null} prompt
   * @param {{ nx: number, ny: number } | null} pos normalized 0..1 coordinates inside the 384x216 frame
   */
  function setPrompt(prompt, pos) {
    if (!promptEl) return;
    if (!prompt || modal) {
      if (lastPromptKey !== '') { promptEl.classList.remove('visible'); lastPromptKey = ''; }
      return;
    }
    const nx = Math.max(0.14, Math.min(0.86, pos?.nx ?? 0.5));
    let ny = Math.max(0.14, Math.min(0.88, pos?.ny ?? 0.5));
    const flipBelow = ny < 0.36;
    if (bannerTicks > 0 && ny < 0.36) ny = 0.36;
    const key = `${prompt.key ?? 'E'}|${prompt.label}|${prompt.sub ?? ''}`;
    if (key !== lastPromptKey) {
      lastPromptKey = key;
      promptEl.innerHTML = '';
      promptEl.appendChild(el('span', 'prompt-key', prompt.key ?? 'E'));
      promptEl.appendChild(el('span', '', prompt.label));
      if (prompt.sub) promptEl.appendChild(el('span', 'prompt-sub', prompt.sub));
    }
    promptEl.classList.toggle('below', flipBelow);
    promptEl.style.left = `${(nx * 100).toFixed(2)}%`;
    promptEl.style.top = `${(ny * 100).toFixed(2)}%`;
    promptEl.classList.add('visible');
  }

  function close(silent = false) {
    if (!modal) return;
    const prev = modal;
    modal = null;
    if (modalEl) { modalEl.classList.remove('open'); modalEl.innerHTML = ''; }
    stage?.classList.remove('modal-open');
    opts.onOpenChange?.(false);
    if (!silent) prev.onClose?.();
    document.getElementById('game')?.focus?.();
  }

  function mountModal(panel, controller) {
    if (!modalEl) return;
    modalEl.innerHTML = '';
    modalEl.appendChild(panel);
    modalEl.classList.add('open');
    stage?.classList.add('modal-open');
    setPrompt(null, null);
    modal = controller;
    opts.onOpenChange?.(true);
  }

  // ---- 1. Boon / Artifact Draft Overlay --------------------------------------------------
  function openBoonDraft(cfg) {
    const isArtifact = cfg.kind === 'artifact';
    const offers = cfg.offers ?? [];
    const deityKey = isArtifact ? 'artifact' : (cfg.deity ?? offers[0]?.deity ?? 'xiuhtecuhtli');
    const dm = DEITY_META[deityKey] ?? DEITY_META.xiuhtecuhtli;

    const panel = el('div', `modal-panel ${isArtifact ? '' : `deity-${deityKey}`}`);
    const header = el('div', 'modal-header');
    header.appendChild(makeIconCanvas(dm.icon, 'modal-icon'));
    const hText = el('div');
    hText.appendChild(el('div', 'modal-kicker', isArtifact ? 'OFFERING FOUND' : dm.epithet));
    hText.appendChild(el('h2', 'modal-title', cfg.title ?? (isArtifact ? 'FUNERARY OFFERING' : dm.name)));
    hText.appendChild(el('p', 'modal-sub', cfg.subtitle ?? dm.whisper));
    header.appendChild(hText);
    panel.appendChild(header);

    const grid = el('div', 'card-grid');
    let selected = 0;
    const cards = [];

    const updateSel = (idx) => {
      selected = ((idx % offers.length) + offers.length) % Math.max(1, offers.length);
      cards.forEach((c, i) => c.classList.toggle('selected', i === selected));
    };

    const pick = (idx) => {
      const offer = offers[idx];
      if (!offer) return;
      playSfx(offer.isSynergy ? 'synergy' : 'uiSelect');
      close(true);
      cfg.onPick?.(offer);
    };

    offers.forEach((offer, i) => {
      const d = offer.deity ?? deityKey;
      const card = el('button', `px-card ${isArtifact ? '' : `deity-${d}`}`);
      card.type = 'button';

      const top = el('div', 'card-top');
      top.appendChild(el('span', 'card-key', String(i + 1)));
      const tagText = isArtifact ? 'RELIC' : offer.isSynergy ? 'SYNERGY' : (offer.level > 1 ? `LV ${offer.level}` : 'BLESSING');
      top.appendChild(el('span', 'card-tag', tagText));
      card.appendChild(top);

      const head = el('div', 'card-head');
      const iconId = offer.icon ?? (isArtifact ? 'room.artifact' : `deity.${d}`);
      head.appendChild(makeIconCanvas(iconId, 'card-icon'));
      const ht = el('div');
      ht.appendChild(el('div', 'card-name', offer.name ?? offer.id));
      if (!isArtifact && DEITY_META[d]) ht.appendChild(el('div', 'card-deity', DEITY_META[d].name));
      head.appendChild(ht);
      card.appendChild(head);

      card.appendChild(el('div', 'card-desc', offer.desc ?? ''));

      if (offer.isSynergy || offer.synergyName || offer.synergyPair) {
        const synLabel = offer.synergyName
          ? `✦ FORGES SYNERGY: ${offer.synergyName}`
          : `✦ COMPLETES DUAL-DEITY SYNERGY`;
        card.appendChild(el('div', 'card-synergy', synLabel));
      }

      card.addEventListener('mouseenter', () => { if (selected !== i) { updateSel(i); playSfx('uiMove'); } });
      card.addEventListener('click', () => pick(i));
      cards.push(card);
      grid.appendChild(card);
    });

    panel.appendChild(grid);
    const footer = el('div', 'modal-footer');
    footer.appendChild(el('span', '', 'KEYS 1 / 2 / 3  OR  A / D + J / ENTER'));
    footer.appendChild(el('span', '', isArtifact ? 'PASSIVE OFFERING' : 'CHOOSE ONE BLESSING'));
    panel.appendChild(footer);

    updateSel(0);
    mountModal(panel, {
      kind: isArtifact ? 'artifact' : 'boon',
      onMove: (dx) => { if (offers.length > 1) { updateSel(selected + dx); playSfx('uiMove'); } },
      onConfirm: () => pick(selected),
      onDigit: (d) => { if (d >= 1 && d <= offers.length) pick(d - 1); },
      onCancel: () => { if (cfg.cancellable) close(); },
      onClose: cfg.onClose,
    });
  }

  // ---- 2. Mythic Event Modal -------------------------------------------------------------
  function openEvent(cfg) {
    const ev = cfg.event;
    if (!ev) return;
    const panel = el('div', 'modal-panel');
    const header = el('div', 'modal-header');
    header.appendChild(makeIconCanvas(ev.icon ?? 'room.artifact', 'modal-icon'));
    const hText = el('div');
    if (ev.source) hText.appendChild(el('div', 'event-cite', ev.source));
    hText.appendChild(el('h2', 'modal-title', ev.title ?? ev.id));
    if (ev.subtitle) hText.appendChild(el('p', 'modal-sub', ev.subtitle));
    header.appendChild(hText);
    panel.appendChild(header);

    panel.appendChild(el('div', 'event-body', ev.body ?? ev.text ?? ''));

    const choices = ev.choices ?? [];
    const list = el('div', 'choice-list');
    const btns = [];
    let selected = Math.max(0, choices.findIndex((c) => c.canPick ? c.canPick(cfg.run) : true));
    let resolved = false;

    const updateSel = (idx) => {
      if (!choices.length) return;
      for (let step = 0; step < choices.length; step++) {
        const cand = ((idx + step * (idx >= selected ? 1 : -1)) % choices.length + choices.length) % choices.length;
        const ok = choices[cand].canPick ? choices[cand].canPick(cfg.run) : true;
        if (ok) { selected = cand; break; }
      }
      btns.forEach((b, i) => b.classList.toggle('selected', i === selected));
    };

    const showOutcome = (outcome) => {
      resolved = true;
      list.innerHTML = '';
      list.appendChild(el('div', 'event-outcome', outcome?.log ?? 'You continue along the dark bank.'));
      const row = el('div', 'btn-row');
      const cont = el('button', 'px-btn primary focused', '[E / ENTER] CONTINUE');
      cont.type = 'button';
      cont.addEventListener('click', () => { playSfx('uiSelect'); close(); });
      row.appendChild(cont);
      list.appendChild(row);
    };

    const choose = (idx) => {
      if (resolved) { playSfx('uiSelect'); close(); return; }
      const c = choices[idx];
      if (!c) return;
      if (c.canPick && !c.canPick(cfg.run)) return;
      playSfx('eventChoice');
      const outcome = cfg.onChoose?.(c);
      if (outcome && outcome.log) showOutcome(outcome);
      else close();
    };

    choices.forEach((c, i) => {
      const enabled = c.canPick ? c.canPick(cfg.run) : true;
      const btn = el('button', 'px-choice');
      btn.type = 'button';
      btn.disabled = !enabled;
      const left = el('span', 'choice-left');
      left.appendChild(el('span', 'card-key', String(i + 1)));
      left.appendChild(el('span', '', c.label));
      btn.appendChild(left);
      if (c.outcomeHint) btn.appendChild(el('span', 'choice-hint', c.outcomeHint));
      btn.addEventListener('mouseenter', () => { if (enabled && selected !== i) { selected = i; btns.forEach((b, j) => b.classList.toggle('selected', j === selected)); playSfx('uiMove'); } });
      btn.addEventListener('click', () => choose(i));
      btns.push(btn);
      list.appendChild(btn);
    });

    panel.appendChild(list);
    const footer = el('div', 'modal-footer');
    footer.appendChild(el('span', '', '1 / 2 / 3  OR  W / S + E / ENTER'));
    footer.appendChild(el('span', '', 'APANOHUAYAN ENCOUNTER'));
    panel.appendChild(footer);

    btns.forEach((b, i) => b.classList.toggle('selected', i === selected));
    mountModal(panel, {
      kind: 'event',
      onMove: (dx, dy) => {
        if (resolved) return;
        const delta = dy || dx;
        if (delta) { updateSel(selected + (delta > 0 ? 1 : -1)); playSfx('uiMove'); }
      },
      onConfirm: () => choose(selected),
      onDigit: (d) => { if (!resolved && d >= 1 && d <= choices.length) choose(d - 1); },
      onCancel: () => { if (resolved) close(); },
      onClose: cfg.onClose,
    });
  }

  // ---- 3. Bardo Smith Forge Modal --------------------------------------------------------
  function openSmith(cfg) {
    const weaponIds = ['sword', 'staff', 'daggers'];
    let selected = Math.max(0, weaponIds.indexOf(cfg.selectedWeapon ?? 'sword'));

    const render = () => {
      const meta = cfg.getMeta?.() ?? cfg.meta ?? { chalchihuitl: 0, tempers: {} };
      const panel = el('div', 'modal-panel theme-smith');
      const header = el('div', 'modal-header');
      header.appendChild(makeIconCanvas(`weapon.${weaponIds[selected]}`, 'modal-icon'));
      const hText = el('div');
      hText.appendChild(el('div', 'modal-kicker', 'THE BARDO THRESHOLD'));
      hText.appendChild(el('h2', 'modal-title', 'THE BARDO SMITH'));
      hText.appendChild(el('p', 'modal-sub', 'A fellow dead at a cool anvil. Temper your weapon verbs with Chalchihuitl.'));
      header.appendChild(hText);
      const pill = el('div', 'currency-pill');
      pill.appendChild(makeIconCanvas('currency.chalchihuitl', ''));
      pill.appendChild(el('span', '', String(meta.chalchihuitl ?? 0)));
      header.appendChild(pill);
      panel.appendChild(header);

      const grid = el('div', 'smith-grid');
      weaponIds.forEach((wid, idx) => {
        const w = cfg.weapons?.[wid] ?? { name: wid, subtitle: '', tempers: [] };
        const tier = meta.tempers?.[wid] ?? 0;
        const col = el('div', `smith-col ${idx === selected ? 'selected' : ''}`);
        const ch = el('div', 'smith-col-head');
        ch.appendChild(makeIconCanvas(`weapon.${wid}`, 'card-icon'));
        const ct = el('div');
        ct.appendChild(el('div', 'card-name', w.name ?? wid));
        ct.appendChild(el('div', 'card-deity', `TIER ${tier} / 3${wid === cfg.selectedWeapon ? ' · EQUIPPED' : ''}`));
        ch.appendChild(ct);
        col.appendChild(ch);

        const tempers = w.tempers ?? cfg.upgrades?.[wid] ?? [];
        tempers.forEach((tp, tIdx) => {
          const tNum = tIdx + 1;
          const owned = tier >= tNum;
          const isNext = tier + 1 === tNum;
          const row = el('div', `temper-row ${owned ? 'owned' : isNext ? 'next' : ''}`);
          const rn = el('div', 'temper-name');
          rn.appendChild(el('span', '', `${'I'.repeat(tNum)}. ${tp.name}`));
          if (owned) rn.appendChild(el('span', 'temper-done', 'FORGED'));
          else rn.appendChild(el('span', 'temper-cost', `${tp.cost ?? [30, 65, 110][tIdx]} CHAL`));
          row.appendChild(rn);
          row.appendChild(el('div', 'temper-desc', tp.desc ?? ''));
          col.appendChild(row);
        });

        col.addEventListener('click', () => {
          if (selected !== idx) { selected = idx; playSfx('uiMove'); render(); }
        });
        grid.appendChild(col);
      });
      panel.appendChild(grid);

      const activeId = weaponIds[selected];
      const activeTier = meta.tempers?.[activeId] ?? 0;
      const nextCost = (cfg.weapons?.[activeId]?.tempers?.[activeTier]?.cost) ?? [30, 65, 110][activeTier];
      const canBuy = activeTier < 3 && (meta.chalchihuitl ?? 0) >= nextCost;

      const footer = el('div', 'modal-footer');
      footer.appendChild(el('span', '', 'A / D SELECT · J / ENTER TEMPER · ESC LEAVE'));
      const row = el('div', 'btn-row');
      if (activeId !== cfg.selectedWeapon && cfg.onEquip) {
        const eqBtn = el('button', 'px-btn', 'EQUIP');
        eqBtn.type = 'button';
        eqBtn.addEventListener('click', () => {
          cfg.selectedWeapon = activeId;
          cfg.onEquip(activeId);
          playSfx('weaponEquip');
          render();
        });
        row.appendChild(eqBtn);
      }
      const forgeBtn = el('button', `px-btn ${canBuy ? 'ember' : ''}`, activeTier >= 3 ? 'FULLY TEMPERED' : `TEMPER (${nextCost})`);
      forgeBtn.type = 'button';
      forgeBtn.disabled = !canBuy;
      forgeBtn.addEventListener('click', () => {
        if (!canBuy) return;
        if (cfg.onTemper?.(activeId)) {
          playSfx('forgeTemper');
          render();
        }
      });
      row.appendChild(forgeBtn);
      const closeBtn = el('button', 'px-btn', 'LEAVE');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', () => { playSfx('uiMove'); close(); });
      row.appendChild(closeBtn);
      footer.appendChild(row);
      panel.appendChild(footer);

      mountModal(panel, {
        kind: 'smith',
        onMove: (dx) => { if (dx) { selected = ((selected + dx) % 3 + 3) % 3; playSfx('uiMove'); render(); } },
        onDigit: (d) => { if (d >= 1 && d <= 3) { selected = d - 1; playSfx('uiMove'); render(); } },
        onConfirm: () => {
          const curMeta = cfg.getMeta?.() ?? meta;
          const wid = weaponIds[selected], t = curMeta.tempers?.[wid] ?? 0;
          const c = (cfg.weapons?.[wid]?.tempers?.[t]?.cost) ?? [30, 65, 110][t];
          if (t < 3 && (curMeta.chalchihuitl ?? 0) >= c && cfg.onTemper?.(wid)) {
            playSfx('forgeTemper'); render();
          }
        },
        onCancel: () => { playSfx('uiMove'); close(); },
        onClose: cfg.onClose,
      });
    };

    render();
  }

  // ---- 4. Bardo Chronicle Stone Modal ----------------------------------------------------
  function openChronicle(cfg) {
    const meta = cfg.meta ?? {};
    const foundSyn = new Set(meta.discoveredSynergies ?? []);
    const synDefs = cfg.synergies ?? ALL_SYNERGY_FALLBACK;

    const panel = el('div', 'modal-panel');
    const header = el('div', 'modal-header');
    header.appendChild(makeIconCanvas('currency.chalchihuitl', 'modal-icon'));
    const hText = el('div');
    hText.appendChild(el('div', 'modal-kicker', 'CARVED SLATE RECORD'));
    hText.appendChild(el('h2', 'modal-title', 'THE CHRONICLE STONE'));
    hText.appendChild(el('p', 'modal-sub', 'One waiting threshold opening onto Mictlan — primary sources in docs/LORE.md.'));
    header.appendChild(hText);
    panel.appendChild(header);

    const grid = el('div', 'chronicle-grid');
    // Left column: stats & synergies
    const left = el('div');
    const sg = el('div', 'stat-grid');
    const addStat = (label, val, cls = '') => {
      const b = el('div', 'stat-box');
      b.appendChild(el('div', 'stat-label', label));
      b.appendChild(el('div', `stat-val ${cls}`, String(val)));
      sg.appendChild(b);
    };
    addStat('Descents', meta.runs ?? 0);
    addStat('Crossings', meta.clears ?? 0, 'turq');
    addStat('Chalchihuitl', meta.chalchihuitl ?? 0, 'turq');
    addStat('Synergies', `${foundSyn.size} / ${synDefs.length}`, 'amber');
    left.appendChild(sg);

    const synList = el('div', 'syn-list');
    for (const s of synDefs) {
      const ok = foundSyn.has(s.id);
      const row = el('div', `syn-item ${ok ? 'found' : 'locked'}`);
      row.appendChild(el('span', '', ok ? `✦ ${s.name}` : '◇ Undiscovered Synergy'));
      row.appendChild(el('span', '', ok ? (Array.isArray(s.pair) ? s.pair.join(' + ') : '') : 'Pair two deities'));
      synList.appendChild(row);
    }
    left.appendChild(synList);
    grid.appendChild(left);

    // Right column: combat craft & controls
    const right = el('div');
    const ct = el('div', 'controls-table');
    const rows = [
      ['WASD / Arrows', 'Move (8-way)'],
      ['LMB / J / X', 'Light combo toward click (chain into heavy)'],
      ['RMB / K / C', 'Heavy strike toward click (Ctrl+click works too)'],
      ['Space / Shift', 'Dodge · Ghost-Step right before a strike!'],
      ['Ghost-Step → Cut', 'Empowered Riposte (guaranteed CRIT)'],
      ['Knock → Basalt', 'Wall-Slam crunch & bonus stagger'],
      ['E / Enter', 'Interact · Equip · Enter Exit'],
      ['N / M / P', 'Reduced Motion · Mute · Pause'],
    ];
    for (const [k, v] of rows) {
      const r = el('div', 'controls-row');
      r.appendChild(el('span', '', k));
      r.appendChild(el('span', '', v));
      ct.appendChild(r);
    }
    right.appendChild(ct);
    grid.appendChild(right);
    panel.appendChild(grid);

    const footer = el('div', 'modal-footer');
    footer.appendChild(el('span', '', 'Sources: Sahagún FC 3 App. · Leyenda de los Soles · Vat. A · Dorje 2005'));
    const closeBtn = el('button', 'px-btn primary focused', '[ESC / E] CLOSE');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => { playSfx('uiMove'); close(); });
    footer.appendChild(closeBtn);
    panel.appendChild(footer);

    mountModal(panel, {
      kind: 'chronicle',
      onConfirm: () => { playSfx('uiMove'); close(); },
      onCancel: () => { playSfx('uiMove'); close(); },
      onClose: cfg.onClose,
    });
  }

  // ---- 5. Victory / Death Run Chronicle Modal --------------------------------------------
  function openRunSummary(cfg) {
    const won = !!cfg.won;
    const run = cfg.run ?? {};
    const stats = run.stats ?? {};
    const panel = el('div', `modal-panel ${won ? 'theme-victory' : ''}`);

    const header = el('div', 'modal-header centered');
    header.appendChild(el('div', 'modal-kicker', won ? 'APANOHUAYAN CROSSED' : 'THE DARK WATER KEEPS ITS DEAD'));
    header.appendChild(el('h2', 'modal-title', won ? 'THE FAR BANK REACHED' : 'RETURNED TO THE BARDO'));
    header.appendChild(el('p', 'modal-sub', won
      ? 'The tawny dog carried you across the water passage. Your offerings stay with you.'
      : 'Mictlan is no punishment. Wait in stillness, temper your edge, and descend again.'));
    panel.appendChild(header);

    // Route traversed
    const visited = run.visited ?? [];
    if (visited.length) {
      const trail = el('div', 'route-trail');
      visited.forEach((node, i) => {
        if (i > 0) trail.appendChild(el('span', 'route-arrow', '→'));
        const arch = typeof node === 'string'
          ? (run.graph?.nodes?.[node]?.archetype ?? node)
          : (node.archetype ?? node.id ?? `Stage ${i + 1}`);
        const clean = String(arch).replace(/_/g, ' ');
        trail.appendChild(el('span', `route-node ${arch === 'boss_ford' ? 'boss' : 'done'}`, clean));
      });
      panel.appendChild(trail);
    }

    // Stats grid
    const sg = el('div', 'stat-grid');
    const addStat = (l, v, cls = '') => {
      const b = el('div', 'stat-box');
      b.appendChild(el('div', 'stat-label', l));
      b.appendChild(el('div', `stat-val ${cls}`, String(v)));
      sg.appendChild(b);
    };
    addStat('Weapon', `${(run.weapon ?? 'sword').toUpperCase()} T${run.tempers?.[run.weapon ?? 'sword'] ?? 0}`);
    addStat('Chalchihuitl Carried', `+${run.chalchihuitl ?? 0}`, 'turq');
    addStat('Foes Vanquished', `${stats.kills ?? 0}${stats.elites ? ` (${stats.elites} Elite)` : ''}`);
    addStat('Ghost-Steps · Slams', `${stats.perfectDodges ?? 0} · ${stats.wallSlams ?? 0}`, 'amber');
    panel.appendChild(sg);

    // Boons, Synergies & Artifacts strip
    const boons = run.boons ?? [], syns = run.synergies ?? [], arts = run.artifacts ?? [];
    const synNameMap = Object.fromEntries(ALL_SYNERGY_FALLBACK.map((s) => [s.id, s.name]));
    if (cfg.synergies) {
      for (const s of Object.values(cfg.synergies)) if (s?.id && s?.name) synNameMap[s.id] = s.name;
    }
    if (boons.length || syns.length || arts.length) {
      const strip = el('div', 'chip-strip');
      for (const s of syns) {
        const sid = typeof s === 'string' ? s : s.id;
        const sName = (typeof s === 'object' && s?.name) ? s.name : (synNameMap[sid] ?? String(sid ?? '').replace(/^syn_/, '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
        strip.appendChild(el('span', 'px-chip syn', `✦ ${sName.toUpperCase()}`));
      }
      for (const b of boons) strip.appendChild(el('span', 'px-chip', typeof b === 'string' ? b : (b.name ?? b.id)));
      for (const a of arts) strip.appendChild(el('span', 'px-chip art', typeof a === 'string' ? a : (a.name ?? a.id)));
      panel.appendChild(strip);
    }

    let btnIdx = 0;
    const footer = el('div', 'modal-footer');
    footer.appendChild(el('span', '', `SEED ${run.seed ?? cfg.seed ?? 0}`));
    const row = el('div', 'btn-row');
    const bardoBtn = el('button', 'px-btn primary focused', '[ENTER] RETURN TO BARDO');
    bardoBtn.type = 'button';
    const againBtn = el('button', 'px-btn', '[R] NEW SEED DESCENT');
    againBtn.type = 'button';

    const syncBtns = () => {
      bardoBtn.classList.toggle('focused', btnIdx === 0);
      againBtn.classList.toggle('focused', btnIdx === 1);
    };
    bardoBtn.addEventListener('click', () => { playSfx('uiSelect'); close(true); cfg.onBardo?.(); });
    againBtn.addEventListener('click', () => { playSfx('portalEnter'); close(true); cfg.onNewRun?.(); });
    row.appendChild(bardoBtn);
    row.appendChild(againBtn);
    footer.appendChild(row);
    panel.appendChild(footer);

    mountModal(panel, {
      kind: 'summary',
      onMove: (dx) => { if (dx) { btnIdx = 1 - btnIdx; syncBtns(); playSfx('uiMove'); } },
      onConfirm: () => {
        if (btnIdx === 0) { playSfx('uiSelect'); close(true); cfg.onBardo?.(); }
        else { playSfx('portalEnter'); close(true); cfg.onNewRun?.(); }
      },
      onKey: (code) => {
        if (code === 'KeyR') { playSfx('portalEnter'); close(true); cfg.onNewRun?.(); return true; }
        return false;
      },
      onCancel: () => { playSfx('uiSelect'); close(true); cfg.onBardo?.(); },
    });
  }

  // ---- Keyboard navigation for open modals -----------------------------------------------
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (!modal || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const c = e.code;
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (modal.onKey?.(c)) { stop(); return; }
      if (c === 'Digit1' || c === 'Numpad1') { stop(); modal.onDigit?.(1); }
      else if (c === 'Digit2' || c === 'Numpad2') { stop(); modal.onDigit?.(2); }
      else if (c === 'Digit3' || c === 'Numpad3') { stop(); modal.onDigit?.(3); }
      else if (c === 'KeyA' || c === 'ArrowLeft') { stop(); modal.onMove?.(-1, 0); }
      else if (c === 'KeyD' || c === 'ArrowRight') { stop(); modal.onMove?.(1, 0); }
      else if (c === 'KeyW' || c === 'ArrowUp') { stop(); modal.onMove?.(0, -1); }
      else if (c === 'KeyS' || c === 'ArrowDown') { stop(); modal.onMove?.(0, 1); }
      else if (c === 'KeyJ' || c === 'KeyE' || c === 'Enter' || c === 'Space') { stop(); modal.onConfirm?.(); }
      else if (c === 'Escape') { stop(); modal.onCancel?.(); }
    }, true);
  }

  /** Allow gamepad / scripted inputs to drive open modals without double-firing keyboard events. */
  function handleAction(action) {
    if (!modal) return;
    if (action === 'left') modal.onMove?.(-1, 0);
    else if (action === 'right') modal.onMove?.(1, 0);
    else if (action === 'up') modal.onMove?.(0, -1);
    else if (action === 'down') modal.onMove?.(0, 1);
    else if (action === 'attack' || action === 'interact') modal.onConfirm?.();
    else if (action === 'dodge') modal.onCancel?.();
  }

  return {
    get isOpen() { return !!modal; },
    get modalKind() { return modal?.kind ?? null; },
    syncViewport, setChromeHidden, setHelp, showBanner, tick, setPrompt, handleAction,
    openBoonDraft, openEvent, openSmith, openChronicle, openRunSummary, close,
  };
}
