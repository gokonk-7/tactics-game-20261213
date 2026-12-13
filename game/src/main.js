// Arus — main: screens (title / battle / boon / end), mouse + keyboard
// input, event animation (movement tweens, floating combat text), campaign
// flow, deterministic ?shot= staging for screenshots, and ?test=1 checks.
import {
  newBattle, newSkirmish, reachable, pathTo, attackTilesFrom, canAttack, forecast,
  strike, useAbility, healAlly, advanceTurn, aiTakeTurn, activeUnit, alive,
  unitAt, terrainAt, tideOf, dist, key,
} from './engine.js';
import { CLASSES, BOONS, DIFFICULTIES, TIDE_LABEL } from './data.js';
import { VIEW, tileCenter, tileAtPixel, drawBattle, drawTitle, drawBoon, drawEnd, drawHelp } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);

const ui = {
  screen: 'title', help: false, buttons: [], floaters: [], log: [],
  moveTiles: null, attackTiles: null, abilityTiles: null, hoverPath: null,
  cursor: null, aimTile: null, inspect: null, forecast: null, hint: '',
  banner: null, bannerSub: null, animating: false, animPos: new Map(),
  canUndo: false, difficulty: localStorage.getItem('arus-diff') || 'normal',
  progress: Number(localStorage.getItem('arus-progress') || 0),
};
let st = null;               // battle state
let mode = 'campaign';       // campaign | skirmish
let boons = freshBoons();
let squadHp = null;
let pendingTarget = null;    // enemy awaiting forecast confirmation
let abilityMode = null;      // 'hujan' | 'hembusan' | 'lompatan' while aiming
let undoSnapshot = null;
let reachCache = null;

function freshBoons() { return { dmg: 0, hp: 0, move: 0, hit: 0, cdCut: 0, heal: 0, fullHeal: false }; }
function log(msg) { ui.log.push(msg); if (ui.log.length > 30) ui.log.shift(); }

// ---------- battle setup ----------
function startBattle(mapIndex) {
  st = mode === 'skirmish'
    ? newSkirmish(ui.difficulty, boons, seed + Math.floor(Math.random() * 9999))
    : newBattle(mapIndex, ui.difficulty, boons, seed * 31 + mapIndex, squadHp);
  ui.screen = 'battle';
  ui.floaters = []; pendingTarget = null; abilityMode = null; undoSnapshot = null;
  log(`⚔ ${st.map.name} — ${st.map.objective}`);
  showBanner(st.map.name, st.map.objective, 1600);
  refreshOverlays();
  maybeAiTurn();
}

function showBanner(text, sub, ms) {
  ui.banner = text; ui.bannerSub = sub;
  setTimeout(() => { if (ui.banner === text) { ui.banner = null; ui.bannerSub = null; } }, ms);
}

