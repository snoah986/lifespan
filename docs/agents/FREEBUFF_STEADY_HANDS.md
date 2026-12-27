# Freebuff: three new job games

Carpenter, hairdresser and vet have no game. You build one for each. They share one folder and one outer shell, but **each plays
differently**. Do them in order. Finish, test and push one before you start the next. Do not tidy or improve anything else.

**You may change only these:**

| File | What you do |
|---|---|
| `src/minigames/precision_timing/` | New folder. Everything you build goes here |
| `src/minigames/harness/catalog.ts` | Add one entry at the end of `HARNESS_GAMES` |
| `src/minigames/harness/standardList.ts` | Add one line per job to `GAMES_UNDER_TEST`, and one to `STILL_FAILING` which is always `[]` |
| `src/minigames/harness/contract.test.ts` | Change `toHaveLength(14)` to `toHaveLength(15)`. Nothing else |

The jobs already ask for this game. As soon as your folder has `index.ts` and `game.ts`, it appears in the real game.

## Start

```bash
git fetch origin
git checkout -b feat/steady-hands origin/claude/pensive-ptolemy-tp1kae
npm ci
npx vitest run src/minigames/harness
npm run minigames -- boxing
```

The first test must pass and boxing must say `13 of 13` before you change anything. If not, **stop and report it**.
Never delete or undo work you did not make.

## Read these first, in this order

1. `docs/MINIGAME_STANDARD.md`: the 13 checks. All 13 must pass.
2. `src/minigames/kit/index.ts`: ready-made parts for the loop, buttons, people, sound, sparks and prompts. **Use them. Do not write your own.**
3. `src/minigames/athletic_match/game.ts`: the outer shell. Copy its shape.
4. `src/minigames/athletic_match/scenes/contract.ts` and `scenes/boxing/`: how one scene is split into `logic.ts` (rules, no drawing) and `draw.ts` (drawing, no rules).

## The shape of the folder

```
precision_timing/
  index.ts          the module. id and archetype are both 'precision_timing'
  game.ts           the shell: canvas, loop, buttons, sound, ending. Copied in shape from athletic_match/game.ts
  scene.ts          the scene interface: create, step, draw, result, warnings, desired
  skins.ts          picks the scene from input.skin.id: starts with 'hairdresser' or 'vet', otherwise carpenter
  autoResolve.ts    uses autoResolveScore and capAutoResolve from ../types
  carpenter/logic.ts   carpenter/draw.ts   carpenter/logic.test.ts
  hairdresser/ ...     vet/ ...
  preview.html  preview.ts     copied in shape from athletic_match
```

`input.skin.id` can be just `carpenter`, or `carpenter_1950s`. The year always comes from `input.year`, never from the name.

`debugSnapshot()` must return `score`, `metrics`, `warnings` and `desired`:
- `warnings`: every warning shown **so far**, `{ id, atMs, action }`, where `action` is the right button. Keep old ones in the list.
- `desired`: the direction a sensible person would hold now, such as `{ up: true }`, or `{}`.

Only list something the player can see on the screen.

## Rules for all three

- **Score starts at 0 and is earned.** Score = good work done ÷ all the work there was, minus mistakes, kept between 0 and 1.
- Doing nothing scores under 0.35. Pressing one button for ever scores under 0.35. Mashing scores under 0.35.
- A press when there is no warning is a mistake and costs 0.03.
- The game lasts exactly `input.targetDurationSec`. It never ends early. Then hold the last picture for 1.5 seconds and finish.
- Give at least 500 ms to answer a warning at difficulty 1, and 900 ms at difficulty 0.
- Every press makes something visible move within 170 ms, right or wrong.
- Something is always moving, even before the first press: dust, breathing, a clock, a passer-by at the window.
- At most 30 words on the screen. One prompt line at the top for the first 6 seconds, then it fades.
- 1955 and 2020 must look different: clothes, tools, lamps, wall colours. Use `pickPalette(year, city)` and `lookFor(year, seed)`.
- Random numbers come only from `callbacks.rng`. Never `Math.random()` or `Date.now()`.

## Job 1: carpenter — saw along the line

**View:** from above, a wooden board filling most of the screen. A pencil line wanders along it from left to right. The saw and the
carpenter's two hands move along the line by themselves. You keep the saw on the line.

1. The line is a smooth curve: three or four gentle waves, different every time.
2. The saw drifts off by itself, because the grain pulls it up or down. The pull changes every 2 to 4 seconds.
3. Hold **up** or **down** to push back. `desired` is the direction back to the line when the saw is more than 6 pixels away.
4. Behind the saw is a real cut, drawn where the saw actually went. Sawdust flies off the blade all the time.
5. **Knots:** dark rings in the wood. When one is 900 ms (difficulty 0) to 500 ms (difficulty 1) away, it glows. That is a warning. Press **confirm** to ease off.
   Right: the saw slows and slides through. Missed: the blade jumps, the board splits a little, and that crack stays.
