# NEON APEX — Harbor Loop GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/smrfkeenam-hue/makefun-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/smrfkeenam-hue/makefun-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Competition: https://make.fun/bounty/best-racing-game-20261202-2000

A complete top-down racing game at dusk on the Harbor Loop: eight cars,
three laps, a chequered start/finish under the NEON APEX gantry, and a
field that stays close to the flag.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No network, no build step, no assets to download.

- **W A S D / arrow keys** — drive
- **SPACE** — handbrake: break traction, drift, charge nitro
- **SHIFT** — spend nitro on a boost
- **Hold mouse** — steer toward the pointer
- **R** — restart · **M** — mute

Brake early for the Lighthouse Hairpin, thread the Esses, ride the kerbs
(gravel is slow, the barrier scrapes), and hit the green boost pads on
the fast line. The HUD keeps lap, position, race order, timing, a
speedometer with nitro meter, and a full-track minimap with named
corners off the road.

## How it works

Plain static files, split by job:

- `game/src/track.js` — the Harbor Loop spline, kerbs, boost pads, corners
- `game/src/cars.js` — drift physics, AI rivals who brake for corners and
  defend their line, gentle rubber-banding, body contact
- `game/src/render.js` — dusk harbour world, liveried cars, particles, HUD
- `game/src/audio.js` — procedural engine, beeps and jingles (no files)
- `game/src/main.js` — race state, countdown, laps, standings, input

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to the output directory and writes `dossier.json` with
`buildDossier` from `vendor/makefun-game.ts`, unchanged from the kit.
Screenshots are real renders staged deterministically with
`?shot=start|play|drift|finish`.