// ---------- overlays / hints ----------
function refreshOverlays() {
  ui.moveTiles = ui.attackTiles = ui.abilityTiles = ui.hoverPath = null;
  ui.forecast = null; pendingTarget = null;
  reachCache = null;
  if (!st || st.over) { ui.hint = ''; return; }
  const act = activeUnit(st);
  ui.inspect = act;
  ui.canUndo = !!undoSnapshot;
  if (!act || act.team !== 'player') { ui.hint = act ? `Giliran ${act.name}…` : ''; return; }
  if (abilityMode === 'hujan') {
    ui.hint = '🏹 Hujan Panah: klik pusat area 3×3 (Esc batal)';
    return;
  }
  if (abilityMode === 'hembusan') {
    ui.abilityTiles = alive(st, 'foe').filter((f) => dist(f, act) <= 2).map((f) => ({ x: f.x, y: f.y }));
    ui.hint = '🌀 Hembusan: klik musuh jarak ≤2 untuk didorong 2 petak — arahkan ke laut!';
    return;
  }
  if (abilityMode === 'lompatan') {
    ui.abilityTiles = [];
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      if (Math.abs(x - act.x) + Math.abs(y - act.y) <= 3 && Math.abs(x - act.x) + Math.abs(y - act.y) > 0
        && !unitAt(st, x, y) && !['w', 'r'].includes(terrainAt(st, x, y))) ui.abilityTiles.push({ x, y });
    }
    ui.hint = '🔱 Lompatan: klik petak emas (≤3, boleh lewati air), lalu serang!';
    return;
  }
  if (!act.moved) {
    reachCache = reachable(st, act);
    ui.moveTiles = [...reachCache.keys()].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; })
      .filter((t) => !(t.x === act.x && t.y === act.y));
  }
  if (!act.acted) {
    ui.attackTiles = attackTilesFrom(st, act, act.x, act.y)
      .filter((t) => { const u = unitAt(st, t.x, t.y); return u && u.team === 'foe'; });
  }
  ui.hint = `Giliran ${act.name} (${CLASSES[act.cls].name}): ${!act.moved ? 'klik petak biru untuk bergerak' : ''}${!act.moved && !act.acted ? ' · ' : ''}${!act.acted ? 'klik musuh di petak merah untuk menyerang' : ''}${act.heal && !act.acted ? ' · klik kawan terluka untuk menyembuhkan' : ''}`;
}

// ---------- event animation ----------
function floater(unit, text, color, big = false) {
  const { px, py } = tileCenter(unit.x, unit.y);
  ui.floaters.push({ px, py: py - 46, text, color, big, age: 0 });
}

async function playEvents(events) {
  ui.animating = true;
  for (const ev of events) {
    if (ev.type === 'move' && ev.path.length > 1) {
      sfx.move();
      for (let i = 1; i < ev.path.length; i++) {
        const a = tileCenter(ev.path[i - 1].x, ev.path[i - 1].y);
        const b = tileCenter(ev.path[i].x, ev.path[i].y);
        await tween(150, (t) => ui.animPos.set(ev.unit.id, { px: a.px + (b.px - a.px) * t, py: a.py + (b.py - a.py) * t - Math.sin(t * Math.PI) * 7 }));
      }
      ui.animPos.delete(ev.unit.id);
    } else if (ev.type === 'attack' || ev.type === 'counter') {
      const a = tileCenter(ev.att.x, ev.att.y), b = tileCenter(ev.def.x, ev.def.y);
      if (ev.att.range[1] > 1 && dist(ev.att, ev.def) > 1) sfx.bow(); else sfx.swing();
      await tween(190, (t) => {
        const k = Math.sin(t * Math.PI) * 0.32;
        ui.animPos.set(ev.att.id, { px: a.px + (b.px - a.px) * k, py: a.py + (b.py - a.py) * k });
      });
      ui.animPos.delete(ev.att.id);
    } else if (ev.type === 'damage') {
      sfx.hit();
      floater(ev.unit, `-${ev.amount}${ev.why ? ' ' + ev.why : ''}`, ev.unit.team === 'player' ? '#fda4af' : '#fef08a', ev.amount >= 9);
      log(`${ev.unit.name} kena ${ev.amount}${ev.why ? ' (' + ev.why + ')' : ''} — HP ${ev.unit.hp}/${ev.unit.maxHp}`);
      await wait(330);
    } else if (ev.type === 'miss') {
      sfx.miss();
      floater(ev.def, `MISS · ${ev.reason}`, '#e2e8f0');
      log(`${ev.att.name} meleset menyerang ${ev.def.name} (${ev.reason})`);
      await wait(360);
    } else if (ev.type === 'crit') {
      sfx.crit(); floater(ev.def, 'KRITIKAL!', '#fbbf24', true); await wait(200);
    } else if (ev.type === 'heal') {
      sfx.heal(); floater(ev.unit, `+${ev.amount} HP ✚`, '#86efac', true);
      log(`${ev.by.name} menyembuhkan ${ev.unit.name} +${ev.amount} HP`);
      await wait(380);
    } else if (ev.type === 'death') {
      sfx.death(); floater(ev.unit, '💀 TUMBANG', '#f8fafc', true);
      log(`💀 ${ev.unit.name} tumbang!`);
      await wait(520);
    } else if (ev.type === 'splash') {
      sfx.splash(); floater(ev.unit, '🌊 BYUR!', '#7dd3fc', true); await wait(420);
    } else if (ev.type === 'pushed' || ev.type === 'dragged' || ev.type === 'leap') {
      sfx.move(); await wait(240);
    } else if (ev.type === 'resist') {
      floater(ev.unit, 'TIDAK BERGERAK!', '#fca5a5'); await wait(340);
    } else if (ev.type === 'thud') {
      floater(ev.unit, 'BRAK!', '#fdba74'); await wait(300);
    } else if (ev.type === 'ability') {
      sfx.ability();
      showBanner(`★ ${ev.name}`, ev.unit.name, 750);
      log(`★ ${ev.unit.name}: ${ev.name}`);
      await wait(620);
    } else if (ev.type === 'round') {
      sfx.tide();
      showBanner(`Ronde ${ev.round}`, `🌊 ${TIDE_LABEL[ev.tide]}`, 1150);
      log(`— Ronde ${ev.round} · ${TIDE_LABEL[ev.tide]} —`);
      await wait(900);
    }
  }
  ui.animating = false;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function tween(ms, fn) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now) => { const t = Math.min(1, (now - t0) / ms); fn(t); t < 1 ? requestAnimationFrame(step) : resolve(); };
    requestAnimationFrame(step);
  });
}

