// Arus — rendering: the whole game is one 1280×720 canvas, painted
// procedurally (no image files). Board on the left, turn-order bar on top,
// unit card + damage forecast + tide gauge in the right panel.
import { W, H, terrainAt, tideOf, activeUnit, alive } from './engine.js';
import { CLASSES, TIDE_LABEL } from './data.js';

export const VIEW = { w: 1280, h: 720, tile: 62, bx: 24, by: 100 };
export const tileCenter = (x, y) => ({ px: VIEW.bx + x * VIEW.tile + VIEW.tile / 2, py: VIEW.by + y * VIEW.tile + VIEW.tile / 2 });
export function tileAtPixel(px, py) {
  const x = Math.floor((px - VIEW.bx) / VIEW.tile), y = Math.floor((py - VIEW.by) / VIEW.tile);
  return x >= 0 && y >= 0 && x < W && y < H ? { x, y } : null;
}

// Deterministic per-tile texture so the board doesn't shimmer between frames.
function hash(x, y, n) { let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0; h = (h ^ (h >> 13)) * 1274126177 >>> 0; return ((h ^ (h >> 16)) >>> 0) / 4294967296; }

const TEAM = { player: '#2dd4bf', foe: '#fb7185' };
const CLASS_COLOR = {
  pendekar: '#0d9488', pemanah: '#65a30d', dukun: '#7c3aed', perisai: '#b45309', penombak: '#0284c7',
  perompak: '#be123c', pemanahLiar: '#9f1239', dukunKabut: '#6d28d9', kepiting: '#c2410c', raksasa: '#7f1d1d',
};

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function drawTerrain(c, st, time) {
  const { tile, bx, by } = VIEW;
  const tide = tideOf(st);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const raw = st.map.rows[y][x];
    const ch = terrainAt(st, x, y);
    const px = bx + x * tile, py = by + y * tile;
    const v = hash(x, y, 1) * 0.08;
    if (ch === 'w') {
      const g = c.createLinearGradient(px, py, px, py + tile);
      g.addColorStop(0, '#0e4d7a'); g.addColorStop(1, '#083a5e');
      c.fillStyle = g; c.fillRect(px, py, tile, tile);
      c.strokeStyle = 'rgba(186,230,253,0.5)'; c.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const wy = py + 14 + i * 30 + Math.sin(time / 700 + x * 1.3 + y + i * 2) * 3;
        c.beginPath();
        for (let s = 0; s <= 4; s++) c.lineTo(px + 6 + s * 13, wy + Math.sin(s * 1.6 + time / 500 + x) * 2.5);
        c.stroke();
      }
      if (raw === 's') { // flooded shallows: sand ghost under the water
        c.fillStyle = 'rgba(253,224,171,0.25)';
        c.beginPath(); c.ellipse(px + tile / 2, py + tile / 2, 20, 12, 0, 0, 7); c.fill();
      }
    } else if (ch === 's') {
      c.fillStyle = tide === 'naik' && Math.floor(time / 400) % 2 ? '#f59e0b' : '#7dd3d8';
      c.fillRect(px, py, tile, tile);
      c.fillStyle = 'rgba(254,243,199,0.75)';
      c.beginPath(); c.ellipse(px + tile / 2, py + tile / 2 + 6, 24, 15, 0, 0, 7); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2;
      c.beginPath(); c.arc(px + tile / 2, py + tile / 2, 16 + Math.sin(time / 600 + x + y) * 3, 0.3, 2.6); c.stroke();
      if (tide === 'naik') { c.fillStyle = '#7c2d12'; c.font = 'bold 17px system-ui'; c.textAlign = 'center'; c.fillText('⚠', px + tile / 2, py + 20); }
    } else {
      c.fillStyle = ch === 'f' ? '#2f6b3a' : ch === 'h' ? '#a98a56' : '#e7cf9b';
      c.fillRect(px, py, tile, tile);
      c.fillStyle = `rgba(0,0,0,${v})`; c.fillRect(px, py, tile, tile);
      // sand speckle / grass tufts
      for (let i = 0; i < 5; i++) {
        const sx = px + 6 + hash(x, y, i + 2) * (tile - 12), sy = py + 6 + hash(x, y, i + 9) * (tile - 12);
        c.fillStyle = ch === 'f' ? 'rgba(20,60,28,0.5)' : 'rgba(146,110,52,0.45)';
        c.fillRect(sx, sy, 3, 3);
      }
      if (ch === 'f') { // mangrove canopy: three overlapping crowns + roots
        for (const [ox, oy, r] of [[20, 24, 17], [42, 20, 15], [31, 40, 16]]) {
          c.fillStyle = '#1e4d27'; c.beginPath(); c.arc(px + ox, py + oy + 3, r, 0, 7); c.fill();
          c.fillStyle = '#3d8b4f'; c.beginPath(); c.arc(px + ox, py + oy, r - 3, 0, 7); c.fill();
          c.fillStyle = 'rgba(190,242,200,0.55)'; c.beginPath(); c.arc(px + ox - 5, py + oy - 6, 5, 0, 7); c.fill();
        }
      }
      if (ch === 'h') { // hill: stacked contour arcs + peak flag of grass
        c.strokeStyle = 'rgba(101,72,32,0.65)'; c.lineWidth = 3;
        for (const r of [24, 16, 8]) { c.beginPath(); c.arc(px + tile / 2, py + tile / 2 + 8, r, Math.PI, 2 * Math.PI); c.stroke(); }
        c.fillStyle = '#78716c'; c.beginPath();
        c.moveTo(px + 18, py + 44); c.lineTo(px + 31, py + 16); c.lineTo(px + 44, py + 44); c.closePath(); c.fill();
        c.fillStyle = '#d6d3d1'; c.beginPath();
        c.moveTo(px + 26, py + 27); c.lineTo(px + 31, py + 16); c.lineTo(px + 36, py + 27); c.lineTo(px + 31, py + 31); c.closePath(); c.fill();
      }
      if (ch === 'r') {
        c.fillStyle = '#57534e';
        for (const [ox, oy, r] of [[22, 38, 15], [42, 34, 12], [31, 24, 10]]) { c.beginPath(); c.arc(px + ox, py + oy, r, 0, 7); c.fill(); }
        c.fillStyle = '#a8a29e';
        for (const [ox, oy, r] of [[20, 34, 8], [40, 30, 6]]) { c.beginPath(); c.arc(px + ox, py + oy, r, 0, 7); c.fill(); }
      }
      if (ch === 'b') { // bridge planks over water
        c.fillStyle = '#0e4d7a'; c.fillRect(px, py, tile, tile);
        c.fillStyle = '#92400e'; c.fillRect(px, py + 12, tile, 38);
        c.fillStyle = '#b45309';
        for (let i = 0; i < 4; i++) c.fillRect(px + 3 + i * 15, py + 14, 11, 34);
        c.fillStyle = '#78350f'; c.fillRect(px, py + 10, tile, 4); c.fillRect(px, py + 48, tile, 4);
      }
    }
    c.strokeStyle = 'rgba(12,40,60,0.28)'; c.lineWidth = 1;
    c.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
  }
  // Board frame
  c.strokeStyle = '#78350f'; c.lineWidth = 5;
  c.strokeRect(bx - 3, by - 3, W * tile + 6, H * tile + 6);
}

