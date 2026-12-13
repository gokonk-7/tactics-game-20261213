// Arus — engine: battle state, movement/range maths, combat forecast,
// abilities, the tide, and the enemy AI. No drawing here; every action
// returns a list of events ({type, ...}) that main.js animates and logs.
import { TERRAIN, CLASSES, SQUAD, MAPS, TIDE_CYCLE, FLOOD_DAMAGE, DROWN_DAMAGE, DIFFICULTIES } from './data.js';

export const W = 12, H = 9;
export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

// Seeded RNG so screenshot staging and ?test=1 are deterministic.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

let nextId = 1;
export function makeUnit(cls, name, team, x, y, boons, diff) {
  const c = CLASSES[cls];
  const foe = team === 'foe';
  const hp = Math.round((c.hp + (foe ? 0 : boons.hp)) * (foe ? diff.foeHp : 1));
  return {
    id: nextId++, cls, name, team, x, y,
    hp, maxHp: hp,
    move: c.move + (foe ? 0 : boons.move),
    dmg: c.dmg + (foe ? diff.foeDmg : boons.dmg),
    hit: c.hit + (foe ? 0 : boons.hit),
    range: [...c.range], speed: c.speed, armor: c.armor || 0,
    heal: (c.heal || 0) + (foe ? 0 : boons.heal),
    ability: c.ability || null, cd: 0, pushResist: !!c.pushResist,
    moved: false, acted: false, guarding: false, dead: false,
  };
}

export function newBattle(mapIndex, difficulty, boons, seed, squadHp) {
  const map = MAPS[mapIndex];
  const diff = DIFFICULTIES[difficulty];
  const units = [];
  SQUAD.forEach((s, i) => {
    const [x, y] = map.spawns[i];
    const u = makeUnit(s.cls, s.name, 'player', x, y, boons, diff);
    if (squadHp && squadHp[s.name] != null) u.hp = Math.max(1, Math.min(u.maxHp, squadHp[s.name]));
    units.push(u);
  });
  for (const f of map.foes) units.push(makeUnit(f.cls, CLASSES[f.cls].name, 'foe', f.x, f.y, boons, diff));
  const st = {
    map, mapIndex, difficulty, boons, units,
    tideIdx: map.tideStart, round: 1, order: [], turnIdx: 0,
    rng: makeRng(seed), over: null, log: [], stats: { dealt: 0, taken: 0, kills: 0, drowned: 0 },
  };
  startRound(st);
  return st;
}

export const tideOf = (st) => TIDE_CYCLE[st.tideIdx % TIDE_CYCLE.length];
export const unitAt = (st, x, y) => st.units.find((u) => !u.dead && u.x === x && u.y === y) || null;
export const alive = (st, team) => st.units.filter((u) => !u.dead && (!team || u.team === team));

// Effective terrain char: at high tide shallows count as deep water.
export function terrainAt(st, x, y) {
  const ch = st.map.rows[y][x];
  if (ch === 's' && tideOf(st) === 'pasang') return 'w';
  return ch;
}
export const terrainInfo = (st, x, y) => TERRAIN[terrainAt(st, x, y)];

// Initiative: speed desc, player wins ties, then id for stability.
export function startRound(st) {
  st.order = alive(st).sort((a, b) => b.speed - a.speed || (a.team === b.team ? a.id - b.id : a.team === 'player' ? -1 : 1));
  st.turnIdx = 0;
  for (const u of st.units) { u.moved = false; u.acted = false; }
  return st.order;
}
export const activeUnit = (st) => st.order[st.turnIdx] || null;

// Dijkstra over terrain costs. Enemies block passage; allies can be passed
// through but not stopped on. Returns Map key -> {cost, prev}.
export function reachable(st, unit) {
  const seen = new Map([[key(unit.x, unit.y), { cost: 0, prev: null }]]);
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [cost, x, y] = queue.shift();
    if (cost > seen.get(key(x, y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const t = terrainInfo(st, nx, ny);
      if (!isFinite(t.cost)) continue;
      const occ = unitAt(st, nx, ny);
      if (occ && occ.team !== unit.team) continue;
      const nc = cost + t.cost;
      if (nc > unit.move) continue;
      const k = key(nx, ny);
      if (!seen.has(k) || nc < seen.get(k).cost) { seen.set(k, { cost: nc, prev: key(x, y) }); queue.push([nc, nx, ny]); }
    }
  }
  // Cannot stop on an occupied tile (except own start).
  for (const k of [...seen.keys()]) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(st, x, y);
    if (occ && occ !== unit) seen.delete(k);
  }
  return seen;
}