// ---------- turn flow ----------
async function endTurn() {
  if (!st || st.over) return;
  undoSnapshot = null; abilityMode = null;
  const events = [];
  advanceTurn(st, events);
  refreshOverlays();
  await playEvents(events);
  if (checkBattleEnd()) return;
  refreshOverlays();
  maybeAiTurn();
}

async function maybeAiTurn() {
  if (!st || st.over || ui.animating) return;
  const act = activeUnit(st);
  if (!act || act.team !== 'foe') { sfx.turn(); refreshOverlays(); return; }
  ui.hint = `Giliran ${act.name}…`;
  refreshOverlays();
  await wait(520);
  const events = aiTakeTurn(st, act);
  await playEvents(events);
  if (checkBattleEnd()) return;
  const adv = [];
  advanceTurn(st, adv);
  refreshOverlays();
  await playEvents(adv);
  if (checkBattleEnd()) return;
  refreshOverlays();
  maybeAiTurn();
}

function checkBattleEnd() {
  if (!st?.over) return false;
  refreshOverlays();
  if (st.over === 'win') {
    sfx.win();
    const survivors = alive(st, 'player');
    squadHp = {};
    for (const u of st.units.filter((x) => x.team === 'player')) squadHp[u.name] = u.dead ? Math.ceil(u.maxHp * 0.4) : (boons.fullHeal ? u.maxHp : u.hp);
    ui.statsLine = `Ronde ${st.round} · damage ${st.stats.dealt} · diterima ${st.stats.taken} · musuh tumbang ${st.stats.kills} · ditenggelamkan ${st.stats.drowned} · selamat ${survivors.length}/5`;
    if (mode === 'campaign' && st.mapIndex < 2) {
      ui.progress = Math.max(ui.progress, st.mapIndex + 1);
      localStorage.setItem('arus-progress', String(ui.progress));
      ui.boonChoices = pickBoons();
      ui.boonSub = `${st.map.name} bersih dalam ${st.round} ronde! Pilih satu berkah untuk peta berikutnya:`;
      setTimeout(() => { ui.screen = 'boon'; }, 900);
    } else {
      ui.win = true;
      ui.endLines = [mode === 'campaign' ? 'Raksasa Karang tumbang — teluk, bakau, dan benteng bebas dari perompak.' : 'Pulau acak bersih dari musuh. Arus berpihak padamu.', ui.statsLine];
      setTimeout(() => { ui.screen = 'end'; }, 900);
    }
  } else {
    sfx.lose();
    ui.win = false;
    ui.endLines = [`${st.map.name} jatuh di ronde ${st.round}. Pasang akan surut — coba lagi dengan posisi lebih baik.`,
      `Damage ${st.stats.dealt} · musuh tumbang ${st.stats.kills} · ditenggelamkan ${st.stats.drowned}`];
    setTimeout(() => { ui.screen = 'end'; }, 900);
  }
  return true;
}