function drawOverlays(c, st, ui, time) {
  const { tile, bx, by } = VIEW;
  const paint = (tiles, fill, stroke) => {
    for (const t of tiles) {
      c.fillStyle = fill; c.fillRect(bx + t.x * tile + 2, by + t.y * tile + 2, tile - 4, tile - 4);
      c.strokeStyle = stroke; c.lineWidth = 2; c.strokeRect(bx + t.x * tile + 3, by + t.y * tile + 3, tile - 6, tile - 6);
    }
  };
  if (ui.moveTiles) paint(ui.moveTiles, 'rgba(14,165,233,0.42)', 'rgba(125,211,252,0.95)');
  if (ui.attackTiles) paint(ui.attackTiles, 'rgba(225,29,72,0.45)', 'rgba(251,113,133,0.95)');
  if (ui.abilityTiles) paint(ui.abilityTiles, 'rgba(245,197,66,0.38)', 'rgba(252,211,77,1)');
  if (ui.hoverPath && ui.hoverPath.length > 1) {
    c.strokeStyle = '#fff7ed'; c.lineWidth = 4; c.setLineDash([2, 9]); c.lineCap = 'round';
    c.beginPath();
    ui.hoverPath.forEach((p, i) => { const { px, py } = tileCenter(p.x, p.y); i ? c.lineTo(px, py) : c.moveTo(px, py); });
    c.stroke(); c.setLineDash([]);
    const end = ui.hoverPath[ui.hoverPath.length - 1];
    const { px, py } = tileCenter(end.x, end.y);
    c.fillStyle = '#fff7ed'; c.beginPath(); c.arc(px, py, 7, 0, 7); c.fill();
  }
  if (ui.cursor) {
    const { px, py } = tileCenter(ui.cursor.x, ui.cursor.y);
    c.strokeStyle = '#facc15'; c.lineWidth = 3;
    const s = tile / 2 - 3, l = 13;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      c.beginPath();
      c.moveTo(px + sx * s, py + sy * s - sy * l); c.lineTo(px + sx * s, py + sy * s); c.lineTo(px + sx * s - sx * l, py + sy * s);
      c.stroke();
    }
  }
  if (ui.aimTile) { // 3×3 hujan panah reticle
    const { px, py } = tileCenter(ui.aimTile.x, ui.aimTile.y);
    c.strokeStyle = '#fbbf24'; c.lineWidth = 3; c.setLineDash([8, 6]);
    c.strokeRect(px - tile * 1.5 + 3, py - tile * 1.5 + 3, tile * 3 - 6, tile * 3 - 6);
    c.setLineDash([]);
  }
}

