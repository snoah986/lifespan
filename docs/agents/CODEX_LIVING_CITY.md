# Codex: your half of the living city

Work from `origin/claude/pensive-ptolemy-tp1kae`. Read `AGENTS.md`, `docs/LIVING_CITY.md` (section 3 is the file split) and
`docs/agents/CODEX_WORK_CRIME.md`. This prompt adds to that one and sets the order. Where they differ, this one wins.

Your `codex/countries` branch is safe. Leave it as it is and come back to it last.

## Order, one branch each

Push each branch as soon as it works from start to finish. Do not wait for the next one.

1. **`codex/work-life`** — ordinary jobs with their own situations, named bosses and workmates, notice, references, strikes, layoffs.
   *Lateness is mine.* I keep how late somebody has been in `state.citylife.late` and call the boss. You read it with
   `latenessOf(state)` from `src/systems/city/journey.ts`. Do not write a second lateness system.
2. **`codex/street-life`** — UK and US street crime.
   - Only an adult can found a gang. A new one has no contacts, name, ground or backing. Recruiting needs trust and somebody to vouch,
     and the voucher's own standing is at risk. People can refuse, join carefully, leave or betray.
   - Joining an existing crew inherits its feuds.
   - Members act by themselves, for their own reasons.
   - Younger characters: write recruitment as exploitation, with refusal, help and a way out at every stage. Never a guide to moving
     or selling drugs. Routes and methods stay vague.
   - Group chats are records in the save. A seized phone may be read: start at 35%, named `PHONE_READ_START_BP` and commented as a
     made-up tuning number. Each person is investigated separately. Being in a chat never proves guilt by itself.
   - A death brings a serious investigation, not automatic guilt.
   - Chases: do not build a scene. Return a `SceneBrief` of kind `dash` and take a `SceneResult`. I build the scene.
3. **`codex/health`** — at least 50 injuries and 20 illnesses in a content pack, each with severity, treatment, length, recovery and
   lasting effects. Era and access to care matter. Plain and respectful, never graphic. A bad injury stops work, sport or a posting.
4. **`codex/family-planning`** — one family page: what your partner wants and fears; try, wait or adopt; names to choose from with
   your partner's own suggestions; a clear notice when the child comes.
5. **`codex/music`** — make a release: topic and sound, who is on it (people you know), video or not, promotion, where it comes out in
   that year, then what happens. Contract cards in plain words: money now, your share later, who owns it, how long.
6. **`codex/london-region`**, **`codex/army-life`**, then **`codex/countries`**, as already written in `CODEX_DEPTH.md`.

## Rules that decide whether I can merge it

- Everything a player can do goes through `resolveAction` in `src/engine/actions.ts`, with a handler.
- Only the seeded streams. No `Math.random`, no `Date.now`. Do not add rolls to a shared stream in the middle of a month that already
  runs; make your own from the save's seed, as `rngOf` does in `src/systems/ordinary/kit.ts`.
- New save data is one optional field. An old save must load.
- Every button changes something in the simulation. If it only changes a sentence, leave it out.
- Same words nowhere twice: a common situation needs at least five different shapes, not five names in one shape.
- Plain English for a fifteen-year-old. No real gangs, artists or living people. Parody brand names only.
- Facts need a source you really opened. If you could not open it, leave the figure out and say so.

## Before each push

```powershell
npm run typecheck
npm test
npm run validate:content
```

Then tell me: the branch, the commit, what a player can now do from start to finish, what is not finished, and which shared files you
touched. Do not push to `main` and do not force-push.
