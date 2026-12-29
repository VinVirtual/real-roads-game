# The runtime

## createGame(element, options)

| Option | Default | Meaning |
|---|---|---|
| `track` | required | parsed track file |
| `seed` | `1` | number or text; the same seed gives the same obstacles |
| `title` | `"Late Letters"` | start screen |
| `quality` | by device | `"high"` or `"low"` (shadow size, view distance, pixel ratio) |
| `reducedMotion` | system setting | no camera shake, tilt, widening view, streaks, drifting paper or bobbing |
| `buttons` | on touch screens | `true` always shows the four buttons, `false` never |
| `sounds` | none | `(event) => {}`; adds a sound button, which starts off |
| `onEvent` | none | `(event, game) => {}` for every event |
| `scripted` | `false` | the solver plays |
| `manual` | `false` | no loop of its own; call `advance(seconds)` yourself, for films and tests |
| `maxPixelRatio` | none | upper limit for sharpness |

It returns `{ game, track, stage, mode, advance, start, pause, resume, restart(seed), dispose }`. Call `dispose()` when you remove the element. The page pauses by itself when its tab is hidden.

Events: `left`, `right`, `hop`, `tuck`, `land`, `letter`, `parcel`, `stamp`, `street` (`name`, `letters`, `points`, `streak`), `round`, `bump` (`lost`), `over`.

Sound is a hook, off by default. `src/ui/blips.js` has a small synthesised set: `createGame(el, { track, sounds: makeBlips() })`. It stays silent until the player presses the sound button.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Change lane | left and right arrows, A, D | swipe sideways or buttons |
| Hop | up arrow, W, Space | swipe up or button |
| Tuck, or drop fast from the air | down arrow, S | swipe down or button |
| Pause | P, Escape | pause button |
| Restart | R | on the pause and end screens |

## Page address options

`index.html?seed=21`, `?scripted`, `?calm` (reduced motion), `?buttons`, `?quality=low`, `?manual`.

## Only the simulation

`src/sim/` and `src/core/` have no dependencies and run in Node:

```js
import { Game } from 'real-roads-game/sim';
import { decodeTrack } from 'real-roads-game/track';
const game = new Game(decodeTrack(json), { seed: 7 });
game.press('left');
game.step(); // 1/60 s
```

`game.log` holds every input with its step number. `replay(track, seed, log, steps)` gives the same end state, and `game.fingerprint()` compares two states. The simulation uses only addition, multiplication, division and comparison on numbers from the track file, so different browsers agree. `npm run test:browser` checks Chrome against Node.