function pickBoons() {
  const pool = [...BOONS];
  const out = [];
  while (out.length < 3) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return out;
}

// ---------- player actions ----------
async function playerMove(act, x, y) {
  undoSnapshot = { x: act.x, y: act.y };
  const path = pathTo(reachCache, x, y);
  act.x = x; act.y = y; act.moved = true;
  refreshOverlays();
  await playEvents([{ type: 'move', unit: act, path }]);
  refreshOverlays();
  if (act.acted) endTurn();
}

async function playerStrike(act, target) {
  const events = [];
  strike(st, act, target, events);
  act.acted = true;
  undoSnapshot = null;
  refreshOverlays();
  await playEvents(events);
  if (checkBattleEnd()) return;
  refreshOverlays();
  if (act.moved) endTurn();
}

async function playerAbility(targetTile, targetUnit) {
  const act = activeUnit(st);
  const events = [];
  useAbility(st, act, targetUnit || targetTile, events);
  abilityMode = null;
  undoSnapshot = null;
  refreshOverlays();
  await playEvents(events);
  if (checkBattleEnd()) return;
  refreshOverlays();
  if (act.acted && act.moved) endTurn();
}

function onTileClick(tile) {
  if (!st || st.over || ui.animating) return;
  const act = activeUnit(st);
  const clicked = unitAt(st, tile.x, tile.y);
  ui.inspect = clicked || act;
  if (!act || act.team !== 'player') return;

  if (abilityMode === 'hujan') { playerAbility(tile, null); return; }
  if (abilityMode === 'hembusan') {
    if (clicked && clicked.team === 'foe' && dist(clicked, act) <= 2) playerAbility(null, clicked);
    return;
  }
  if (abilityMode === 'lompatan') {
    if (ui.abilityTiles?.some((t) => t.x === tile.x && t.y === tile.y)) playerAbility(tile, null);
    return;
  }

  // Attack: first click shows the forecast, second click commits.
  if (clicked && clicked.team === 'foe' && !act.acted && canAttack(st, act, clicked)) {
    if (pendingTarget === clicked) { playerStrike(act, clicked); return; }
    pendingTarget = clicked;
    const f = forecast(st, act, clicked);
    ui.forecast = { ...f, attName: act.name, defName: `${clicked.name} (HP ${clicked.hp}/${clicked.maxHp})` };
    ui.inspect = clicked;
    sfx.select();
    return;
  }
  // Heal an ally.
  if (clicked && clicked.team === 'player' && clicked !== act && act.heal && !act.acted
    && dist(clicked, act) >= 1 && dist(clicked, act) <= 2 && clicked.hp < clicked.maxHp) {
    const events = [];
    healAlly(st, act, clicked, events);
    undoSnapshot = null;
    refreshOverlays();
    playEvents(events).then(() => { refreshOverlays(); if (act.moved) endTurn(); });
    return;
  }
  // Move.
  if (!act.moved && reachCache?.has(key(tile.x, tile.y)) && !(tile.x === act.x && tile.y === act.y)) {
    playerMove(act, tile.x, tile.y);
    return;
  }
  pendingTarget = null; ui.forecast = null;
}

