# Arus — tidal tactics of the thousand isles

[![Arus](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

[![Rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gokonk-7/tactics-game-20261213/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

[![Reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gokonk-7/tactics-game-20261213/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Five pendekar — Laras the keris blade, Bimo the archer, Sari the wind
dukun, Jaka the shield-bearer, Nila the spear-leaper — fight pirates on a
12×9 island grid where **the tide is a weapon**. Every round the water
cycles *surut → naik → pasang → turun*: at high tide the shallows flood
into deep water, campers take damage and are dragged ashore, and Sari's
**Hembusan** pushes enemies two tiles — into the deep for drowning damage.
Rebut bukit (hill: +2 damage, +1 archer range) and bakau (mangrove:
−20% to be hit), mind the reef that blocks arrows, and never end your
turn standing in the shallows when the ⚠ is flashing.

## Play

- **Turn order** runs across the top bar — speed decides who acts first,
  friend and foe interleaved
- **Blue tiles** = movement (hover shows the path and its terrain cost),
  **red tiles** = attack range, **gold tiles** = ability targets
- Click an enemy to open the **damage forecast** — damage, hit %, crit,
  every terrain/armor/guard modifier named, and the counterattack you
  will eat — then click again to commit. Misses tell you why
- **Abilities** (button or `1`): Pusaran Keris (hit all adjacent), Hujan
  Panah (3×3 arrow rain), Hembusan (push 2 — drown them), Benteng
  (guard aura), Lompatan (leap over water, then attack). Sari heals by
  clicking a wounded ally
- **Campaign**: 3 maps — Teluk Pasir, Hutan Bakau, Benteng Karang and
  its Raksasa Karang boss — with a 1-of-3 boon draft between maps, plus
  a procedural **Skirmish Acak** and three difficulties
- Enemy AI scores every tile for cover, high ground, focus fire, kills,
  healing — and a healthy fear of standing where Sari can push it in
- **WASD/arrows + Enter**, `Tab` inspect, `Space` wait, `U` undo move,
  `Esc` cancel, `H` help, `M` sound

Sound is procedural WebAudio (gamelan-ish plucks, splashes, gongs) and
every tile and unit is painted on canvas — no image or audio files.

## Run

```sh
node serve.ts        # then open http://localhost:8080
```

Static files only, no network requests: `game/index.html` plus ES modules
in `game/src/` (`data.js` terrain/classes/maps/boons, `engine.js` battle
state, pathfinding, forecast maths, tide, enemy AI, `render.js` canvas
art and panels, `audio.js` procedural sound, `main.js` screens, input,
animation and the deterministic `?shot=battle|ability|boss|boon&seed=N`
screenshot staging; `?test=1` runs the logic checks).

Hand in the entry with `node main.ts` (Node 22), which copies `game/` and
`screenshots/` to the output directory and writes `dossier.json`.

---

Built for [make.fun](https://make.fun/?ref=sqj6a0rx) — join with my referral: https://make.fun/?ref=sqj6a0rx