export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) { const [px, py] = k.split(',').map(Number); path.unshift({ x: px, y: py }); k = reach.get(k)?.prev; }
  return path;
}

// Line of sight for ranged attacks: reef rock blocks (Bresenham walk).
export function lineOfSight(st, a, b) {
  let x = a.x, y = a.y;
  const dx = Math.abs(b.x - x), dy = Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (!(x === b.x && y === b.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === b.x && y === b.y) break;
    if (TERRAIN[st.map.rows[y][x]].blocksSight) return false;
  }
  return true;
}

export function maxRangeFrom(st, unit, x, y) {
  const ranged = unit.range[1] > 1;
  return unit.range[1] + (ranged && terrainInfo(st, x, y).high ? 1 : 0);
}

// Every tile `unit` could attack standing on (x, y) — used for the red overlay.
export function attackTilesFrom(st, unit, x, y) {
  const tiles = [];
  const maxR = maxRangeFrom(st, unit, x, y);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d < unit.range[0] || d > maxR) continue;
    if (unit.range[1] > 1 && d > 1 && !lineOfSight(st, { x, y }, { x: tx, y: ty })) continue;
    tiles.push({ x: tx, y: ty });
  }
  return tiles;
}

export function canAttack(st, att, def, fromX = att.x, fromY = att.y) {
  if (att.dead || def.dead || att.team === def.team) return false;
  const d = Math.abs(def.x - fromX) + Math.abs(def.y - fromY);
  if (d < att.range[0] || d > maxRangeFrom(st, att, fromX, fromY)) return false;
  if (att.range[1] > 1 && d > 1 && !lineOfSight(st, { x: fromX, y: fromY }, def)) return false;
  return true;
}

// The damage forecast the player sees before committing — with the reasons,
// so a miss or a small number is never a mystery.
export function forecast(st, att, def, fromX = att.x, fromY = att.y) {
  const notes = [];
  let dmg = att.dmg;
  if (terrainInfo(st, fromX, fromY).high) { dmg += 2; notes.push('Bukit +2 dmg'); }
  if (def.armor) { dmg -= def.armor; notes.push(`Armor −${def.armor}`); }
  const guarded = alive(st, def.team).some((u) => u !== def && u.guarding && dist(u, def) === 1);
  if (guarded) { dmg -= 3; notes.push('Dijaga Benteng −3'); }
  dmg = Math.max(1, dmg);
  let hit = att.hit;
  const cover = terrainInfo(st, def.x, def.y).cover;
  if (cover) { hit -= cover; notes.push(`Bakau −${cover}% kena`); }
  if (terrainInfo(st, fromX, fromY).shallow) { hit -= 15; notes.push('Dangkal −15% kena'); }
  if (terrainInfo(st, fromX, fromY).high && att.range[1] > 1) { hit += 10; notes.push('Bukit +10% kena'); }
  hit = Math.max(5, Math.min(100, hit));
  const crit = 10;
  const counter = canAttack(st, def, att) && !def.dead
    ? { dmg: Math.max(1, Math.floor(def.dmg / 2) - (att.armor || 0)), hit: Math.max(5, Math.min(100, def.hit - terrainInfo(st, att.x, att.y).cover)) }
    : null;
  return { dmg, hit, crit, notes, counter, lethal: dmg >= def.hp };
}

function hurt(st, target, amount, events, why) {
  target.hp -= amount;
  if (target.team === 'player') st.stats.taken += amount; else st.stats.dealt += amount;
  events.push({ type: 'damage', unit: target, amount, why });
  if (target.hp <= 0 && !target.dead) {
    target.hp = 0; target.dead = true;
    if (target.team === 'foe') st.stats.kills++;
    events.push({ type: 'death', unit: target });
  }
}

