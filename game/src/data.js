// Arus — data: terrain, unit classes, the three campaign maps, boons.
// Everything the balance lives in is here; engine.js reads it, render.js draws it.

// Terrain legend for the map strings below:
//   . pasir   open sand/grass, cost 1
//   f bakau   mangrove forest, cost 2, cover: attackers lose 20 hit
//   h bukit   hill, cost 2, high ground: +2 damage, +1 max range for ranged
//   s dangkal shallows, cost 2, footing: -15 hit; floods to deep water at high tide
//   w dalam   deep water, impassable — being pushed in hurts and drags you to shore
//   r karang  reef rock, impassable, blocks line of sight for ranged attacks
//   b jembatan bridge over deep water, cost 1, never floods
export const TERRAIN = {
  '.': { name: 'Pasir', cost: 1, cover: 0 },
  f: { name: 'Bakau', cost: 2, cover: 20 },
  h: { name: 'Bukit', cost: 2, cover: 0, high: true },
  s: { name: 'Dangkal', cost: 2, cover: 0, shallow: true },
  w: { name: 'Laut dalam', cost: Infinity, cover: 0, deep: true },
  r: { name: 'Karang', cost: Infinity, cover: 0, blocksSight: true },
  b: { name: 'Jembatan', cost: 1, cover: 0 },
};

// Tide cycle, one step per full round. At 'pasang' (high) every shallows tile
// is deep water; the round before, shallows flash a warning so nobody is
// caught without a chance to move. Units still standing in the shallows when
// the flood lands take FLOOD_DAMAGE and are dragged to the nearest dry tile.
export const TIDE_CYCLE = ['surut', 'naik', 'pasang', 'turun'];
export const TIDE_LABEL = {
  surut: 'Surut — dangkal aman',
  naik: 'Air naik — dangkal banjir ronde depan!',
  pasang: 'PASANG — dangkal jadi laut dalam',
  turun: 'Air turun — dangkal muncul lagi',
};
export const FLOOD_DAMAGE = 4;
export const DROWN_DAMAGE = 7;

// Unit classes. range is [min, max] in Manhattan tiles. speed sets the
// initiative order shown in the turn bar. ability: {id, name, cd, desc}.
export const CLASSES = {
  pendekar: {
    name: 'Pendekar', glyph: '⚔', hp: 27, move: 4, range: [1, 1], dmg: 8, hit: 92, speed: 7,
    ability: { id: 'pusaran', name: 'Pusaran Keris', cd: 3, desc: 'Serang SEMUA musuh bersebelahan (dmg penuh).' },
    blurb: 'Petarung keris jarak dekat.',
  },
  pemanah: {
    name: 'Pemanah', glyph: '🏹', hp: 18, move: 4, range: [2, 3], dmg: 6, hit: 88, speed: 8,
    ability: { id: 'hujan', name: 'Hujan Panah', cd: 4, desc: 'Hujani area 3×3: 4 dmg ke semua musuh di dalamnya.' },
    blurb: 'Panah jarak 2–3; di bukit jangkauan +1.',
  },
  dukun: {
    name: 'Dukun Angin', glyph: '🌀', hp: 17, move: 4, range: [1, 2], dmg: 4, hit: 90, speed: 6,
    ability: { id: 'hembusan', name: 'Hembusan', cd: 2, desc: 'Dorong musuh 2 petak. Ke laut dalam = tenggelam!' },
    heal: 9,
    blurb: 'Sembuhkan kawan (klik kawan) atau dorong musuh ke laut.',
  },
  perisai: {
    name: 'Perisai', glyph: '🛡', hp: 36, move: 3, range: [1, 1], dmg: 6, hit: 90, speed: 4, armor: 2,
    ability: { id: 'benteng', name: 'Benteng', cd: 3, desc: 'Kawan bersebelahan −3 dmg sampai giliranmu lagi.' },
    blurb: 'Tembok berjalan. Armor −2 dmg masuk.',
  },
  penombak: {
    name: 'Penombak', glyph: '🔱', hp: 23, move: 5, range: [1, 2], dmg: 7, hit: 90, speed: 9,
    ability: { id: 'lompatan', name: 'Lompatan', cd: 3, desc: 'Lompat ke petak kosong ≤3 (lewati air!), lalu boleh menyerang.' },
    blurb: 'Cepat, tombak jarak 1–2.',
  },
  // --- enemy kinds ---
  perompak: {
    name: 'Perompak', glyph: '🗡', hp: 20, move: 4, range: [1, 1], dmg: 6, hit: 88, speed: 6,
    blurb: 'Bajak laut parang.',
  },
  pemanahLiar: {
    name: 'Pemanah Liar', glyph: '🎯', hp: 15, move: 4, range: [2, 3], dmg: 5, hit: 85, speed: 8,
    blurb: 'Suka bukit dan bakau.',
  },
  dukunKabut: {
    name: 'Dukun Kabut', glyph: '🌫', hp: 16, move: 4, range: [1, 2], dmg: 4, hit: 88, speed: 5, heal: 8,
    blurb: 'Menyembuhkan kawan-kawannya.',
  },
  kepiting: {
    name: 'Kepiting Besi', glyph: '🦀', hp: 30, move: 3, range: [1, 1], dmg: 7, hit: 85, speed: 3, armor: 3,
    blurb: 'Cangkang besi: armor −3.',
  },
  raksasa: {
    name: 'Raksasa Karang', glyph: '👹', hp: 62, move: 3, range: [1, 1], dmg: 11, hit: 88, speed: 5, armor: 1, pushResist: true,
    ability: { id: 'gempa', name: 'Hentakan Karang', cd: 3, desc: 'Semua kawan bersebelahan kena 6 dmg.' },
    blurb: 'Penjaga benteng. Tidak bisa didorong.',
  },
};