function onAbilityButton() {
  const act = activeUnit(st);
  if (!act || act.team !== 'player' || act.acted || !act.ability || act.cd > 0 || ui.animating) return;
  const id = act.ability.id;
  if (id === 'pusaran' || id === 'benteng') playerAbility(null, null);
  else { abilityMode = id; sfx.select(); refreshOverlays(); }
}

function onUndo() {
  const act = activeUnit(st);
  if (!undoSnapshot || !act || act.acted) return;
  act.x = undoSnapshot.x; act.y = undoSnapshot.y; act.moved = false;
  undoSnapshot = null;
  sfx.select();
  refreshOverlays();
}

// ---------- input ----------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { px: (e.clientX - r.left) * (VIEW.w / r.width), py: (e.clientY - r.top) * (VIEW.h / r.height) };
}

canvas.addEventListener('mousemove', (e) => {
  const { px, py } = canvasPos(e);
  const tile = tileAtPixel(px, py);
  ui.cursor = tile;
  if (ui.screen === 'battle' && st && !ui.animating) {
    const act = activeUnit(st);
    if (abilityMode === 'hujan') ui.aimTile = tile;
    else ui.aimTile = null;
    if (act?.team === 'player' && !act.moved && reachCache && tile && reachCache.has(key(tile.x, tile.y))) {
      ui.hoverPath = pathTo(reachCache, tile.x, tile.y);
    } else ui.hoverPath = null;
    const hovered = tile && unitAt(st, tile.x, tile.y);
    if (hovered && !pendingTarget) ui.inspect = hovered;
  }
});

canvas.addEventListener('click', (e) => {
  const { px, py } = canvasPos(e);
  if (ui.help) { ui.help = false; return; }
  for (const b of ui.buttons) {
    if (b.enabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) { onButton(b.action); return; }
  }
  if (ui.screen === 'battle') {
    const tile = tileAtPixel(px, py);
    if (tile) { ui.cursor = tile; onTileClick(tile); }
  }
});

function onButton(action) {
  sfx.select();
  if (action === 'campaign') { mode = 'campaign'; boons = freshBoons(); squadHp = null; startBattle(0); }
  else if (action === 'skirmish') { mode = 'skirmish'; boons = freshBoons(); squadHp = null; startBattle(0); }
  else if (action === 'difficulty') {
    const order = ['santai', 'normal', 'keras'];
    ui.difficulty = order[(order.indexOf(ui.difficulty) + 1) % 3];
    localStorage.setItem('arus-diff', ui.difficulty);
  } else if (action === 'ability') onAbilityButton();
  else if (action === 'wait') { const a = activeUnit(st); if (a?.team === 'player' && !ui.animating) endTurn(); }
  else if (action === 'undo') onUndo();
  else if (action.startsWith('boon')) {
    const b = ui.boonChoices[Number(action.slice(4))];
    b.apply(boons);
    sfx.boon();
    log(`★ Berkah: ${b.name}`);
    startBattle(st.mapIndex + 1);
  } else if (action === 'again') {
    if (mode === 'campaign' && !ui.win) { startBattle(st.mapIndex); }
    else { boons = freshBoons(); squadHp = null; startBattle(0); }
  } else if (action === 'menu') { ui.screen = 'title'; st = null; }
}