// One strike: roll hit, maybe crit (×1.5), apply, then counterattack if able.
export function strike(st, att, def, events, opts = {}) {
  const f = forecast(st, att, def);
  const roll = st.rng() * 100;
  events.push({ type: 'attack', att, def });
  if (roll >= f.hit) {
    events.push({ type: 'miss', att, def, reason: f.notes.find((n) => n.includes('kena')) || 'melenceng' });
  } else {
    const crit = st.rng() * 100 < f.crit;
    const dmg = crit ? Math.round(f.dmg * 1.5) : f.dmg;
    if (crit) events.push({ type: 'crit', att, def });
    hurt(st, def, dmg, events, crit ? 'kritikal!' : '');
  }
  if (!opts.noCounter && !def.dead && !att.dead && f.counter) {
    events.push({ type: 'counter', att: def, def: att });
    if (st.rng() * 100 < f.counter.hit) hurt(st, att, f.counter.dmg, events, 'balasan');
    else events.push({ type: 'miss', att: def, def: att, reason: 'balasan melenceng' });
  }
  checkEnd(st, events);
  return events;
}

// Push a unit `steps` tiles away from (fromX, fromY). Deep water = drown
// damage and dragged to the nearest dry tile; rock/unit stops the push early
// with a thud (1 damage). The Raksasa cannot be pushed at all.
export function pushUnit(st, target, fromX, fromY, steps, events) {
  if (target.pushResist) { events.push({ type: 'resist', unit: target }); return; }
  const dx = Math.sign(target.x - fromX), dy = Math.sign(target.y - fromY);
  for (let i = 0; i < steps; i++) {
    const nx = target.x + dx, ny = target.y + dy;
    if (!inBounds(nx, ny) || terrainAt(st, nx, ny) === 'r' || unitAt(st, nx, ny)) {
      hurt(st, target, 1, events, 'membentur!');
      events.push({ type: 'thud', unit: target });
      return;
    }
    target.x = nx; target.y = ny;
    events.push({ type: 'pushed', unit: target, x: nx, y: ny });
    if (terrainAt(st, nx, ny) === 'w') {
      st.stats.drowned += target.team === 'foe' ? 1 : 0;
      hurt(st, target, DROWN_DAMAGE, events, 'TENGGELAM!');
      events.push({ type: 'splash', unit: target, x: nx, y: ny });
      if (!target.dead) {
        const shore = nearestDry(st, nx, ny);
        if (shore) { target.x = shore.x; target.y = shore.y; events.push({ type: 'dragged', unit: target, x: shore.x, y: shore.y }); }
      }
      return;
    }
  }
}

export function nearestDry(st, x, y) {
  const seen = new Set([key(x, y)]);
  const queue = [[x, y]];
  while (queue.length) {
    const [cx, cy] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, k = key(nx, ny);
      if (!inBounds(nx, ny) || seen.has(k)) continue;
      seen.add(k);
      if (isFinite(terrainInfo(st, nx, ny).cost) && !unitAt(st, nx, ny)) return { x: nx, y: ny };
      queue.push([nx, ny]);
    }
  }
  return null;
}

// Abilities. Returns events; caller marks the unit acted and starts cooldown.
export function useAbility(st, unit, target, events) {
  const id = unit.ability?.id;
  if (id === 'pusaran' || id === 'gempa') {
    const foes = alive(st).filter((u) => u.team !== unit.team && dist(u, unit) === 1);
    events.push({ type: 'ability', unit, name: unit.ability.name });
    for (const f of foes) {
      if (id === 'gempa') hurt(st, f, 6, events, 'hentakan');
      else if (st.rng() * 100 < forecast(st, unit, f).hit) hurt(st, f, forecast(st, unit, f).dmg, events, 'pusaran');
      else events.push({ type: 'miss', att: unit, def: f, reason: 'pusaran melenceng' });
    }
  } else if (id === 'hujan' && target) {
    events.push({ type: 'ability', unit, name: unit.ability.name, x: target.x, y: target.y });
    for (const f of alive(st, 'foe').filter((u) => Math.abs(u.x - target.x) <= 1 && Math.abs(u.y - target.y) <= 1)) {
      hurt(st, f, 4, events, 'hujan panah');
    }
  } else if (id === 'hembusan' && target) {
    events.push({ type: 'ability', unit, name: unit.ability.name });
    pushUnit(st, target, unit.x, unit.y, 2, events);
  } else if (id === 'benteng') {
    unit.guarding = true;
    events.push({ type: 'ability', unit, name: unit.ability.name });
  } else if (id === 'lompatan' && target) {
    unit.x = target.x; unit.y = target.y; unit.moved = true;
    events.push({ type: 'leap', unit, x: target.x, y: target.y });
    return events; // leap does not consume the action — attack after landing
  }
  unit.acted = true;
  unit.cd = Math.max(1, (unit.ability?.cd || 1) - (unit.team === 'player' ? st.boons.cdCut : 0));
  checkEnd(st, events);
  return events;
}

