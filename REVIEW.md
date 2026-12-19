# Review rules for LIFESPAN pull requests

Claude Code Review reads this file from `main`, along with `CLAUDE.md` (and through it `AGENTS.md`), on every pull
request.

**Severity:**

- **Important** is reserved for the breaches listed under Blockers below. A pull request with an open Important
  finding is not ready to merge.
- **Everything else is a Nit,** including the items under Notes.
- **Report at most five Nits per review.**
- **Skip:** generated files under `docs/schemas/` (except to flag that they changed) and screenshots under
  `docs/agents/shots/`.

## Blockers (report as Important)

1. **Impure core:**
   - React, DOM, `window`, Electron or PixiJS imported anywhere under `src/engine`, `src/world`, `src/npc`,
     `src/systems`, `src/paths`, `src/writing` or `src/content`;
   - or in `src/minigames/types.ts`.
2. **Bad randomness or time:**
   - `Math.random()` anywhere;
   - `Date.now()` or `new Date()` feeding gameplay;
   - a system drawing from another system's RNG stream.
3. **Money as a number:**
   - money held as a float or a plain `number`, not the bigint `Money` type;
   - money shown without `formatMoney`;
   - a content pack with decimal money, or the wrong unit for the date (`old_pence` before 15 Feb 1971 in the UK).
4. **Hidden traits leaking:**
   - any hidden trait (`src/engine/attributes.ts`) read by a live-play UI component (anything but `ChronicleView`);
   - or passed to a minigame.
5. **NPC deleted,** or a dead NPC changed.
6. **Network or AI at runtime.**
7. **Frozen file changed** without an approved entry in `docs/agents/PROPOSALS.md`. Frozen files:
   - Contracts:
     - `src/minigames/types.ts`
     - `src/engine/eventTypes.ts`
     - `src/engine/conditionTypes.ts`
     - `src/writing/types.ts`
     - `src/world/historyTypes.ts`
     - `src/engine/attributes.ts`
     - `src/engine/rng.ts`
     - `src/engine/money.ts`
     - `src/engine/calendar.ts`
     - `src/contracts/*`
     - `docs/schemas/*`
   - Owner-only:
     - `docs/DECISIONS.md`
     - `AGENTS.md`
     - `CLAUDE.md`
     - dependencies in `package.json`
     - `.github/workflows/*`
     - build and ts configs
8. **Lane broken:** an agent's branch changes files outside its lane:
   - **A:** engine, world, npc, systems, paths, writing, content loader, observer and validator.
   - **B:** `src/ui`, `src/render`, minigame module folders, `src/audio` and `assets`.
   - **C:** `content/` and `docs/countries/`.

   Coordination files under `docs/agents/` are allowed for everyone.
9. **Tests weakened:**
   - a test deleted, skipped (`.skip`, `.only`, `xit`) or loosened;
   - a validator check loosened;
   - a threshold lowered.
10. **Untested behaviour:** new behaviour with no test that would fail if it broke.
11. **Hallucinated reference:** a function, field, file, content id, template path or npm package that does not
    exist in the repository at the PR's head. Check each new reference.
12. **Unsourced fact:** a historical or economic claim without `sources` and `confidence`.
13. **Factual pack without a verifier pass:** no `docs/agents/SOURCES_<pack-id>.md` with confirmed counts.
14. **Saves break:** `GameState` changed with no migration and no old-save test.
15. **Tone breach:**
    - a real brand name;
    - explicit romance;
    - graphic violence;
    - discrimination as a flat stat penalty or played for laughs.

## Notes (report as Nit)

- Duplicates code that already exists elsewhere in the repo.
- Numbers shown without words, or a page that can be empty with no explanation.
- Missing screenshots on a UI ticket.
- A PR body without the template sections (Ticket, What changed, How I know it works, Assumptions, Not done).
- Observer rates that moved by more than half without a reason in the PR.

Keep each finding to one or two sentences, with `path:line`. Do not restate the diff.