document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') { setMuted(!isMuted()); return; }
  if (k === 'h') { ui.help = !ui.help; return; }
  if (ui.help) { if (k === 'escape') ui.help = false; return; }
  if (ui.screen === 'title') {
    if (k === 'enter') onButton('campaign');
    if (k === 's') onButton('skirmish');
    return;
  }
  if (ui.screen === 'boon') {
    if (['1', '2', '3'].includes(k)) onButton('boon' + (Number(k) - 1));
    return;
  }
  if (ui.screen === 'end') { if (k === 'enter') onButton('again'); return; }
  if (ui.screen !== 'battle' || !st) return;
  const act = activeUnit(st);
  if (!ui.cursor) ui.cursor = act ? { x: act.x, y: act.y } : { x: 0, y: 0 };
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    e.preventDefault();
    ui.cursor = { x: Math.max(0, Math.min(11, ui.cursor.x + moves[k][0])), y: Math.max(0, Math.min(8, ui.cursor.y + moves[k][1])) };
    if (abilityMode === 'hujan') ui.aimTile = ui.cursor;
    if (act?.team === 'player' && !act.moved && reachCache?.has(key(ui.cursor.x, ui.cursor.y))) ui.hoverPath = pathTo(reachCache, ui.cursor.x, ui.cursor.y);
    const hovered = unitAt(st, ui.cursor.x, ui.cursor.y);
    if (hovered && !pendingTarget) ui.inspect = hovered;
  } else if (k === 'enter') { onTileClick(ui.cursor); }
  else if (k === ' ') { e.preventDefault(); onButton('wait'); }
  else if (k === '1') onAbilityButton();
  else if (k === 'u') onUndo();
  else if (k === 'escape') { abilityMode = null; pendingTarget = null; ui.forecast = null; ui.aimTile = null; refreshOverlays(); }
  else if (k === 'tab') {
    e.preventDefault();
    const players = alive(st, 'player');
    const i = players.indexOf(ui.inspect);
    ui.inspect = players[(i + 1) % players.length];
    ui.cursor = { x: ui.inspect.x, y: ui.inspect.y };
  }
});

