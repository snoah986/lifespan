# Minigame review, round 1

Each `feat/redo-*` branch was run at 1280×720 with random keys, no keys, and Enter pressed over and over, then compared
with `docs/MINIGAME_REBUILDS.md`. The bar is 7 out of 10 for both fit and fun. Interrogation, Trial and Driving were run
with random keys only, because their branches barely change the old games.

**Merged:** the shared kit and Boxing. **Everything else goes back.** Boxing is the standard: a full scene, two people
who react the moment you press, a crowd, warnings you can read, and mashing scores 0.00. Open it before you start.

| Game | Branch | Fit | Fun | Verdict |
|---|---|---|---|---|
| Boxing | `feat/redo-boxing` | 9 | 8 | Merged |
| Track and field | `feat/redo-athletics` | 4 | 3 | Redo |
| The Rush | `feat/redo-rush` | 5 | 3 | Right idea, unfinished |
| The Break-In | `feat/redo-breakin` | 4 | 3 | Right idea, unfinished, checks fail |
| The Floor | `feat/redo-market` | 5 | 4 | Right idea, unfinished |
| The Table | `feat/redo-negotiation` | 4 | 2 | Redo |
| The Show | `feat/redo-show` | 2 | 2 | Not built: still the old button panel |
| The Run | `feat/redo-driving` | 2 | 3 | Not built: still the old street map with a new car icon |
| The Room | `feat/redo-interrogation` | 3 | 2 | Not built: two faces added to the old screen |
| The Trial | `feat/redo-trial` | 3 | 2 | Not built: still the old panels |
| Team play | none | – | – | No branch pushed; the kit's stand-in is live |

## What to change

**Track and field.** Random keys score 0.50 (limit 0.35). You stand still in jeans at the left while the rival runs on
the spot. Build a running lane with the camera following you, athletes in kit, rivals beside you who pull ahead or drop
back, and left/right strides that move your legs. A race with 8% of the distance covered cannot score 0.50 or finish
fourth. Jumps and throws need their own run-up, not the sprint screen.

**The Rush.** The room is a dark checkerboard with three labelled boxes and people about 25 pixels wide. Make the people
three times bigger, draw a real counter, tables, kitchen and till for the skin and year, show each customer's order as a
picture over their head, and show what you are carrying. The till must be a thing, not the word "Till".

**The Break-In.** An empty green floor with yellow diamonds. There are no walls, doors, cover, light or guard sight cones,
so there is no sneaking. Use the kit's top-down walls, doors and cones. Remove the five label boxes and the side panel.
Loot must look like loot. Type checks fail: `shared/contextTags.test.ts` needs `heistTagLine`, and `shared/hud.test.ts`
needs `rightStart`. Put back the tests for the prison escape, or replace them with tests for the new one.

**The Floor.** The wave idea works, but it sits in a small box with empty screen either side, and there are no people.
Fill the screen with the line, put a small you on it, and draw the crowd whose lean warns you. Do not print the answer
("SPIKE DROP", "CLIFF"). `returnPct` reached −91; it must stay between −50 and +50. Two headings overlap at the top left.

**The Table.** Pressing Enter once ends it in a second with 0.65. The other person must refuse early offers and there must
be three acts. Neither person is drawn: use the kit's busts, with a face that changes. Their limit is printed as "they
walk"; the player has to work it out from how they behave.

**The Show, The Run, The Room, The Trial.** Start again from sections 7, 4, 9 and 10. Changing art on the old screen does
not count. The Show needs a performer on a stage with a crowd that moves. The Run is steering a car on a road, not picking
junctions. The Room and The Trial need speech, faces and catching a lie, not bars and a row of buttons. The Trial still shows
`CASE-2005-1LPTS05 · suspect_1lpts05`, and in both The Room and The Trial random keys score far too well (0.78 and 0.65).

**Team play.** Build section 8c on `feat/redo-team`.

## Before pushing again

1. Cover every word in a screenshot. If you cannot tell what is happening, it is not ready.
2. Run idle, one-button and random-key bots; all three must stay under 0.35. Random keys were not in the old test list.
3. Branch from the latest `main`, stay in your own folder, and run `npm run typecheck`, `npm test` and
   `npm run validate:content`.