export function healAlly(st, healer, target, events) {
  const amount = Math.min(healer.heal, target.maxHp - target.hp);
  target.hp += amount;
  events.push({ type: 'heal', unit: target, amount, by: healer });
  healer.acted = true;
  return events;
}

export function checkEnd(st, events) {
  if (st.over) return;
  if (!alive(st, 'foe').length) { st.over = 'win'; events.push({ type: 'win' }); }
  else if (!alive(st, 'player').length) { st.over = 'lose'; events.push({ type: 'lose' }); }
}

// Advance to the next living unit; wrapping starts a new round: tide steps,
// cooldowns tick, and if the flood just landed, shallows victims are dragged.
export function advanceTurn(st, events) {
  const prev = activeUnit(st);
  if (prev) prev.guarding = prev.guarding && false; // guard lasts until own next turn; cleared below
  do { st.turnIdx++; } while (st.turnIdx < st.order.length && st.order[st.turnIdx].dead);
  if (st.turnIdx >= st.order.length) {
    st.round++;
    st.tideIdx++;
    events.push({ type: 'round', round: st.round, tide: tideOf(st) });
    if (tideOf(st) === 'pasang') {
      for (const u of alive(st)) {
        if (st.map.rows[u.y][u.x] === 's') {
          hurt(st, u, FLOOD_DAMAGE, events, 'terseret pasang!');
          events.push({ type: 'splash', unit: u, x: u.x, y: u.y });
          if (!u.dead) { const s = nearestDry(st, u.x, u.y); if (s) { u.x = s.x; u.y = s.y; events.push({ type: 'dragged', unit: u, x: s.x, y: s.y }); } }
        }
      }
    }
    for (const u of st.units) if (u.cd > 0) u.cd--;
    startRound(st);
    checkEnd(st, events);
  }
  const now = activeUnit(st);
  if (now) now.guarding = false;
  return now;
}