export const SQUAD = [
  { cls: 'pendekar', name: 'Laras' },
  { cls: 'pemanah', name: 'Bimo' },
  { cls: 'dukun', name: 'Sari' },
  { cls: 'perisai', name: 'Jaka' },
  { cls: 'penombak', name: 'Nila' },
];

// Three campaign maps, 12×9. P = player spawn order (SQUAD), digits = enemy
// spawns listed in `foes`. Objective text is shown on the battle banner.
export const MAPS = [
  {
    id: 'teluk', name: '1 · Teluk Pasir', tideStart: 0,
    objective: 'Kalahkan semua perompak di teluk',
    rows: [
      'ww..ff....ww',
      'w...ff..h..w',
      '..s.....hh..',
      '.ss..rr.....',
      '..s..rr..f..',
      '.....ss..ff.',
      '.h...ss.....',
      '.hh......f..',
      'ww..f....www',
    ],
    spawns: [[1, 3], [1, 5], [0, 4], [2, 4], [1, 2]],
    foes: [
      { cls: 'perompak', x: 9, y: 3 }, { cls: 'perompak', x: 10, y: 5 },
      { cls: 'pemanahLiar', x: 8, y: 2 }, { cls: 'perompak', x: 8, y: 6 },
      { cls: 'dukunKabut', x: 10, y: 4 },
    ],
  },
  {
    id: 'bakau', name: '2 · Hutan Bakau', tideStart: 3,
    objective: 'Dorong mereka ke air pasang — awas dangkal banjir!',
    rows: [
      'wff..ss..ffw',
      'wf...ss...fw',
      '..f..bb..f..',
      '.ss.wwww.ss.',
      '.ss.wwww.ss.',
      '..f..bb..f..',
      'wf...ss...fw',
      'wff..ss..ffw',
      'ww...hh...ww',
    ],
    spawns: [[1, 3], [1, 5], [0, 4], [2, 4], [1, 2]],
    foes: [
      { cls: 'perompak', x: 10, y: 3 }, { cls: 'perompak', x: 10, y: 5 },
      { cls: 'pemanahLiar', x: 9, y: 1 }, { cls: 'pemanahLiar', x: 9, y: 7 },
      { cls: 'kepiting', x: 8, y: 4 }, { cls: 'dukunKabut', x: 11, y: 4 },
      { cls: 'perompak', x: 8, y: 2 },
    ],
  },
  {
    id: 'benteng', name: '3 · Benteng Karang', tideStart: 0,
    objective: 'Tumbangkan Raksasa Karang dan pengawalnya',
    rows: [
      'ww..r..r..ww',
      'w....hh....w',
      '..f..hh..f..',
      '.ss..rr..ss.',
      '..s......s..',
      '.ss..rr..ss.',
      '..f......f..',
      'w...h..h...w',
      'ww..ssss..ww',
    ],
    spawns: [[1, 3], [1, 5], [0, 4], [2, 4], [1, 2]],
    foes: [
      { cls: 'raksasa', x: 9, y: 4 }, { cls: 'kepiting', x: 8, y: 3 },
      { cls: 'kepiting', x: 8, y: 5 }, { cls: 'pemanahLiar', x: 9, y: 1 },
      { cls: 'pemanahLiar', x: 9, y: 7 }, { cls: 'dukunKabut', x: 10, y: 4 },
      { cls: 'perompak', x: 7, y: 2 }, { cls: 'perompak', x: 7, y: 6 },
    ],
  },
];

// Boons offered between campaign maps: pick 1 of 3, squad-wide, they stack.
export const BOONS = [
  { id: 'tajam', name: 'Keris Diasah', desc: 'Semua pasukan +1 damage.', apply: (b) => { b.dmg += 1; } },
  { id: 'kulit', name: 'Kulit Kayu Ulin', desc: 'Semua pasukan +5 HP maks (dan sembuh 5).', apply: (b) => { b.hp += 5; } },
  { id: 'angin', name: 'Angin Buritan', desc: 'Semua pasukan +1 gerak.', apply: (b) => { b.move += 1; } },
  { id: 'mata', name: 'Mata Elang', desc: 'Semua pasukan +6% peluang kena.', apply: (b) => { b.hit += 6; } },
  { id: 'jimat', name: 'Jimat Arus', desc: 'Cooldown kemampuan −1 (min 1).', apply: (b) => { b.cdCut += 1; } },
  { id: 'napas', name: 'Napas Panjang', desc: 'Sari menyembuhkan +5; semua sembuh penuh antar peta.', apply: (b) => { b.heal += 5; b.fullHeal = true; } },
];

export const DIFFICULTIES = {
  santai: { name: 'Santai', foeHp: 0.85, foeDmg: -1, label: 'Musuh lebih lunak' },
  normal: { name: 'Normal', foeHp: 1, foeDmg: 0, label: 'Seimbang' },
  keras: { name: 'Keras', foeHp: 1.2, foeDmg: 1, label: 'Musuh tebal & sakit' },
};
