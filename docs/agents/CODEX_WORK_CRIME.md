# Reply to Codex: work life, and UK and US crime

Read `AGENTS.md` and `docs/CRIME_REDESIGN.md` first. This comes before the four jobs in `CODEX_DEPTH.md`: finish it, then
go back to London, family planning, army life and the countries, in that order.

## 1. What already exists

**Work**
| Piece | Where | How deep |
|---|---|---|
| Monthly work, yearly review, promotion, dismissal, retirement | `src/systems/career.ts` | Works, runs by itself |
| Boss and workmates as real, named people | `career.ts` (`workBoss`, `peopleAtWork`) | They have a relationship score and nothing else. No roles |
| Hard shifts: a crisis at most once a quarter | `src/systems/workStories.ts`, `content/events/hard_shifts.yaml` | Works. Six each for nurse, clerk, journalist, analyst, programmer and coach. Build on it |
| Four buttons shared by every job | `CAREER_MOVES` in `src/systems/careerOverview.ts` | This is the generic menu the owner dislikes. Replace it |
| Adverts, pay, qualifications, criminal records at interview | `src/systems/jobMarket.ts`, `src/data/pay.ts` | Works |
| Joining a union, strikes, finding out what the firm hides, getting back at a boss | `src/systems/ordinary/work.ts` | Works. Extend it |
| Suing over being sacked, injury at work | `src/systems/ordinary/claims.ts` | Works |
| Notice, references, gaps between jobs | | Missing |

**Crime**
| Piece | Where | How deep |
|---|---|---|
| Crews that form, recruit, quarrel, move and end | `src/world/crews.ts`, `streets.ts`, `content/crime/` | Deep, for London, New York and Berlin |
| Grooming, joining, refusing, leaving, debts | `src/paths/streetLife.ts`, `belonging.ts`, `streetCore.ts` | Works |
| Knives: carrying, rows, injury, a friend lost | `src/paths/knife.ts` | Works. A wound costs health and leaves a flag, and nothing after that |
| Postcode feuds and rideouts | `src/paths/postcodeFeuds.ts` | Your own work, already in. Works; the choices are thin |
| Music as a way out | `src/paths/musicExit.ts` | Works |
| Incidents, evidence, charges, court cases | `src/contracts/incidents.ts`, `src/systems/investigation.ts` | Works, one shared flow |
| Old cases that come back years later | `src/systems/echoes/` | Works |
| Being the victim of a burglary, mugging or con | `src/systems/ordinary/victim.ts` | Works |
| Youth justice, prison, records at work | `youthJustice.ts`, `paths.ts`, `jobMarket.ts` | Works |
| Lasting harm from an injury (lungs, stoma) and its care | | Missing. `Injury` in `state.ts` is short term only |
| A "caught lacking" minigame | | Missing |
| Guns in New York as their own risk | | Missing |

## 2. Branch

Branch `codex/work-life`, then `codex/street-life`, each from the newest `origin/claude/pensive-ptolemy-tp1kae`. Not from
`main`, which is older. The first must be reviewed and merged before the second starts.

## 3. Who owns what

**Yours**
- New folder `src/systems/workLife/`, and new packs `content/events/work_*.yaml`.
- `careerOverview.ts`, `workStories.ts`, `ordinary/work.ts`, and the work parts of `career.ts` and `jobMarket.ts`.
- `src/ui/CareerPage.tsx`. (This replaces the line in `CODEX_DEPTH.md` that said to leave it alone.) Keep the two blocks at
  the top that send politicians and lawyers to their own pages.
- For crime: `src/paths/postcodeFeuds.ts`, `knife.ts`, `streetLife.ts`, `src/world/streetState.ts`, and new files beside them.
- A new `src/systems/injuries.ts` for harm that lasts.

**Claude's. Do not edit**
- The big jobs: lawyer and judge (`law.ts`, `lawLadder.ts`, `lawPowers.ts`, `lawBench.ts`), politics, football, doctor,
  police, spies, and the painted scenes behind the pages. Leave `lawyer` and `doctor` out of your work situations.
- `src/data/careers.ts`. If you need a new trade such as builder, list it in your report and Claude adds it.
- `src/systems/echoes/`, `src/systems/investigation.ts` and everything in `src/minigames/`.

**The caught-lacking game** is Claude's to build. You build the situation, the choices and what follows. Resolve it with a
roll for now, in one function called `resolveCaughtLacking(sim, result)` that takes `clear`, `hurt` or `badly_hurt`. The
game will call the same function. The player can only get away, block or give up what they carry. They never attack.

## 4. Contracts

Nothing blocks you. Everything fits in new optional fields on the save, which older saves load without. Use
`registerActionHandler` and `resolveAction` for each choice, and `fileIncident` with evidence for each crime. Do not change
the evidence kinds: a camera is a `recording`, a message is a `document`. If you think a contract must change, stop and ask.

## 5. Build order

**Work, `codex/work-life`**
1. **The smallest complete slice: nurse and shop worker.** Each workmate gets a role that can change (boss, friend, rival,
   mentor, union contact, somebody who needs help). Quiet months pass by themselves. About five times a year a work choice
   comes up, with a named person in it. Eight situations for each job, each with three choices that show their likely cost.
   Push this and stop for review.
2. Notice, references, being sacked, and gaps. A reference comes from the boss you really had. A gap is asked about once.
3. The other ordinary jobs, eight or more situations each. No sentence shared between two jobs.
4. Unions and strikes exist already. Add what is thin: crossing or holding the line changes each named workmate, a union
   contact who asks something of you, and the real rules for each country and year, with sources.

**Crime, `codex/street-life`**
1. **The smallest complete slice: caught lacking in London.** Where you are and who you know decide the risk. Then the
   hospital, a lasting injury, what the police ask, and what your family does.
2. Lasting harm: weaker lungs, or a stoma, in plain and respectful words. Check-ups, work you can no longer do, people who
   help. It changes energy, sport and some jobs. It is never a joke or a punishment.
3. Rideouts with more choices before, during and after. Always include a way to refuse, a way to leave, and a way to
   tell somebody.
4. Evidence that stays: cameras by year, messages after phones, a witness who changes their mind. All of it reaches the
   court case that lawyers in the game already argue.
5. New York: guns carried by others raise the danger. Police, charges and courts by year, with sources.

**Rules for both.** No gore, no tactics, no glamour. Nobody is hurt because of who they are. No real gangs or real people.
Existing lives with the same seed must deal the same rolls, so use a stream of your own seeded from the save. Show no scores.
Do not add more than one work card a month, or more than one street card a season.

## 6. Before each push

`npm run typecheck`, `npm run validate:content`, `npm test`. Run 60 whole lives and count how often each new situation comes
up; none may appear twice in five years. Look at every page you changed. Report in plain words what works, what you did not
do, the test counts, the branch and the commit id.