// ---- Enemy AI -------------------------------------------------------------
// Scores every reachable tile × every action (attack / heal / wait) and picks
// the best: expected damage, kill bonus, focus fire on the wounded, cover and
// high ground, and a healthy fear of standing where Sari can push you in.
export function aiTakeTurn(st, unit) {
  const events = [];
  const reach = reachable(st, unit);
  const players = alive(st, 'player');
  const allies = alive(st, 'foe');
  const pusher = players.find((p) => p.cls === 'dukun' && p.cd === 0);
  let best = null;

  const tileScore = (x, y) => {
    let s = 0;
    const t = terrainInfo(st, x, y);
    if (t.cover) s += 2.2;
    if (t.high) s += unit.range[1] > 1 ? 3 : 1.2;
    if (t.shallow) s -= tideOf(st) === 'naik' ? 9 : 1.5; // flood next round: get out
    // Danger: adjacent to deep water while the wind dukun can push.
    if (pusher && dist({ x, y }, pusher) <= 6) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (inBounds(x + dx, y + dy) && terrainAt(st, x + dx, y + dy) === 'w') s -= 4;
      }
    }
    // Prefer closing distance when nothing is in range.
    const nearest = Math.min(...players.map((p) => Math.abs(p.x - x) + Math.abs(p.y - y)));
    s -= nearest * 0.35;
    return s;
  };

  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    const base = tileScore(x, y);
    // Attack options from this tile.
    for (const p of players) {
      if (!canAttack(st, unit, p, x, y)) continue;
      const f = forecast(st, unit, p, x, y);
      let s = base + (f.dmg * f.hit) / 100 * 2 + (f.lethal ? 14 : 0) + (1 - p.hp / p.maxHp) * 5;
      if (f.counter) s -= (f.counter.dmg * f.counter.hit) / 100 * 0.8;
      if (!best || s > best.score) best = { score: s, x, y, action: 'attack', target: p };
    }
    // Heal options.
    if (unit.heal) {
      for (const a of allies) {
        if (a === unit || a.hp >= a.maxHp) continue;
        const d = Math.abs(a.x - x) + Math.abs(a.y - y);
        if (d >= 1 && d <= 2) {
          const s = base + Math.min(unit.heal, a.maxHp - a.hp) * 1.6;
          if (!best || s > best.score) best = { score: s, x, y, action: 'heal', target: a };
        }
      }
    }
    // Boss hentakan: surrounded is good.
    if (unit.ability?.id === 'gempa' && unit.cd === 0) {
      const near = players.filter((p) => Math.abs(p.x - x) + Math.abs(p.y - y) === 1).length;
      if (near >= 2) {
        const s = base + near * 9;
        if (!best || s > best.score) best = { score: s, x, y, action: 'ability' };
      }
    }
    if (!best || base > best.score) best = { score: base, x, y, action: 'wait' };
  }

  if (!best) best = { x: unit.x, y: unit.y, action: 'wait' };
  const path = pathTo(reach, best.x, best.y);
  if (path.length > 1) events.push({ type: 'move', unit, path });
  unit.x = best.x; unit.y = best.y; unit.moved = true;
  if (best.action === 'attack') { strike(st, unit, best.target, events); unit.acted = true; }
  else if (best.action === 'heal') healAlly(st, unit, best.target, events);
  else if (best.action === 'ability') useAbility(st, unit, null, events);
  else unit.acted = true;
  return events;
}

// Procedural skirmish map: mirrored-ish random isles, always connected enough
// because bridges/shallows stitch the middle. Used by the Acak mode.
export function skirmishMap(seed) {
  const rng = makeRng(seed);
  const rows = [];
  for (let y = 0; y < H; y++) {
    let row = '';
    for (let x = 0; x < W; x++) {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const r = rng();
      row += edge && r < 0.55 ? 'w' : r < 0.14 ? 'f' : r < 0.22 ? 'h' : r < 0.3 ? 's' : r < 0.34 ? 'r' : '.';
    }
    rows.push(row);
  }
  const clear = (x, y) => { rows[y] = rows[y].slice(0, x) + '.' + rows[y].slice(x + 1); };
  const spawns = [[1, 3], [1, 5], [0, 4], [2, 4], [1, 2]];
  const foeSpots = [[10, 3], [10, 5], [9, 2], [9, 6], [11, 4], [8, 4]];
  const foeCls = ['perompak', 'perompak', 'pemanahLiar', 'pemanahLiar', 'dukunKabut', 'kepiting'];
  spawns.forEach(([x, y]) => clear(x, y));
  foeSpots.forEach(([x, y]) => clear(x, y));
  for (let x = 3; x <= 8; x++) if (rows[4][x] === 'w' || rows[4][x] === 'r') clear(x, 4);
  return {
    id: 'acak', name: 'Skirmish Acak', tideStart: 0,
    objective: 'Kalahkan semua musuh di pulau acak ini',
    rows, spawns,
    foes: foeSpots.map(([x, y], i) => ({ cls: foeCls[i], x, y })),
  };
}

export function newSkirmish(difficulty, boons, seed) {
  const st = newBattle(0, difficulty, boons, seed);
  st.map = skirmishMap(seed);
  // Re-place everyone on the generated map, then rebuild the order.
  const diff = DIFFICULTIES[difficulty];
  st.units = [];
  SQUAD.forEach((s, i) => st.units.push(makeUnit(s.cls, s.name, 'player', ...st.map.spawns[i], boons, diff)));
  for (const f of st.map.foes) st.units.push(makeUnit(f.cls, CLASSES[f.cls].name, 'foe', f.x, f.y, boons, diff));
  st.round = 1; st.tideIdx = 0; st.over = null;
  startRound(st);
  return st;
}