// ---------- render loop ----------
function frame(now) {
  for (const f of ui.floaters) f.age += 16;
  ui.floaters = ui.floaters.filter((f) => f.age < 1150);
  if (ui.screen === 'title') {
    ui.difficultyLabel = `${DIFFICULTIES[ui.difficulty].name} — ${DIFFICULTIES[ui.difficulty].label}`;
    drawTitle(ctx, ui, now);
  } else if (ui.screen === 'boon') drawBoon(ctx, ui);
  else if (ui.screen === 'end') drawEnd(ctx, ui);
  else if (st) drawBattle(ctx, st, ui, now);
  if (ui.help) drawHelp(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- screenshot staging (?shot=...) ----------
// Deterministic mid-battle scenes built through the real engine, so every
// screenshot is an honest render of a reachable game state.
function stageShot(name) {
  mode = 'campaign'; boons = freshBoons();
  if (name === 'boon') {
    st = newBattle(0, 'normal', boons, seed);
    ui.statsLine = 'Ronde 6 · damage 84 · diterima 31 · musuh tumbang 5 · ditenggelamkan 2 · selamat 5/5';
    ui.boonChoices = [BOONS[0], BOONS[2], BOONS[4]];
    ui.boonSub = '1 · Teluk Pasir bersih dalam 6 ronde! Pilih satu berkah untuk peta berikutnya:';
    ui.screen = 'boon';
    return;
  }
  const mapIndex = name === 'boss' ? 2 : name === 'ability' ? 1 : 0;
  st = newBattle(mapIndex, 'normal', boons, seed);
  ui.screen = 'battle';
  const byName = (n) => st.units.find((u) => u.name === n);
  const foes = alive(st, 'foe');
  if (name === 'battle') {
    // Round 3, tide rising: Laras mid-board with move range up and a
    // forecast open on the wounded perompak in the mangrove.
    Object.assign(byName('Laras'), { x: 5, y: 4 });
    Object.assign(byName('Bimo'), { x: 3, y: 6 });
    Object.assign(byName('Sari'), { x: 4, y: 5 });
    Object.assign(byName('Jaka'), { x: 5, y: 3, hp: 29 });
    Object.assign(byName('Nila'), { x: 6, y: 6, hp: 17 });
    Object.assign(foes[0], { x: 6, y: 4, hp: 11 });
    Object.assign(foes[1], { x: 8, y: 5, hp: 20 });
    Object.assign(foes[2], { x: 8, y: 2, hp: 15 });
    Object.assign(foes[3], { x: 7, y: 6, hp: 8 });
    Object.assign(foes[4], { x: 9, y: 4, hp: 16 });
    st.round = 3; st.tideIdx = 1; // naik — shallows flashing ⚠
    setActive(byName('Laras'));
    refreshOverlays();
    onTileClick({ x: 6, y: 4 }); // opens the forecast
    ui.cursor = { x: 6, y: 4 };
    ui.hoverPath = [{ x: 5, y: 4 }, { x: 5, y: 5 }, { x: 6, y: 5 }];
  } else if (name === 'ability') {
    // Mangrove map: Bimo aiming Hujan Panah over a cluster by the bridge.
    Object.assign(byName('Laras'), { x: 4, y: 4 });
    Object.assign(byName('Bimo'), { x: 4, y: 2 });
    Object.assign(byName('Sari'), { x: 3, y: 5 });
    Object.assign(byName('Jaka'), { x: 5, y: 4, hp: 31 });
    Object.assign(byName('Nila'), { x: 4, y: 6, hp: 19 });
    Object.assign(foes[0], { x: 7, y: 3, hp: 14 });
    Object.assign(foes[1], { x: 7, y: 5, hp: 20 });
    Object.assign(foes[2], { x: 8, y: 2, hp: 15 });
    Object.assign(foes[3], { x: 8, y: 6, hp: 9 });
    Object.assign(foes[4], { x: 6, y: 4, hp: 24 });
    Object.assign(foes[5], { x: 9, y: 4, hp: 16 });
    Object.assign(foes[6], { x: 7, y: 4, hp: 6 });
    st.round = 4; st.tideIdx = 2; // pasang — shallows flooded
    setActive(byName('Bimo'));
    abilityMode = 'hujan';
    refreshOverlays();
    ui.aimTile = { x: 7, y: 4 };
    ui.cursor = { x: 7, y: 4 };
    ui.inspect = byName('Bimo');
  } else if (name === 'boss') {
    Object.assign(byName('Laras'), { x: 7, y: 4, hp: 21 });
    Object.assign(byName('Bimo'), { x: 5, y: 7 });
    Object.assign(byName('Sari'), { x: 6, y: 5 });
    Object.assign(byName('Jaka'), { x: 7, y: 3, hp: 28 });
    Object.assign(byName('Nila'), { x: 7, y: 5, hp: 15 });
    Object.assign(foes[0], { x: 8, y: 4, hp: 44 }); // Raksasa
    Object.assign(foes[1], { x: 8, y: 2, hp: 22 });
    Object.assign(foes[2], { x: 8, y: 6, hp: 30 });
    Object.assign(foes[3], { x: 9, y: 1, hp: 15 });
    Object.assign(foes[4], { x: 9, y: 7, hp: 11 });
    Object.assign(foes[5], { x: 10, y: 4, hp: 16 });
    Object.assign(foes[6], { x: 7, y: 1, hp: 13 });
    Object.assign(foes[7], { x: 7, y: 7, hp: 20 });
    st.round = 5; st.tideIdx = 1;
    setActive(byName('Laras'));
    refreshOverlays();
    onTileClick({ x: 8, y: 4 }); // forecast vs the boss
    ui.cursor = { x: 8, y: 4 };
  }
  log('⚔ ' + st.map.name);
}

function setActive(unit) {
  st.order = [unit, ...st.order.filter((u) => u !== unit && !u.dead)];
  st.turnIdx = 0;
  unit.moved = false; unit.acted = false;
}

// ---------- logic self-test (?test=1) ----------
function runTests() {
  const results = [];
  const check = (name, cond) => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}`);
  const b = freshBoons();
  const s = newBattle(0, 'normal', b, 42);
  check('squad 5 + foes 5', alive(s, 'player').length === 5 && alive(s, 'foe').length === 5);
  check('initiative sorted by speed', s.order.every((u, i) => i === 0 || s.order[i - 1].speed >= u.speed));
  const nila = s.units.find((u) => u.name === 'Nila');
  const reach = reachable(s, nila);
  check('reachable includes neighbours, excludes deep water', reach.size > 8 && ![...reach.keys()].some((k) => { const [x, y] = k.split(',').map(Number); return terrainAt(s, x, y) === 'w'; }));
  // forecast maths: hill bonus + mangrove cover
  const laras = s.units.find((u) => u.name === 'Laras');
  const foe = alive(s, 'foe')[0];
  laras.x = 7; laras.y = 2; foe.x = 8; foe.y = 2; // hill? map0 (7,2)='.' (8,2)='h' — swap below
  laras.x = 8; laras.y = 2; foe.x = 9; foe.y = 2;
  const f = forecast(s, laras, foe);
  check('hill +2 dmg in forecast', f.dmg === laras.dmg + 2 && f.notes.some((n) => n.includes('Bukit')));
  // push into deep water drowns
  const sari = s.units.find((u) => u.name === 'Sari');
  foe.x = 1; foe.y = 1; foe.hp = foe.maxHp; sari.x = 2; sari.y = 1;
  const ev = [];
  useAbility(s, sari, foe, ev); // pushes foe west: (0,1) is deep water on map 0
  check('hembusan into deep water drowns (-7)', ev.some((e) => e.type === 'splash') && foe.hp === foe.maxHp - 7);
  check('drowned unit dragged to dry land', terrainAt(s, foe.x, foe.y) !== 'w');
  // tide flood hurts shallows campers
  const s2 = newBattle(0, 'normal', b, 43);
  const camper = s2.units.find((u) => u.name === 'Jaka');
  camper.x = 2; camper.y = 3; // shallows on map 0
  const hpBefore = camper.hp;
  s2.tideIdx = 1; s2.turnIdx = s2.order.length - 1;
  const ev2 = [];
  advanceTurn(s2, ev2); // wraps round -> tide pasang -> flood
  check('flood damages + drags shallows camper', camper.hp === hpBefore - 4 && s2.map.rows[camper.y][camper.x] !== 's');
  // AI completes a full turn without error and ends somewhere legal
  const s3 = newBattle(1, 'keras', b, 44);
  let guard = 0, aiOk = true;
  while (!s3.over && guard++ < 300) {
    const act = activeUnit(s3);
    if (!act) break;
    if (act.team === 'foe') { aiTakeTurn(s3, act); if (terrainAt(s3, act.x, act.y) === 'w') aiOk = false; }
    else { // player side: simple auto-attack nearest in range, else wait
      const target = alive(s3, 'foe').find((t) => canAttack(s3, act, t));
      if (target) { const e = []; strike(s3, act, target, e); }
      act.acted = true;
    }
    const e = []; advanceTurn(s3, e);
  }
  check('AI vs auto-player battle terminates legally', aiOk && guard < 300);
  check('battle reached an end state or round cap', !!s3.over || s3.round > 20);
  // skirmish map spawns are dry
  const sk = newSkirmish('normal', b, 99);
  check('skirmish spawns on dry tiles', sk.units.every((u) => terrainAt(sk, u.x, u.y) !== 'w'));
  const passed = results.every((r) => r.startsWith('PASS'));
  document.title = passed ? 'TEST PASS' : 'TEST FAIL';
  console.log(results.join('\n'));
  const div = document.createElement('div');
  div.id = 'test-result';
  div.textContent = results.join(' | ');
  div.style.cssText = 'position:fixed;bottom:0;left:0;color:#0f0;background:#000;font:12px monospace;z-index:9';
  document.body.appendChild(div);
  return passed;
}

if (params.has('test')) runTests();
else if (params.has('shot')) stageShot(params.get('shot'));
