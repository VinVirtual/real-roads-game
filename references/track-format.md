# The track file

JSON, version 1. World axes: x is east, z is south, y is up, in metres. The origin is `origin` (latitude, longitude). Read it with `decodeTrack(json)` from `src/core/track.js`, which checks every field and throws `TrackError` on anything odd, then use `sampleTrack(track, s)`.

| Field | Meaning |
|---|---|
| `format`, `version` | `"real-roads-track"`, `1` |
| `title`, `credit`, `licence` | name for the start screen, the OpenStreetMap credit, `"ODbL-1.0"` |
| `origin` | `[lat, lon]` of x = 0, z = 0 |
| `step`, `length` | metres of road between samples (about 2), metres in total |
| `x`, `z` | centreline in whole centimetres, each value the difference from the one before |
| `heading` | milliradians, 0 = north, clockwise, unwrapped (it may pass 2π) |
| `curvature` | 1/10000 per metre, positive = bend to the right |
| `width` | road width in decimetres |
| `streets` | `[{ name, from, to }]`, in metres along the road, without gaps |
| `junctions` | real side streets: `s`, `x`, `z`, `heading`, `width`, `side` (-1 left, 1 right), `name` |
| `rails` | `[[from, to]]` where a mapped tram line follows the road |
| `trees` | `[[x, z]]`, mapped trees only |
| `buildings` | `[{ h, p }]`: height in metres, outline as decimetre differences `x, z, dx, dz, ...` |
| `report` | what the builder measured: `maxDeviation`, `deviationLimit`, `minRadius`, `minRadiusAt`, `gapsJoined`, `buildingsMoved`, `largestMove`, `buildingsDropped` |

## How the line is made

1. **Graph.** Every pair of neighbouring map points on a drivable way is an edge. A road end within `--join-gap` metres of another road gets a short link, counted in `gapsJoined`.
2. **Route.** A shortest-path search walks the streets in the order you gave. A metre on a street you did not list costs four times as much, and driving against a one-way street costs 1.3 times, which picks the right side of a dual carriageway. Turns sharper than 115 degrees cost 80 m extra and near U-turns 400 m, so the route goes round a block rather than into a stub and back. Of two streets with the same name, the one nearer the next street wins. Without `--start` and `--end` the route runs from the far end of the first street to the far end of the last.
3. **Smoothing.** The line bends like a thin steel strip held to the road by springs. The springs tighten only where the strip strays past `--max-deviation`. The distance is measured from every point of the result to the mapped line.
4. **Bends.** If the tightest bend is still under `--min-radius`, the command stops and names the place.
5. **Houses.** Outlines within 60 m are kept and simplified. A wall closer to the centreline than half the road plus 1.7 m is moved back. A building the line passes through, or that would fold, is left out and counted.

Not read: heights of the ground, bridges and tunnels (the route stays flat), building courtyards, and turn restrictions.
