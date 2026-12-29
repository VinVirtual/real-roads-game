---
name: real-roads-game
description: Turn real streets from OpenStreetMap into a playable browser game track, and run an original three.js driving game on it. A command line tool takes street names, waypoints or a saved Overpass or GeoJSON file, joins the road pieces into one continuous route, smooths it within a stated distance of the real road, and writes a compact track file with centreline, width, heading, curvature, street names, side streets, tram rails, trees and building outlines. The game adds three lanes, obstacles that are proven passable, pickups, street name plates, a minimap, score, pause, keyboard, swipe and buttons, and makes one HTML file that needs no network. Use when the user wants a game, endless runner, driving or delivery game set on real roads or in their own city or street, a playable map, a route from OpenStreetMap as a smooth path or spline, road centreline or curvature data for a web game, or a check that random obstacles can always be passed.
---

# real-roads-game

Real streets in, a playable game out. `$S` below is this skill's folder. Every command is `node $S/cli/main.mjs <command>`, and `--help` lists them.

## Before you start

- Run `$S/check_env.sh`. Making a track and a page needs only Node 22. Changing the game's code also needs `npm install` in `$S`.
- Agree on the city and an ordered list of streets with the user. A good first route is 0.8 to 2 km, with at least two turns and five or more named streets, because letters are delivered at each new street.
- Work in the user's own project folder, not in `$S`.

## Workflow

1. **Get the map, once.** Pick the smallest box that holds the route (south,west,north,east, 6 km² at most):
   `node $S/cli/main.mjs fetch --bbox 38.7080,-9.1412,38.7162,-9.1262 --out map.json`
   It sends one request to a public server and saves the answer in `.cache/`. The same box is never asked for twice unless you pass `--refresh`. If the server is busy, wait some minutes. Do not loop. A file the user already has (Overpass JSON or GeoJSON) works in its place.
2. **See what the streets are called.** `node $S/cli/main.mjs streets map.json` lists drivable names with their length. Use these spellings. Accents and case do not matter.
3. **Build the track.**
   `node $S/cli/main.mjs track map.json --streets "Rua da Prata; Rua da Conceição; Largo da Sé" --title Lisbon --out track.json --crop route.osm.json`
   Read the report it prints: largest distance from the mapped road, tightest bend, buildings moved or left out. Tell the user these numbers. `--crop` saves a small extract of just this route, safe to commit.
4. **Check the rounds.** `node $S/cli/main.mjs check track.json --rounds 5` proves each round can be driven without a bump.
5. **Make the page.** `node $S/cli/main.mjs page track.json --out index.html` writes one file of about 0.8 MB that opens from disk or any web host.
6. **Look at it.** Open the page in a browser, or take screenshots, and ride past every bend. Check that no building stands in the road and that the street plates are right. `index.html?scripted` lets the solver play.

## When the track command refuses

| Message | What to do |
|---|---|
| `"X" is not a drivable street` | Use one of the close names it offers. Stairs, footpaths and cycleways are not roads here |
| `needs more than 80 m on streets you did not list` | Add the street it names to the list, or raise `--max-off-route` |
| `do not connect`, `No connected road` | The box is too small, the order is wrong, or two pieces are mapped apart: try `--join-gap 6` |
| `The bend at N m has a radius of ...` | Raise `--max-deviation` a little (4 to 6), or pick another turn |
| Starts at the wrong end of a long street | Give `--start lat,lon` and, if needed, `--end lat,lon` |

`--waypoints "lat,lon; lat,lon; ..."` replaces `--streets` when names are missing or repeated too often.

## Put the game in an existing site

```js
import { createGame } from 'real-roads-game';       // or a relative path to src/index.js
import 'real-roads-game/style.css';
const game = createGame(document.querySelector('#game'), { track, seed: 7, title: 'Late Letters' });
```

three.js is a peer dependency (0.170 or newer). The element needs a size. Options, methods, events and the sound hook are in [references/runtime.md](references/runtime.md). The track file is described in [references/track-format.md](references/track-format.md). Rules, scoring and how to change them are in [references/game-design.md](references/game-design.md).

## Changing the game

- All play numbers are in `src/sim/rules.js`; obstacle sizes and row shapes are in `src/sim/course.js`. After any change run `npm test`: it drives 120 random rounds and fails if one cannot be passed.
- Looks are in `src/view/`. Keep looks and rules apart: nothing in `src/view/` or `src/ui/` may change the simulation.
- After changing anything in `src/`, run `npm run build`, then make the page again. Pages use the built `dist/player.js`.
- If you change the shape of an obstacle, change its size in `PROPS` too. A test compares the two.
- Keep new characters, names and art original. Do not copy an existing game.

## Rules that do not bend

- **Credit.** "© OpenStreetMap contributors" must stay visible in the game, in videos and on pictures. The runtime always shows it. Do not hide it with CSS.
- **Licence.** The track file is made from OpenStreetMap data, so it is under the ODbL. If the user publishes the game, they must also offer the track file under that licence. The code is MIT.
- **Names are untrusted text.** Anyone can edit the map. Use `textContent` or canvas text, never HTML.
- **One small request.** Never fetch from the public server in a loop, in tests or from the game page.

## Say this plainly to the user

- The ground is flat. OpenStreetMap has no road heights here, so hills are missing.
- House colours, windows, shops, lamps and trees along the way are invented decoration. The outlines, the street names and the route are real. Unmapped heights are guessed at three to five floors.
- Roads are at least 6 m wide so that three lanes fit. Houses closer than that are moved back, and the report says how many and how far.
- It is a game, not a way to find a route.
