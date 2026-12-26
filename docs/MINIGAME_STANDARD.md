# The minigame standard

Every minigame is held to this, whoever builds it. A game is finished when it **passes all 13 checks** and scores
**7 or more on both halves of the scorecard**. Boxing is the example: open it before you start.

Designs for each game are in `MINIGAME_REBUILDS.md`. This page says how good they have to be.

## 1. Does it make sense?

Answer these before anything is built, and again at the end. One "no" sends it back.

1. **Is it the job?** You do with your hands what that person does with theirs. A driver steers. A barrister catches a lie.
   If the same screen would suit another job with the words changed, it fails.
2. **Is it the hard part?** It plays the moment people in that job talk about afterwards, not the paperwork round it.
3. **Should it be a game at all?** Some work is better as a story card. Nursing, clerking and code already are.
4. **Does winning mean what it should?** The score measures being good at the job, so a promotion after it feels earned.
5. **Does it belong to that year and city?** Clothes, tools, prices and words could all have been there.

## 2. The 13 checks a computer makes

Run every game with `npm run minigames`, or one with `npm run minigames -- driving`. Test players open the real game and
press real buttons: one does nothing, eight each press one button for ever, one mashes at random, one is careful (reacts in
250–400 ms and is wrong one time in five) and one is practised (160–240 ms, wrong one time in twenty).

| Check | Passes when |
|---|---|
| Opens | Every job that uses it opens and finishes |
| Alive | At least 12 drawn shapes move in half a second before you touch anything |
| Answers | At least 6 shapes react within 170 ms of a press |
| Not waiting | Doing nothing scores under 0.35 |
| Not one button | No single button, pressed over and over, reaches 0.35 |
| Not mashing | Random mashing averages under 0.35 |
| Skill | Careful scores 0.45–0.90, beats mashing by 0.15, and practised beats careful |
| Length | Ends within 10% of the time it was given, plus 1.6 s for the last picture, and never early |
| Fair | The same start and presses give the same result |
| Pause | Nothing moves while paused |
| Few words | At most 30 words on screen, no codes such as `CASE-1950-4YC4O3`, and nothing on the page but the drawing |
| Its year | Another decade looks different |
| Honest | The result fits the contract, and no hidden trait is shown |

**For the skill check**, `debugSnapshot()` also returns `warnings` (what the player should be reacting to now, as in
`kit/bot.ts`) and, if the game has movement, `desired` (which directions a sensible person would hold). A game that gives
neither fails: nobody can show it rewards skill. Never give a warning the player cannot see.

A swipe moment is one chance in a bigger match, so it may end early. Nothing else may.

`src/minigames/standard.test.ts` runs all this with the normal tests. `harness/standardList.ts` lists what each old game is
still excused from. **That list may only shrink.** When a rebuilt game passes a check, take its excuse out in the same
branch. Never add one, and never loosen a limit to get a game through.

## 3. The scorecard a person fills in

The checks cannot tell whether it is any good. Play it three times, then mark each out of 10.

**Fit:** you can tell the job with every word covered up · it plays the hard part of that job · every kind of job that uses it
feels like its own · year and city are right · the score matches how well you did the job.

**Fun:** you want another go · you could say what you will do differently next time · something pushes back · the ending is
the best part · a mistake makes you laugh or wince, not shrug.

Fit and fun are each the average of their five. **Under 7 on either goes back with notes**, even with 13 checks out of 13.

## 4. Where they stand (24 December 2026)

| Game | Checks | What is wrong | Rebuild from |
|---|---|---|---|
| Boxing | **13 of 13** | Nothing. Keep it | – |
| Driving | **13 of 13** | Rebuilt: you steer through a living city | – |
| Serving | **13 of 13** | Rebuilt: you walk the room with two hands full | – |
| Interview room | **13 of 13** | Rebuilt: four scenes where your own answers come back | – |
| Trial | **13 of 13** | Rebuilt: hold up the thing that breaks the lie | – |
| Negotiation | **13 of 13** | Rebuilt: five rooms, one thing on the table, and silence as a move | – |
| Performance | **13 of 13** | Rebuilt: seven kinds of show, and the crowd is the score | – |
| Break-in | **13 of 13** | Rebuilt: 19 places, and what people can see and hear is drawn on the floor | – |
| Goal Rush (was Swipe moment) | **13 of 13** | Rebuilt: pick the open gap, shoot on green | §13a |
| Track and field | 10 | Nothing moves; being quicker scores worse | §8b |
| Team play | 10 | The same stand-in as track and field | §8c |
| Factory line | **13 of 13** | Rebuilt: spot the fault, catch the beat, keep the line moving | §13b |
| Fuse board | 10 | A still diagram with 76 words | §13d |
| Packing | 8 | Mashing scores 0.40; 105 words | §13c |
| Diagnosis | 8 | 164 words: it is a form | §12 |
| Carpenter, Hairdresser, Vet | **13 of 13** | New: a saw on a pencil line, a haircut, a splinter in a paw | `docs/agents/FREEBUFF_STEADY_HANDS.md` |
| Trading | 6 | Doing nothing scores 0.60 | §13 |

## 5. Order to rebuild in

Most played and most broken first (Driving, Serving, Interview room, Trial, Negotiation, Performance and Break-in are done): Trading,
Diagnosis, Track and field, Team play, Packing, Fuse board. One game to a branch, `feat/redo-<game>`, each from
the latest `main`.
