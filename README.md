[![Make the best survival game](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![Rank](https://make.fun/badge/best-survival-game-20261130-2200/xuqian193/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![Reward](https://make.fun/badge/best-survival-game-20261130-2200/xuqian193/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# Emberfall — Last Light

A lone forager named Ash is stranded on a forested island. Survive three
nights and reach dawn of Day 4 with a campfire and a shelter built — then
the rescue boat comes for you.

## How to play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and open
http://localhost:8080). No network requests at all: every file the game
loads sits under `game/`, and all art is drawn on canvas, all sounds
synthesised with WebAudio.

| Key | Action |
| --- | --- |
| WASD / arrows | Move (or click a spot to walk there) |
| E (hold) | Gather from a nearby tree, rock, berry bush or grass tuft |
| Click / Space | Swing your axe — fights wolves, also harvests a nearby node |
| F | Eat a berry (+26 food, +6 health) |
| B, then 1 / 2 / 3 | Build menu: campfire, shelter, wooden spikes (near camp) |
| Z | Sleep in your shelter at night: heal +30, skip to dawn |
| P | Pause |
| M | Mute |
| R | Restart after the end |

## The systems

- **Day and night.** A day is 150 seconds of daylight, a night 75. Dawn,
  day, dusk and night each look and play differently; the HUD shows the day,
  the clock and a day/night dial.
- **Health, hunger, cold.** Hunger drains all day; at zero food your health
  drains. At night you freeze away from a lit fire — a campfire warms
  everything within 240 px and wolves will not come within 200 px of one.
- **Gathering and building.** Trees give wood, rocks stone, bushes berries,
  grass fiber. A campfire costs 5 wood and 3 stone, a shelter 8 wood and
  4 fiber, spikes 4 wood and 2 stone. Spikes wound wolves that blunder
  into them.
- **Wolves.** Two come the first night, one more each night after. They
  stalk, then lunge, and bite for 9 damage. Your axe reaches 92 px and two
  hits kill a wolf — but a hit wolf flees, so the follow-up has to land
  while you chase. Standing by a lit fire, you cannot be bitten at all.
- **Winning and losing.** Reach dawn of Day 4 with a campfire and a shelter
  and you are rescued. Reach zero health and the island keeps you.

The HUD always states the next useful goal: when the campfire stockpile is
already met it says so and tells you to press B, never "gather zero more".

## Screenshots

All four are real renders of the game's own code, taken with `node shoot.mjs`
(CDP + headless Chrome), 1280×720 each:

1. `screenshots/1-start.jpg` — the title screen over the live island, Ash
   standing at the right.
2. `screenshots/2-play.jpg` — day 1 morning, Ash gathering by a tree, HUD
   with health, hunger, clock, objective and inventory.
3. `screenshots/3-night.jpg` — night, the campfire lit with its halo, Ash
   mid-swing, wolves closing in, the red warning line on screen.
4. `screenshots/4-end.jpg` — the win screen: rescued at dawn, 3 days
   survived, 46 resources gathered, 1 wolf driven off, 2 buildings raised,
   6 berries eaten.

## Files

Sizes are exact, measured with `wc -c` after the final edit.

| File | Bytes | What it is |
| --- | --- | --- |
| `game/index.html` | 803 | Page: full-screen canvas, one module script |
| `game/src/config.js` | 2210 | Every tuning number in one place |
| `game/src/random.js` | 585 | Seeded random generator (mulberry32) |
| `game/src/sim.js` | 19599 | The simulation: world, gathering, building, wolves, time, cold, win/death |
| `game/src/render.js` | 30481 | All canvas drawing: world, HUD, title, help, pause, end screens |
| `game/src/input.js` | 2063 | Keyboard and mouse state |
| `game/src/audio.js` | 5419 | Synthesised WebAudio sounds and mute |
| `game/src/main.js` | 7655 | Game loop and screen state machine |
| `game/src/shots.js` | 9224 | Deterministic staged frames for the screenshots |
| `shots.json` | 206 | The four shot names and query strings (seed 7) |
| `shoot.mjs` | 3712 | Screenshot driver (CDP + headless Chrome) |
| `tests/survival.test.mjs` | 9860 | 27 unit tests for the simulation |
| `tests/smoke.mjs` | 10159 | Headless-Chrome smoke test + live play-through |
| `main.ts` | 1453 | Hand-in program: copies game/ and screenshots/, writes dossier.json |
| `serve.ts` | 1355 | Tiny static server for local play-testing |
| `vendor/makefun-game.ts` | 56282 | Kit's dossier library, copied unchanged |
| `LICENSE` | 1095 | MIT license |
| `.gitignore` | 35 | Excludes local output and node modules |
| `screenshots/1-start.jpg` | 65965 | Title screen |
| `screenshots/2-play.jpg` | 58138 | Daytime gathering |
| `screenshots/3-night.jpg` | 65467 | Night, fire, wolves |
| `screenshots/4-end.jpg` | 50710 | Win screen |
| `README.md` | 5600 | This file |

## Checks run

- `node --test tests/survival.test.mjs` — 27/27 pass.
- `node tests/smoke.mjs` — zero console errors across the title page, all
  four staged pages, and a live play-through (start, move, gather wood,
  gather and eat berries, gather stone, open the build menu, build a
  campfire, pause and resume).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` run twice into two directories:
  both exit 0 and the dossiers are byte-identical
  (sha256 `9449fa486833f497979dbed97a9f2094b5940ef3dc1f89d851f1b94e2e880c89`).