6. About one knot every 4 seconds.
7. Score: 60% is how much of the cut lies within 8 pixels of the line **while the player was steering in the last 2 seconds**, 40% is knots eased.
8. **The ending is the best part:** the board falls in two, the carpenter fits the piece into a chair. A good cut fits. A poor one leaves a gap you can see
   daylight through. A bad one wobbles, and somebody sits on it.

By year: before 1965 a hand saw. 1965 to 1999 a jigsaw with a cable. From 2000 a cordless one and safety glasses.

## Job 2: hairdresser — the cut

**View:** the back of a large head in a chair, a mirror in front showing the face. Your comb and scissors are at the sides.

1. A lock of hair is lifted on the **left**, the **right** or the **top**. That is a warning. Press **left**, **right** or **up** to cut it.
2. Right: snip, the lock falls, and that part of the head is now neat. Wrong side or too late: a tuft is left, and **it stays there until the end**.
3. **She turns to talk.** Her eyes go to the side in the mirror and a speech bubble with only `…` appears. That is a warning. Press **confirm** to lift the
   scissors away. Missed: a lump comes out, and her face in the mirror sees it.
4. One warning at a time, about one every 1.4 seconds at the start and one every 0.9 seconds at the end. One in five is her turning.
5. Between warnings the head sways, hair falls to the floor, and the pile grows.
6. Score: right answers ÷ all warnings, minus mistakes.
7. **Ending:** the chair spins round and she looks at herself. Good: she touches it and beams. Middling: a polite smile. Bad: a long look, then a hat.

By year: before 1970 set waves and a big dryer behind. The 1980s, enormous hair. From 2010, clippers and a sharp fade. Men and women both sit in the chair.

## Job 3: vet — hold still

**View:** from the side, a dog on a table and your two hands. The owner stands behind, worried. The dog has a splinter in its paw.

1. The dog pulls **left** or **right**, and leans before it does. Hold the **other** direction to keep it on the table. That is `desired`.
2. When it is calm for a moment, its tail drops and the paw comes up. That is a warning. Press **confirm** to work on the splinter. Each good one pulls it out further.
3. **Its ears go back.** That is a warning. Press **alt** to take your hand away and stroke it. Missed: it snaps at the air, and trust falls.
4. Show trust as the dog's face and tail, not as a bar.
5. Pulls change every 1.5 to 3 seconds. A calm moment or an ears-back moment comes about every 2 seconds.
6. Score: 50% good pulls on the splinter, 30% ears-back answered, 20% time held steady while it was pulling.
7. Never show blood, a needle or pain. The worst that happens is an offended dog.
8. **Ending:** good: the splinter is out and it licks your face. Middling: it is out, and the dog will not look at you. Bad: it is under the table, and so is the owner.

Change the animal by the random number: a big dog, a small dog, or a cat. The cat pulls faster.

## Finish each job

```bash
npx vitest run src/minigames/precision_timing src/minigames/harness
npm run minigames -- carpenter
npm run typecheck
```

(`hairdresser` and `vet` for the other two. In `GAMES_UNDER_TEST` call them `Carpenter`, `Hairdresser` and `Vet`, all with `module: 'precision_timing'`
and two skins each: one from the 1950s, one from the 2020s.)

It must say `13 of 13`. Then play it yourself three times: `npx vite src/minigames/precision_timing`. Save one picture from the middle and one of the ending, at 1955 and 2020.

```bash
git add src/minigames/precision_timing src/minigames/harness
git commit -m "Job game: <which one>"
git push -u origin feat/steady-hands
```

Push after **every** job. One finished game is worth more than three half-built ones.

## Never

- Never put anything in a job's `STILL_FAILING` list. Never change `standard.ts`, a limit, or an old test to get through.
- Never listen for keys or the mouse yourself. Buttons only arrive through `handleAction` and `handlePointer`.
- No new packages, picture files, sound files, real brands or real people.
- No boxes, coloured rectangles or a progress bar standing in for a person, a tool or an animal.

## Stop and ask when

- a check fails three times for the same reason: paste the line it prints;
- you think a file outside the table above has to change;
- `git push` is refused. Never force it.

## Report: fill this in

```
Branch and last commit:
Job 1 carpenter    checks: __ of 13    pushed? 
Job 2 hairdresser  checks: __ of 13    pushed? 
Job 3 vet          checks: __ of 13    pushed? 
Typecheck line:
Files changed (git diff --stat origin/claude/pensive-ptolemy-tp1kae):
What happens on screen if you press nothing at all, for each:
Pictures saved at (1955 and 2020):
Anything that looks wrong or dull to you:
Anything you did not finish:
```