// Distinct silhouettes per class: cloak/hat/shield/crab/boss shapes + glyph.
function drawUnit(c, u, px, py, time, opts = {}) {
  const big = u.cls === 'raksasa' ? 1.35 : 1;
  const bob = opts.active ? Math.sin(time / 260) * 3 : 0;
  const dim = u.acted && u.team === 'player' && !opts.active;
  c.save();
  if (dim) c.globalAlpha = 0.55;
  // shadow + team ring
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath(); c.ellipse(px, py + 20 * big, 19 * big, 7, 0, 0, 7); c.fill();
  c.strokeStyle = TEAM[u.team]; c.lineWidth = opts.active ? 4 : 3;
  c.beginPath(); c.ellipse(px, py + 19 * big, 20 * big, 8, 0, 0, 7); c.stroke();
  const col = CLASS_COLOR[u.cls];
  const y = py + bob;
  c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 2;
  if (u.cls === 'kepiting') { // wide crab: shell + claws
    c.beginPath(); c.ellipse(px, y + 4, 24, 15, 0, 0, 7); c.fill(); c.stroke();
    for (const s of [-1, 1]) { c.beginPath(); c.arc(px + s * 26, y - 6, 9, 0, 7); c.fill(); c.stroke(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(px - 7, y - 8, 4, 0, 7); c.arc(px + 7, y - 8, 4, 0, 7); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(px - 7, y - 8, 2, 0, 7); c.arc(px + 7, y - 8, 2, 0, 7); c.fill();
  } else if (u.cls === 'raksasa') { // hulking rock ogre
    c.beginPath(); c.ellipse(px, y + 2, 26, 28, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#57534e';
    for (const [ox, oy, r] of [[-16, -18, 10], [14, -22, 12], [0, -30, 9]]) { c.beginPath(); c.arc(px + ox, y + oy, r, 0, 7); c.fill(); }
    c.fillStyle = '#fbbf24'; c.beginPath(); c.arc(px - 8, y - 6, 3.5, 0, 7); c.arc(px + 8, y - 6, 3.5, 0, 7); c.fill();
    c.strokeStyle = '#fecaca'; c.lineWidth = 3;
    c.beginPath(); c.arc(px, y + 8, 9, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
  } else {
    // cloak body
    c.beginPath();
    c.moveTo(px - 15 * big, y + 20); c.quadraticCurveTo(px - 16, y - 8, px, y - 14);
    c.quadraticCurveTo(px + 16, y - 8, px + 15 * big, y + 20); c.closePath(); c.fill(); c.stroke();
    // head
    c.fillStyle = '#f2c79b'; c.beginPath(); c.arc(px, y - 17, 9.5, 0, 7); c.fill(); c.stroke();
    // class headgear / gear
    c.fillStyle = col;
    if (u.cls === 'pemanah' || u.cls === 'pemanahLiar') { // pointed hood + bow arc
      c.beginPath(); c.moveTo(px - 10, y - 20); c.lineTo(px + 2, y - 36); c.lineTo(px + 10, y - 20); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#78350f'; c.lineWidth = 3;
      c.beginPath(); c.arc(px + 17, y - 2, 15, -1.2, 1.2); c.stroke();
      c.strokeStyle = '#e7e5e4'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(px + 17 + Math.cos(-1.2) * 15, y - 2 + Math.sin(-1.2) * 15);
      c.lineTo(px + 17 + Math.cos(1.2) * 15, y - 2 + Math.sin(1.2) * 15); c.stroke();
    } else if (u.cls === 'dukun' || u.cls === 'dukunKabut') { // wide caping hat + staff
      c.beginPath(); c.ellipse(px, y - 24, 17, 6, 0, 0, 7); c.fill(); c.stroke();
      c.strokeStyle = '#78350f'; c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(px + 16, y + 18); c.lineTo(px + 19, y - 26); c.stroke();
      c.fillStyle = '#facc15'; c.beginPath(); c.arc(px + 19, y - 29, 5, 0, 7); c.fill();
    } else if (u.cls === 'perisai') { // big round shield in front
      c.fillStyle = '#d97706'; c.beginPath(); c.arc(px, y + 2, 17, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#fbbf24'; c.beginPath(); c.arc(px, y + 2, 9, 0, 7); c.fill();
      c.fillStyle = '#78350f'; c.beginPath(); c.arc(px, y + 2, 4, 0, 7); c.fill();
    } else if (u.cls === 'penombak') { // tall spear + headband
      c.strokeStyle = '#78350f'; c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(px + 15, y + 20); c.lineTo(px + 15, y - 30); c.stroke();
      c.fillStyle = '#e7e5e4'; c.beginPath();
      c.moveTo(px + 10, y - 28); c.lineTo(px + 15, y - 40); c.lineTo(px + 20, y - 28); c.closePath(); c.fill();
      c.fillStyle = '#dc2626'; c.fillRect(px - 10, y - 24, 20, 5);
    } else { // pendekar / perompak: headband + blade
      c.fillStyle = u.team === 'player' ? '#facc15' : '#111827'; c.fillRect(px - 10, y - 24, 20, 5);
      c.strokeStyle = '#e7e5e4'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(px + 13, y + 8); c.quadraticCurveTo(px + 24, y - 4, px + 21, y - 20); c.stroke();
      c.strokeStyle = '#78350f'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(px + 11, y + 12); c.lineTo(px + 14, y + 6); c.stroke();
    }
  }
  c.restore();
  // HP bar + number
  const bw = 46 * big, bx = px - bw / 2, byy = py - 44 * big + (opts.active ? bob : 0);
  c.fillStyle = 'rgba(0,0,0,0.65)'; roundRect(c, bx - 2, byy - 2, bw + 4, 13, 4); c.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  c.fillStyle = frac > 0.5 ? '#4ade80' : frac > 0.25 ? '#facc15' : '#f87171';
  if (frac > 0) { roundRect(c, bx, byy, bw * frac, 9, 3); c.fill(); }
  c.fillStyle = '#fff'; c.font = 'bold 10px system-ui'; c.textAlign = 'center';
  c.fillText(`${u.hp}`, px, byy + 9);
  if (u.guarding) { c.font = '15px system-ui'; c.fillText('🛡', px + 22, py - 26); }
  if (u.cd > 0 && u.ability) {
    c.fillStyle = 'rgba(0,0,0,0.7)'; c.beginPath(); c.arc(px - 22, py - 26, 9, 0, 7); c.fill();
    c.fillStyle = '#fcd34d'; c.font = 'bold 11px system-ui'; c.fillText(String(u.cd), px - 22, py - 22);
  }
  if (opts.active) {
    c.fillStyle = '#facc15';
    const ay = py - 62 + Math.sin(time / 200) * 3;
    c.beginPath(); c.moveTo(px - 9, ay); c.lineTo(px + 9, ay); c.lineTo(px, ay + 12); c.closePath(); c.fill();
  }
  if (opts.label) {
    c.font = 'bold 13px system-ui';
    const wdt = c.measureText(opts.label).width + 14;
    c.fillStyle = 'rgba(8,30,45,0.88)'; roundRect(c, px - wdt / 2, py + 24, wdt, 19, 6); c.fill();
    c.fillStyle = '#fef9c3'; c.fillText(opts.label, px, py + 38);
  }
}

function drawTurnBar(c, st, time) {
  c.fillStyle = 'rgba(6,32,48,0.92)'; c.fillRect(0, 0, VIEW.w, 78);
  c.fillStyle = '#fde68a'; c.font = 'bold 21px Georgia, serif'; c.textAlign = 'left';
  c.fillText('🌊 ARUS', 24, 34);
  c.font = '13px system-ui'; c.fillStyle = '#bae6fd';
  c.fillText(`${st.map.name} · Ronde ${st.round}`, 24, 58);
  c.fillStyle = '#e0f2fe'; c.font = 'bold 12px system-ui';
  c.fillText('URUTAN GILIRAN →', 218, 24);
  const act = activeUnit(st);
  let x = 218;
  const upcoming = st.order.slice(st.turnIdx).concat(st.order.slice(0, st.turnIdx)).filter((u) => !u.dead);
  for (const u of upcoming.slice(0, 13)) {
    const isAct = u === act;
    const wdt = isAct ? 96 : 50;
    c.fillStyle = isAct ? '#facc15' : u.team === 'player' ? 'rgba(13,84,80,0.95)' : 'rgba(92,20,36,0.95)';
    roundRect(c, x, 38, wdt, 34, 8); c.fill();
    c.strokeStyle = TEAM[u.team]; c.lineWidth = isAct ? 3 : 1.5; roundRect(c, x, 38, wdt, 34, 8); c.stroke();
    c.textAlign = 'center';
    const code = { pendekar: '⚔', pemanah: '➶', dukun: '🌀', perisai: '🛡', penombak: '🔱', perompak: '🗡', pemanahLiar: '➶', dukunKabut: '☁', kepiting: '🦀', raksasa: '👹' }[u.cls];
    if (isAct) {
      c.fillStyle = '#422006'; c.font = 'bold 15px system-ui';
      c.fillText(`${code} ${u.name.split(' ')[0]}`, x + wdt / 2, 60);
    } else {
      c.fillStyle = '#fff'; c.font = '17px system-ui';
      c.fillText(code, x + wdt / 2, 61);
    }
    x += wdt + 6;
    if (x > 1040) break;
  }
  // Tide gauge, top right
  const tide = tideOf(st);
  c.textAlign = 'right';
  c.fillStyle = tide === 'pasang' ? '#fda4af' : tide === 'naik' ? '#fcd34d' : '#7dd3fc';
  c.font = 'bold 17px system-ui';
  c.fillText(`🌊 ${TIDE_LABEL[tide]}`, 1256, 32);
  const steps = ['surut', 'naik', 'pasang', 'turun'];
  steps.forEach((s, i) => {
    const gx = 1256 - (3 - i) * 34;
    c.fillStyle = s === tide ? '#38bdf8' : 'rgba(125,211,252,0.25)';
    const hgt = [8, 15, 24, 15][i];
    roundRect(c, gx - 13, 66 - hgt, 26, hgt, 3); c.fill();
  });
}

function panel(c, x, y, w, h, title) {
  c.fillStyle = 'rgba(7,34,50,0.94)'; roundRect(c, x, y, w, h, 12); c.fill();
  c.strokeStyle = 'rgba(125,211,252,0.4)'; c.lineWidth = 1.5; roundRect(c, x, y, w, h, 12); c.stroke();
  if (title) { c.fillStyle = '#fde68a'; c.font = 'bold 15px system-ui'; c.textAlign = 'left'; c.fillText(title, x + 14, y + 24); }
}

export function drawBattle(c, st, ui, time) {
  // sea backdrop
  const g = c.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#0a3a56'); g.addColorStop(1, '#062539');
  c.fillStyle = g; c.fillRect(0, 0, VIEW.w, VIEW.h);
  drawTerrain(c, st, time);
  drawOverlays(c, st, ui, time);
  const act = activeUnit(st);
  const sorted = alive(st).slice().sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const pos = ui.animPos?.get(u.id) || tileCenter(u.x, u.y);
    drawUnit(c, u, pos.px, pos.py, time, {
      active: u === act && !st.over,
      label: u === ui.inspect && !st.over ? `${u.name} · ${CLASSES[u.cls].name}` : null,
    });
  }
  // floating combat text
  for (const f of ui.floaters) {
    const a = 1 - f.age / 1100;
    c.globalAlpha = Math.max(0, a);
    c.font = `bold ${f.big ? 30 : 21}px system-ui`; c.textAlign = 'center';
    c.strokeStyle = 'rgba(0,0,0,0.75)'; c.lineWidth = 5;
    c.strokeText(f.text, f.px, f.py - f.age / 22);
    c.fillStyle = f.color; c.fillText(f.text, f.px, f.py - f.age / 22);
    c.globalAlpha = 1;
  }
  drawTurnBar(c, st, time);
  drawSidePanel(c, st, ui);
  // bottom hint bar
  c.fillStyle = 'rgba(6,32,48,0.92)'; c.fillRect(0, 672, VIEW.w, 48);
  c.fillStyle = '#e0f2fe'; c.font = '15px system-ui'; c.textAlign = 'left';
  c.fillText(ui.hint || '', 24, 702);
  c.textAlign = 'right'; c.fillStyle = '#7dd3fc';
  c.fillText('WASD+Enter · Tab · 1 kemampuan · Spasi tunggu · H · M', 1256, 702);
  if (ui.banner) {
    c.fillStyle = 'rgba(4,24,38,0.72)'; c.fillRect(0, 300, VIEW.w, 110);
    c.fillStyle = '#fde68a'; c.font = 'bold 46px Georgia, serif'; c.textAlign = 'center';
    c.fillText(ui.banner, VIEW.w / 2, 362);
    if (ui.bannerSub) { c.font = '19px system-ui'; c.fillStyle = '#e0f2fe'; c.fillText(ui.bannerSub, VIEW.w / 2, 392); }
  }
}

function drawSidePanel(c, st, ui) {
  const x = 792, w = 464;
  panel(c, x, 92, w, 52, null);
  c.fillStyle = '#fef9c3'; c.font = 'bold 16px system-ui'; c.textAlign = 'left';
  wrapText(c, `🎯 ${st.map.objective}`, x + 14, 114, w - 28, 20);
  c.font = '14px system-ui'; c.fillStyle = '#bae6fd';
  c.fillText(`Musuh tersisa: ${alive(st, 'foe').length} · Pasukanmu: ${alive(st, 'player').length}/5 · Ronde ${st.round}`, x + 14, 136);

  const u = ui.inspect || activeUnit(st);
  panel(c, x, 156, w, 168, u ? `${CLASSES[u.cls].glyph} ${u.name} — ${CLASSES[u.cls].name}` : '');
  if (u) {
    c.font = '15px system-ui'; c.fillStyle = '#e0f2fe';
    const lines = [
      `HP ${u.hp}/${u.maxHp}   Gerak ${u.move}   Jangkauan ${u.range[0]}–${u.range[1]}   DMG ${u.dmg}   Kena ${u.hit}%${u.armor ? `   Armor ${u.armor}` : ''}`,
      CLASSES[u.cls].blurb,
    ];
    if (u.ability) lines.push(`★ ${u.ability.name}${u.cd ? ` (cooldown ${u.cd})` : ' — SIAP (tekan 1)'}: ${u.ability.desc}`);
    if (u.heal) lines.push(`✚ Sembuh ${u.heal} HP ke kawan jarak 1–2 (klik kawan).`);
    let ly = 196;
    for (const ln of lines) ly = wrapText(c, ln, x + 14, ly, w - 28, 21) + 26;
    // HP bar big
    c.fillStyle = 'rgba(255,255,255,0.15)'; roundRect(c, x + 14, 292, w - 28, 14, 6); c.fill();
    c.fillStyle = u.team === 'player' ? '#2dd4bf' : '#fb7185';
    roundRect(c, x + 14, 292, (w - 28) * Math.max(0, u.hp / u.maxHp), 14, 6); c.fill();
  }

  // Forecast / action panel
  panel(c, x, 336, w, 196, ui.forecast ? '⚖ RAMALAN SERANGAN' : '🗺 MEDAN & CARA MAIN');
  c.font = '15px system-ui'; c.fillStyle = '#e0f2fe';
  if (ui.forecast) {
    const f = ui.forecast;
    c.font = 'bold 19px system-ui'; c.fillStyle = '#fef9c3';
    c.fillText(`${f.attName} → ${f.defName}`, x + 14, 390);
    c.font = '17px system-ui'; c.fillStyle = '#fff';
    c.fillText(`Damage ${f.dmg}${f.lethal ? '  ☠ MEMATIKAN' : ''} · Kena ${f.hit}% · Kritikal ${f.crit}%`, x + 14, 420);
    c.font = '14.5px system-ui'; c.fillStyle = '#bae6fd';
    f.notes.forEach((n, i) => c.fillText('• ' + n, x + 14, 448 + i * 21));
    const cy = 448 + f.notes.length * 21 + 6;
    c.fillStyle = f.counter ? '#fda4af' : '#86efac';
    c.fillText(f.counter ? `↩ Balasan musuh: ${f.counter.dmg} dmg · ${f.counter.hit}% kena` : '↩ Tanpa balasan — aman!', x + 14, cy);
    c.fillStyle = '#fde68a'; c.font = 'bold 15px system-ui';
    c.fillText('Klik lagi untuk menyerang · Esc batal', x + 14, 516);
  } else {
    const lines = [
      '🟦 petak biru = bisa digerakkan (lihat jalur & biaya)',
      '🟥 petak merah = jangkauan serangan · 🟨 emas = kemampuan',
      '🌲 Bakau: −20% kena · ⛰ Bukit: +2 dmg, panah +1 jangkauan',
      '🌊 Dangkal banjir saat PASANG: −4 HP & terseret ke darat',
      '🌀 Hembusan Sari mendorong musuh — ke laut dalam −7 HP!',
      'Urutan giliran di atas: kecepatan menentukan siapa duluan.',
    ];
    lines.forEach((ln, i) => c.fillText(ln, x + 14, 392 + i * 24));
  }

  // Buttons (rects shared with main.js hit-testing via ui.buttons)
  ui.buttons = [];
  const act = activeUnit(st);
  const canAct = act && act.team === 'player' && !st.over && !ui.animating;
  const ab = act?.ability;
  const btnAt = (bx, by, label, action, enabled, color) => {
    c.fillStyle = enabled ? color : 'rgba(100,116,139,0.5)';
    roundRect(c, bx, by, 218, 52, 10); c.fill();
    c.fillStyle = enabled ? '#082f3a' : '#cbd5e1';
    c.font = 'bold 16px system-ui'; c.textAlign = 'center';
    c.fillText(label, bx + 109, by + 33);
    ui.buttons.push({ x: bx, y: by, w: 218, h: 52, action, enabled });
  };
  btnAt(x, 544, ab ? `★ ${ab.name}${act.cd ? ` (${act.cd})` : ''} [1]` : '★ —', 'ability', !!(canAct && ab && !act.cd && !act.acted), '#facc15');
  btnAt(x + 246, 544, '⏳ Tunggu / Akhiri [Spasi]', 'wait', !!canAct, '#7dd3fc');
  btnAt(x, 608, '↩ Urungkan gerak [U]', 'undo', !!(canAct && ui.canUndo), '#a7f3d0');
  c.fillStyle = 'rgba(7,34,50,0.94)'; roundRect(c, x + 246, 608, 218, 52, 10); c.fill();
  c.strokeStyle = 'rgba(125,211,252,0.4)'; roundRect(c, x + 246, 608, 218, 52, 10); c.stroke();
  c.fillStyle = '#bae6fd'; c.font = '13.5px system-ui';
  wrapText(c, ui.log[ui.log.length - 1] || '', x + 256, 628, 198, 17, 'center');
}

function wrapText(c, text, x, y, maxW, lh, align = 'left') {
  const words = String(text).split(' ');
  let line = '', yy = y;
  c.textAlign = align;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (c.measureText(test).width > maxW && line) { c.fillText(line, align === 'center' ? x + maxW / 2 : x, yy); line = word; yy += lh; }
    else line = test;
  }
  if (line) c.fillText(line, align === 'center' ? x + maxW / 2 : x, yy);
  return yy;
}

export function drawTitle(c, ui, time) {
  const g = c.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#0b4258'); g.addColorStop(0.6, '#0a3550'); g.addColorStop(1, '#062539');
  c.fillStyle = g; c.fillRect(0, 0, VIEW.w, VIEW.h);
  // animated waves + islands silhouette
  for (let i = 0; i < 5; i++) {
    c.strokeStyle = `rgba(125,211,252,${0.16 + i * 0.05})`; c.lineWidth = 3;
    c.beginPath();
    for (let px = 0; px <= VIEW.w; px += 16) {
      const py = 470 + i * 46 + Math.sin(px / 90 + time / 800 + i) * 9;
      px ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.stroke();
  }
  c.fillStyle = '#083344';
  c.beginPath(); c.ellipse(180, 500, 260, 60, 0, Math.PI, 0); c.fill();
  c.beginPath(); c.ellipse(1120, 520, 300, 70, 0, Math.PI, 0); c.fill();
  c.textAlign = 'center';
  c.font = 'bold 108px Georgia, serif'; c.fillStyle = '#fde68a';
  c.fillText('🌊 ARUS', VIEW.w / 2, 168);
  c.font = 'italic 27px Georgia, serif'; c.fillStyle = '#bae6fd';
  c.fillText('Taktik pasang-surut di kepulauan seribu', VIEW.w / 2, 212);
  c.font = '18px system-ui'; c.fillStyle = '#e0f2fe';
  c.fillText('Pimpin 5 pendekar melawan perompak di grid 12×9. Air pasang menenggelamkan dangkal —', VIEW.w / 2, 252);
  c.fillText('dorong musuh ke laut dalam, rebut bukit & bakau, dan tumbangkan Raksasa Karang.', VIEW.w / 2, 278);
  // squad preview chips
  const names = [['⚔', 'Laras', 'Pendekar'], ['🏹', 'Bimo', 'Pemanah'], ['🌀', 'Sari', 'Dukun Angin'], ['🛡', 'Jaka', 'Perisai'], ['🔱', 'Nila', 'Penombak']];
  names.forEach(([glyph, name, cls], i) => {
    const cx = VIEW.w / 2 + (i - 2) * 196;
    c.fillStyle = 'rgba(7,34,50,0.9)'; roundRect(c, cx - 88, 306, 176, 92, 14); c.fill();
    c.strokeStyle = 'rgba(45,212,191,0.6)'; roundRect(c, cx - 88, 306, 176, 92, 14); c.stroke();
    c.font = '36px system-ui'; c.fillText(glyph, cx, 350);
    c.font = 'bold 18px system-ui'; c.fillStyle = '#fef9c3'; c.fillText(name, cx, 376);
    c.font = '13.5px system-ui'; c.fillStyle = '#7dd3fc'; c.fillText(cls, cx, 393);
  });
  ui.buttons = [];
  const btn = (y, label, action, primary) => {
    const wdt = 460, bx = VIEW.w / 2 - wdt / 2;
    c.fillStyle = primary ? '#facc15' : 'rgba(125,211,252,0.18)';
    roundRect(c, bx, y, wdt, 54, 12); c.fill();
    if (!primary) { c.strokeStyle = 'rgba(125,211,252,0.7)'; roundRect(c, bx, y, wdt, 54, 12); c.stroke(); }
    c.fillStyle = primary ? '#422006' : '#e0f2fe';
    c.font = 'bold 20px system-ui'; c.fillText(label, VIEW.w / 2, y + 35);
    ui.buttons.push({ x: bx, y, w: wdt, h: 54, action, enabled: true });
  };
  btn(428, `▶  Kampanye — 3 peta${ui.progress ? `  (terbuka: peta ${ui.progress + 1})` : ''}`, 'campaign', true);
  btn(494, '🎲  Skirmish Acak — pulau prosedural', 'skirmish', false);
  btn(560, `⚙  Kesulitan: ${ui.difficultyLabel}  (klik untuk ganti)`, 'difficulty', false);
  c.font = '15px system-ui'; c.fillStyle = '#7dd3fc';
  c.fillText('Mouse + keyboard · Enter mulai · H bantuan · M suara · tanpa jaringan, semua prosedural', VIEW.w / 2, 656);
}

export function drawBoon(c, ui) {
  const g = c.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, '#0b4258'); g.addColorStop(1, '#062539');
  c.fillStyle = g; c.fillRect(0, 0, VIEW.w, VIEW.h);
  c.textAlign = 'center';
  c.font = 'bold 52px Georgia, serif'; c.fillStyle = '#fde68a';
  c.fillText('🏆 Peta Ditaklukkan!', VIEW.w / 2, 130);
  c.font = '21px system-ui'; c.fillStyle = '#e0f2fe';
  c.fillText(ui.boonSub || 'Pilih satu berkah untuk pasukanmu sebelum peta berikutnya:', VIEW.w / 2, 172);
  ui.buttons = [];
  ui.boonChoices.forEach((b, i) => {
    const cx = VIEW.w / 2 + (i - 1) * 360;
    c.fillStyle = 'rgba(7,34,50,0.95)'; roundRect(c, cx - 165, 230, 330, 250, 18); c.fill();
    c.strokeStyle = '#facc15'; c.lineWidth = 2.5; roundRect(c, cx - 165, 230, 330, 250, 18); c.stroke();
    c.font = '54px system-ui'; c.fillText(['⚔', '🌳', '💨', '🦅', '🧿', '🌬'][i % 6], cx, 316);
    c.font = 'bold 25px Georgia, serif'; c.fillStyle = '#fef9c3';
    wrapText(c, b.name, cx - 150, 362, 300, 30, 'center');
    c.font = '17px system-ui'; c.fillStyle = '#bae6fd';
    wrapText(c, b.desc, cx - 145, 410, 290, 24, 'center');
    c.font = 'bold 16px system-ui'; c.fillStyle = '#facc15';
    c.fillText(`Tekan ${i + 1} atau klik`, cx, 458);
    ui.buttons.push({ x: cx - 165, y: 230, w: 330, h: 250, action: 'boon' + i, enabled: true });
  });
  if (ui.statsLine) { c.font = '17px system-ui'; c.fillStyle = '#7dd3fc'; c.fillText(ui.statsLine, VIEW.w / 2, 556); }
}

export function drawEnd(c, ui) {
  const g = c.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, ui.win ? '#14532d' : '#450a0a'); g.addColorStop(1, '#062539');
  c.fillStyle = g; c.fillRect(0, 0, VIEW.w, VIEW.h);
  c.textAlign = 'center';
  c.font = '84px system-ui'; c.fillText(ui.win ? '🏆' : '🌊', VIEW.w / 2, 190);
  c.font = 'bold 58px Georgia, serif'; c.fillStyle = '#fde68a';
  c.fillText(ui.win ? 'KEPULAUAN BEBAS!' : 'PASUKAN TENGGELAM…', VIEW.w / 2, 272);
  c.font = '21px system-ui'; c.fillStyle = '#e0f2fe';
  (ui.endLines || []).forEach((ln, i) => c.fillText(ln, VIEW.w / 2, 326 + i * 34));
  ui.buttons = [];
  const btn = (y, label, action, primary) => {
    const wdt = 460, bx = VIEW.w / 2 - wdt / 2;
    c.fillStyle = primary ? '#facc15' : 'rgba(125,211,252,0.18)';
    roundRect(c, bx, y, wdt, 54, 12); c.fill();
    c.fillStyle = primary ? '#422006' : '#e0f2fe';
    c.font = 'bold 20px system-ui'; c.fillText(label, VIEW.w / 2, y + 35);
    ui.buttons.push({ x: bx, y, w: wdt, h: 54, action, enabled: true });
  };
  btn(500, ui.win ? '▶  Main lagi (kampanye)' : '↻  Coba lagi', 'again', true);
  btn(566, '🏠  Menu utama', 'menu', false);
}

export function drawHelp(c) {
  c.fillStyle = 'rgba(3,18,28,0.88)'; c.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(c, 240, 70, 800, 580, '❓ CARA MAIN — ARUS');
  c.font = '17px system-ui'; c.fillStyle = '#e0f2fe'; c.textAlign = 'left';
  const lines = [
    'Giliran berjalan mengikuti URUTAN di bar atas (kecepatan unit).',
    'Saat giliran pasukanmu: klik petak biru untuk bergerak (jalur &',
    'biaya terlihat), lalu klik musuh di petak merah untuk melihat',
    'RAMALAN damage — klik lagi untuk menyerang. Boleh juga serang',
    'dulu baru bergerak. U = urungkan gerak sebelum bertindak.',
    '',
    '★ Kemampuan (tombol / tekan 1): Pusaran, Hujan Panah 3×3,',
    'Hembusan (dorong 2 petak), Benteng, Lompatan melewati air.',
    'Sari menyembuhkan: klik kawan yang terluka dalam jangkauan.',
    '',
    '🌊 PASANG-SURUT: tiap ronde air berubah. Saat "naik", dangkal',
    'berkedip ⚠ — ronde berikutnya banjir jadi laut dalam: yang',
    'masih di sana −4 HP dan terseret. Dorong musuh ke laut: −7 HP!',
    '',
    '🌲 Bakau −20% kena · ⛰ Bukit +2 dmg & panah +1 jangkauan ·',
    'karang menghalangi tembakan. Menang: habisi semua musuh.',
    'Kampanye 3 peta dengan berkah antar peta; kalah = coba lagi.',
    '',
    'Keyboard: WASD/panah kursor · Enter pilih · Tab unit berikut ·',
    '1 kemampuan · Spasi tunggu · U urung · Esc batal · M suara.',
  ];
  lines.forEach((ln, i) => c.fillText(ln, 286, 140 + i * 27));
  c.fillStyle = '#facc15'; c.font = 'bold 18px system-ui'; c.textAlign = 'center';
  c.fillText('Klik / Esc / H untuk kembali', VIEW.w / 2, 622);
}
