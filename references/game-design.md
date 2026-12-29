# Late Letters: how it plays

Tavi, a red panda, has a bag of late post and a scooter. Letters lie along the road. Reaching the next real street delivers what is in the bag. So the map sets the rhythm: long streets mean a full bag and more to lose, short ones pay out quickly.

- **Score**: one point per metre, plus 10 per letter delivered, times the streak. The streak grows by one at every street where you deliver something, up to 5.
- **Bump**: the bag is lost, the streak falls to 1, one of three seals breaks, and you slow down for a moment. You cannot be hit again for 1.6 s. The third bump ends the ride.
- **Pickups**: letter (1), parcel (5 letters, placed off the easy line), golden stamp (mends one seal).
- **Obstacles**: van, fruit stall and roadworks (go round), crates and barrier (hop), washing line (tuck).
- **Rounds**: at the end of the route a new round starts at the first street, with new obstacles and later light: afternoon, sunset, blue hour.
- **Speed**: 13 m/s at the start, rising ever more slowly towards 25 m/s.

## Why a round can always be passed

1. Every row leaves at least one lane that is not blocked.
2. Rows are 1.15 to 2.1 seconds apart at the speed you have there. A hop takes 0.66 s and a double lane change 0.4 s.
3. No row stands where the road bends tighter than a 20 m radius, or near the start and the finish.
4. Then a solver drives the round with the game's own movement code. It may decide only every 0.2 s, and its rider is 12 cm larger on every side. If it finds no way, the blocking row is removed and the round is checked again. A round is never handed out unchecked.
5. The tests replay the solver's line in the real game (120 rounds, no bump) and also start it from every free lane behind a row, at full and at 60% speed.

This proves that a way through exists. It does not prove that a tired person will find it.
