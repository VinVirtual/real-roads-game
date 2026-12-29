<p align="center"><a href="examples/lisbon/late-letters.mp4"><img src="examples/lisbon/preview.webp" width="640" height="360" alt="Late Letters: a red panda courier rides a teal scooter down a real Lisbon street, past pastel houses, picking up letters"></a></p>

# real-roads-game

[![test](https://github.com/VinVirtual/real-roads-game/actions/workflows/test.yml/badge.svg)](https://github.com/VinVirtual/real-roads-game/actions/workflows/test.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Name some real streets. Get a browser game you can ride on them.

real-roads-game reads streets from OpenStreetMap, joins them into one smooth road, and puts **Late Letters** on it: an original three.js game about a red panda who delivers overdue post by scooter. Letters lie along the road, and each new real street is a delivery. The result is one HTML file that needs no network.

It is a [Claude Code](https://claude.com/claude-code) skill (`SKILL.md` tells the assistant how to use it), and it works by hand from the command line.

**Example:** 1.33 km of central Lisbon, from Rua da Prata to Rua de São Tomé. [Video](examples/lisbon/late-letters.mp4) (a scripted player, no sound), [playable page](examples/lisbon/index.html) (download it and open it), [track file](examples/lisbon/track.json).

<p><img src="examples/lisbon/still-title.jpg" width="300" height="169" alt="The start screen: the courier looks back over the shoulder on Rua da Prata"> <img src="examples/lisbon/still-ride.jpg" width="300" height="169" alt="Letters fly to a red letter box as the courier turns into Rua da Conceição"> <img src="examples/lisbon/still-evening.jpg" width="300" height="169" alt="The same streets in the evening, with lit windows"></p>

## What you get

- **A route from street names**, in order. It handles roads split into many pieces, small mapping gaps, dual carriageways, two streets with the same name, and a street driven twice. Waypoints work too, and so do saved Overpass or GeoJSON files.
- **A smooth line with a promise.** It never leaves the mapped road by more than the distance you set (4 m by default). In the example the largest distance is 3.79 m and the tightest bend has a 12 m radius.
- **A compact track file** (47 KB for the example): centreline, width, heading, curvature, street sections, side streets, tram rails, trees and 532 building outlines.
- **A game**: three lanes, hop and tuck, obstacles, letters and parcels, a rising speed, street plates over the road and on screen, a map of the real route, score, pause and restart. Keyboard, swipe and buttons. Three times of day. Reduced motion. Sound off until you ask for it.
- **Rounds you can always finish.** A solver drives every round with the game's own movement code before you see it.
- **Same seed, same inputs, same run**, checked between Chrome and Node.
- **The credit "© OpenStreetMap contributors"** on screen in every state.

## Install

```bash
git clone https://github.com/VinVirtual/real-roads-game ~/.claude/skills/real-roads-game
~/.claude/skills/real-roads-game/check_env.sh
```

Node 22 or newer is enough to make tracks and pages. There is nothing else to install unless you change the game itself (`npm install`, then `npm run build`).

## Quick start

With the sample in this repository, so without any network:

```bash
cd ~/.claude/skills/real-roads-game
node cli/main.mjs track examples/lisbon/lisbon.osm.json --title Lisbon --out out/track.json \
  --streets "Rua da Conceição; Rua de Santo António da Sé; Largo da Sé; Rua Augusto Rosa"
node cli/main.mjs check out/track.json
node cli/main.mjs page out/track.json --out out/index.html
```

With your own streets:

```bash
node cli/main.mjs fetch --bbox SOUTH,WEST,NORTH,EAST --out map.json   # one request, then cached
node cli/main.mjs streets map.json                                    # what the streets are called
node cli/main.mjs track map.json --streets "First St; Second St" --title "My town" --out track.json
node cli/main.mjs page track.json --out index.html
```

The public map server is shared by everyone. `fetch` asks once for at most 6 km², keeps the answer in `.cache/`, and does not retry by itself.

## How it works

1. **Read**: roads, buildings, tram lines and trees come out of the map file. Everything else is dropped, contributor names included.
2. **Join**: a shortest-path search walks the streets in your order. If it cannot, it names the street that is in the way.
3. **Smooth**: the line bends like a thin steel strip held to the road by springs, which tighten wherever it strays too far. A bend that stays too tight is refused, with its place.
4. **Dress**: walls that stand in the game road are moved back, and the report says how many and how far. Street sections, side streets and rails are measured along the line.
5. **Fill**: a seeded generator lays out obstacles and letters. The solver proves the round, or removes the row that blocks it.
6. **Play**: the simulation runs at a fixed 60 steps a second, apart from the drawing. Textures, houses, vehicles and the courier are made by code.

More: [track file](references/track-format.md), [using the runtime in your site](references/runtime.md), [game rules](references/game-design.md).

## Measured

One scripted round of the Lisbon example in Chrome on Linux, at six places along the road, shadow pass included (`npm run test:browser`):

| | Desktop, 1440 x 900 | Phone size, 390 x 844 at 2x | Budget (desktop / phone) |
|---|---|---|---|
| Draw calls, most | 204 | 142 | 350 / 260 |
| Triangles, most | 750,000 | 625,000 | 1,100,000 / 650,000 |
| Main-thread CPU per frame, highest median of 5 | 2.5 ms | 2.2 ms | 8 / 4 ms |
| Main-thread CPU, single worst frame | 79.5 ms | 76.4 ms | no limit set |

- **Frame rate on a real graphics chip was not measured.** The test machine drew in software, at seconds per frame, so these numbers cover only the work given to the chip and the processor time.
- The phone figures come from a phone-sized window on a desktop processor. In an earlier run with Chrome's processor slowed four times, a frame took up to 26 ms, about 4 ms of it from the measuring. So a slow phone may not hold 60 frames a second. The game lowers its sharpness by itself when frames are late.
- The worst frames came right after the test jumped 13 seconds ahead. Whether normal play has such a hitch was not checked.

Sizes: the page is 0.8 MB with the game, fonts and track inside. The player script is 635 KB, uncompressed.

## Limits

- **The world is flat.** The map data has no ground heights, so Lisbon's hills are missing. Bridges and tunnels are flat too.
- **Decoration is invented.** Outlines, street names, side streets, rails and trees marked on the map are real. Colours, windows, shops, awnings, lamps, bunting and the far skyline are not. Where the map has no height, houses get three to five floors.
- **Streets are widened to 6 m** or more, so three lanes fit. In the example 47 buildings were moved back, by 3.5 m at most, and 3 were left out because the smoothed line runs through them, two small churches among them.
- Landmarks are plain houses with the right outline. Lisbon's cathedral looks like a large house here.
- It needs WebGL 2. It was tested in Chrome on Linux only, with a software renderer. Real phones, Safari and Firefox were not tested.
- Obstacles stand still. There is no traffic, no multiplayer and no saved high score.
- The solver proves that a way through exists, not that it is easy.
- It is a game, not a route planner. It ignores turn restrictions and drives one-way streets backwards if you ask for that order.

## Tests

```bash
npm install
npm test               # 68 tests, no browser and no network
npm run test:browser   # 6 tests in Chrome: controls, credit, overflow, same run as Node, reduced motion, budgets
```

`npm test` covers joining, gaps, dual carriageways, repeated names, smoothing distance, arc length, bend limits, collisions, 120 random rounds driven without a bump, replays, hostile street names and broken files.

## Licence

The code is MIT, see [LICENSE](LICENSE).

**Map data is separate.** The sample extract, the track file and the track inside the example page come from OpenStreetMap: © OpenStreetMap contributors, [Open Database License 1.0](https://www.openstreetmap.org/copyright). In practice, for a game you publish:

- Keep the credit visible, with its link. The game shows it for you.
- A track file is a database made from OpenStreetMap, so share it under the ODbL as well. Publishing `track.json` next to the game does that.
- Pictures and videos of the game need the credit, not the ODbL.

This is a summary, not legal advice. Fonts and three.js are listed in [ASSETS.md](ASSETS.md).
