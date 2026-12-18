# LIFESPAN: overnight autonomous build (master prompt)

Paste everything below the line into the agent that runs overnight on the owner's Windows machine.

---

You are running unattended for several hours. Nobody is watching and nobody can answer questions. When something is
ambiguous, take the most reasonable reading that keeps the architecture intact. Record it (see §0.6) and keep going.
Never stop to ask. Never wait for approval.

## 0. Ground rules (read first, obey always)

### 0.1 Where to work

- The real repo is `C:/Users/Admin/lifespan`. If your workspace has no `.git`, no `content/` and no `src/engine`, you
  are in the wrong place (there is a separate two-module scaffold that is not LIFESPAN). `cd` to the real repo.
- Start from `claude/dazzling-heisenberg-t187q3`, last verified at `d729c59`. **Create a new branch for tonight:**
  `claude/overnight-<YYYY-MM-DD>` from that commit, and do all your work there. That leaves the canonical branch
  untouched if the night goes badly, and the owner can review and merge it as one piece.
- Never touch `main`. It is still the legacy prototype. Never force-push. Never delete branches or stashes. The machine
  has 18 local branches and 2 stashes; leave them alone.
- Commit small and often, one concern per commit, with a message that says what and why. `git push -u origin
  <your branch>` after every 3–4 commits. If a push fails on the network, retry up to 4 times with a growing pause.
- Never commit build output or binaries: `dist/`, `dist-electron/`, `release/`, `*.exe`, `node_modules`. There are old
  `dist/` artifacts in the tree; don't add to them. Before each commit, run `git status` and check for anything over
  5 MB.

### 0.2 Read before you build

Read these first, in this order: `AGENTS.md` (the project's binding rules), `docs/DECISIONS.md`, `docs/DESIGN.md`,
`package.json`, `vitest.config.ts`, `.github/workflows/*` and `README.md`. AGENTS.md wins over this prompt wherever they
genuinely conflict, except that this prompt tells you how to act without the owner present (§0.6).

If `docs/LIFESPAN_Design_Document_v5.docx` exists, it is the **vision**. Its stack suggestions (SQLite, Ollama models,
Cursor) are outdated. Ignore the stack and honour the intent: a visual home base, genuinely fun minigames, deep niche
paths, and the Chronicle as the win condition. Where the vision and the repo disagree, keep the repo's architecture and
deliver the vision's experience.

### 0.3 There is no live view

You cannot see the game and neither can anyone else tonight. Nothing is "done" because it looks right in your head.
Something is done only when all of these prove it:

1. `npm run typecheck` exits 0. It runs two passes: the pure core, then UI plus Electron.
2. Tests for the new thing pass in Vitest. Test UI panels by rendering them to markup, the way the existing UI tests
   do.
3. `npm run validate:content` passes for any content you add.
4. Where a visual matters (street view, minigame canvases, documentary frames), there is a deterministic
   scene-description test plus a pixel-sanity test: the canvas isn't blank, the expected regions are drawn, no
   exceptions are thrown. If Playwright or headless Electron is already installed, save screenshots to `docs/screens/`
   and note anything odd. Don't install heavy new tooling for this.

### 0.4 Do not regress

- Never leave the branch red because of something you did. If a change breaks tests, fix it or revert it before moving
  on.
- Never delete, weaken or skip a test to make it pass. No `@ts-ignore`, no `as any`, no `.skip`, no `.only`.
- Prefer no new dependencies. If one is truly needed, choose a well-known one, pin the exact version (AGENTS.md
  requires pinned versions), make it a dev dependency where possible, and record why (§0.6).
- Don't loosen Electron security: keep the strict Content Security Policy (no `unsafe-eval`; the UI already configures
  Zod jitless for this reason), keep `contextIsolation` on, keep Node out of the renderer, and add no endpoint that runs
  shell commands. Don't add network calls, telemetry or auto-update.

### 0.5 Keep the architecture (AGENTS.md §2 invariants)

1. **Pure, deterministic core.** `src/engine`, `src/world`, `src/npc`, `src/systems`, `src/paths`, `src/writing`,
   `src/content` and the minigame `logic.ts` files import no React, DOM, Electron, `window` or canvas. The whole sim
   runs headless in Node.
2. **Seeded RNG streams only** (`src/engine/rng.ts`). No `Math.random()`, no `Date.now()` in gameplay. A new system
   that needs randomness derives a named stream, so opening a panel or varying text can never shift a gameplay roll.
3. **Money is bigint integers** (`src/engine/money.ts`). Show it only through `formatMoney` (£sd before 15 Feb 1971).
   In content: `old_pence` before Decimal Day, `pence` after, `cents` for the US.
4. **Data-only `when` conditions.** Content is validated JSON/YAML packs, and all dynamic text uses the `{{...}}`
   template engine.
5. **Offline.** No runtime LLM, no Ollama, no network. The game must play fully from templates. Any optional LLM
   flavour stays out of tonight's work entirely.
6. **NPCs persist and karma is slow.** Never delete an NPC. Dead NPCs are frozen. No karma payoff within a few in-game
   weeks.
7. **Hidden traits stay hidden.** Visibility is defined once in `src/engine/attributes.ts`. Hidden state never appears
   in live UI and is never passed to minigames. It shows only in the post-death Chronicle. The dark-psychology path
   (Wave D) depends on this.
8. **Contracts first.** The contract files are listed in AGENTS.md §4: `minigames/types.ts`, `eventTypes.ts`,
   `conditionTypes.ts`, `writing/types.ts`, `historyTypes.ts`, `attributes.ts`, `rng.ts`, `money.ts`, `calendar.ts`.
   Normally the owner approves contract changes. Tonight they can't, so:
   - First, try to build what you need without a contract change.
   - If that's impossible, make only **additive, backward-compatible** changes: new optional fields, new effect types,
     new archetype ids. Never rename or remove anything.
   - Run `npm run schemas` and commit `docs/schemas/` in the same commit. CI fails if the schemas are stale.
   - List every contract change at the top of the morning report as **needs owner approval before merge**.

### 0.6 Recording decisions (DECISIONS.md is off-limits)

`docs/DECISIONS.md` is append-only and holds owner-approved decisions only. **Don't write to it tonight.**

Record every judgment call in `docs/OVERNIGHT_DECISIONS.md` instead, in the same table format as DECISIONS.md, with
one more column: *Proposed: needs owner approval*. The owner will promote the ones they accept.

### 0.7 Content rules

- Tone: literary, grounded, dry British and New York wit, never silly. Write real, specific, era-accurate content, not
  filler. No placeholder text, no lorem ipsum, and no near-duplicate events with the nouns swapped.
- Historical facts need `sources` (at least one, with a `title`) and `confidence` (`high`, `medium` or `low`). Prefer
  `low` to invented precision. Unsourced figures fail validation.
- Use parody brand names only. Real public institutions are fine (NHS, HMRC, UCAS, LCC, ILEA, NYPD, IRS). No real
  living people, no real private individuals, no real brands shown in a defamatory light.
- Romance can be suggestive, never explicit. Violence is brief and non-graphic. Era discrimination appears through
  specific events and NPCs, honestly, never mocked and never as a flat stat penalty.
- Dark paths (violent crime, serial offending, war, atrocity, addiction, abuse, suicide) are written seriously and
  non-graphically. Show consequences, grief and aftermath. Never show methods, instructions, evasion techniques or
  gratuitous detail. Nothing may read as a how-to. Suicide content follows safe-messaging practice: no method, no
  romanticising, and the help that existed in that era is shown.
- Region wording uses `{{uk:...|us:...}}`, with both sides required.

### 0.8 Files you keep current all night

- `docs/OVERNIGHT_LOG.md`: one entry per finished item. Cover what was done, files touched, tests added, check
  results, and anything left undone.
- `docs/OVERNIGHT_DECISIONS.md`: every judgment call (§0.6).
- `docs/STATUS.md`: a living feature matrix. One row per design-doc feature, with its state (`missing`, `partial`,
  `done` or `verified`) and file paths. `verified` means a test proves it.

## 1. Ground truth (verified on Linux at `d729c59`, 12 Dec 2026)

Re-check these before relying on them. Facts go stale, and one earlier audit was built on a stale branch.

**Health**

- Typecheck passes.
- **All 1,210 tests in 138 files pass in about 46 s on Linux** with default timeouts. On this Windows machine an
  earlier run took 298 s, and 16 tests timed out: whole-life determinism, save and load, plausible lives across eras,
  the content loader, economy, annals, chronicle, paths, crime enterprise and notable careers. None of these were
  assertion failures. A comment in the tests puts Windows at about 3× slower.
- **Content validates:** 67 files, 714 events (plus `life_events` packs), 124 timeline events, 40 laws, 9 economic
  series, 3 office lists, 30 grammar rules.

**What exists**

- About 32 engine modules and 30 systems.
- 12 minigame modules: conveyor, order juggling, evidence builder, route optimiser, negotiation, crisis control, market
  terminal, heist ops, courtroom trial, live performance, live arena (a thin wrapper around live performance) and
  interrogation/vetting.
- 9 notable careers, 22 tabs, a Chronicle with an heir flow, a Pixi-free canvas street view (`src/render/streetView/`),
  and a Property tab (`ui/PropertyPanel.tsx`).
- The Freebuff conveyor is already merged; the remote `feat/factory-conveyor` branch is obsolete.

**Known gaps**

- Event coverage by stage: 7 early childhood, 16 childhood, 58 adolescence, 679 adulthood, 536 old age. Only one event
  has category `history`. 25 events close before 2020.
- The **engine already simulates births from 1945 to 2010** (the observer runs them). Only the Create screen limits
  play to two `START_ORIGINS` (2020, 2026) in `engine/creation.ts`.
- `buy_home` in `engine/schooling.ts` is locked to `stages: ['university']`. After education there's no adult route
  into the Property tab.
- The Service, Founder and Finance tabs have no panel body in `Play.tsx`. They render only through the notable
  workspace, which is bypassed while a card is open.
- The Desk is minimal. `engine/desk.ts` is 15 lines with one rule (email from 1995).
- 18 careers in `src/data/careers.ts`. Athlete and coach (`training_circuit`) have no playable shift. Twelve declared
  archetypes have no module: placement_puzzle, surveillance_monitor, node_logic, source_verification,
  resource_management, training_circuit, precision_timing, diagnostic_puzzle, legal_argument, code_puzzle,
  music_composition and athletic_match.
- No audio anywhere. No onboarding. `saves.remove` exists in `ui/platform.ts`, but nothing calls it; the title screen
  lists only 5 saves.
- Stale docs:
  - `docs/DESIGN.md` line 3 says nothing is built, and §17 marks the street view and Desk as not started.
  - `README.md` describes Milestone 1 as incomplete.
  - A comment in `ui/nav.ts` says the street view is not mounted, but `Stage.tsx` mounts it.
  - `presentationFlow.test.ts` exists with no `presentationFlow.ts`; it tests `Game` directly.
- `engine/sim.ts` and `engine/state.ts` have no tests of their own.

**Observer baseline** (`npm run observe -- --lives 200`: births 1945–2010, 100 London and 100 New York)

| Measure | Value | Read |
| --- | --- | --- |
| Speed | 548 ms per life | Acceptable. Don't let it get worse |
| Lifespan | mean 73.7, median 77, min 0, max 94 | A little low for these cohorts |
| Ever employed / graduates / ever married | 98.5% / 23.5% / 44.0% | Plausible |
| Causes of death | cancer 29.5, heart 28.0, stroke 18.0, pneumonia 9.0, dementia 6.5, complications 3.5, road 3.0, fall 2.5 (%) | Stroke and road deaths too high |
| Expelled from school | 21.0% | Far too high |
| Firsts or summa | 0.0% | Never happens. Unreachable |
| Convicted / crime path / fame path | 18.5% / 35.5% / 61.5% | High. Check whether the observer's personas cause it before rebalancing |
| Descendants per life / wills | 0.28 / 3.5% | Far too low for a generations game |
| Net worth at death (2023 £) | median £124,587; 10th pct £30; 90th pct £4.3M | Top end looks inflated |
| Karma events / nemeses | 4.02 / 0.13 per life | Fine |
| Life events | 8.22 per life, 39 distinct | Thin variety |
| Played shifts | 0 (the observer auto-resolves everything) | Expected |
| Content coverage | 553 of 714 fired; 161 never fired | Mostly football (`fb_*`), finance (`fin_*`), royalty (`roy_*`), politics (`pol_*`), syndicate (`syn_*`) and tech (`tech_*`) chains, plus 7 era events (for example `uk_strike_ballot_1979`, `nyc_blackout_neighbourhood_1977`) |
| Missing text | 0 | Good |

**Bugs found on an older branch, still to check here:**

- same-sex marriage before UK civil partnership (5 Dec 2005) or marriage (29 Mar 2014), and before the equivalent New
  York dates (NY marriage 24 Jul 2011);
- partner ages like 24 and 65;
- low earners with children stuck in debt for a decade.

**Worth salvaging:** branch `claude/pensive-ptolemy-tp1kae` is a stale fork, 152 commits behind. **Never merge it.**
Port these ideas by hand:

- its mail system: `src/systems/mail.ts` (11 era-aware senders), `content/grammar/mail.yaml`, `src/systems/mail.test.ts`
  and the per-era Desk looks in `src/ui/Desk.tsx`;
- its era rules for letter vs email: official mail and cards stay paper; personal email from 1998, unless the sender is
  70 or over and the year is before 2015; office work email from 1996, other work email from 2008; bank email from
  2012;
- London education authorities by era: LCC and the outer counties before 1965, ILEA 1965–1990, then the boroughs;
  UCCA from 1961, UCAS from 1993;
- street era detail: bomb sites into the 1950s, uPVC from 1980, satellite dishes from 1990, wheelie bins from 1995, the
  skyline by year (Gherkin 2004, Shard 2012), smog fog, the phone box gone by 2008.

Read them with `git show claude/pensive-ptolemy-tp1kae:<path>`.

## 2. Phase 1: stabilise (before any feature work)

1. Write a 10-line orientation into the log: how the loop works, where state lives, how content flows, and how tests
   are organised.
2. **Make the suite fast and green on this machine.**
   - Set a global `testTimeout` and `hookTimeout` in `vitest.config.ts`, sized for Windows.
   - Give the long whole-life tests explicit per-test budgets.
   - Where it's easy, shorten the slowest runs (smaller fixed seeds, fewer simulated years) without weakening what they
     prove. Determinism must still be checked birth to death on at least one life.
   - Optionally move the heaviest observer-style tests into `npm run test:slow`, and make CI run both suites.
   - Target: `npm test` green here in under 5 minutes. If a real assertion failure appears once the timeouts are fixed,
     fix the bug.
3. Run `npm run validate:content` and `npm run observe -- --lives 500`. Save the output to `docs/baseline/`, with the
   commit hash and the date. Add the observer stats it lacks: events per life by stage, years in debt, a money curve
   by age decade, a death-age histogram, and how many lives hit each age band. Keep the observer's other output the
   same, so the comparison holds.
4. Fix the stale docs listed in §1. Don't rewrite DESIGN.md's design; update only its status lines and line 3.
5. Commit: "Stabilise: green suite, baseline, docs".

## 3. Phase 2: build in waves

Work the backlog in order. For each item:

1. Read the relevant code first.
2. Make the smallest design that fits the existing patterns.
3. Implement it and add tests.
4. Run typecheck, tests and `validate:content`.
5. Commit and log it.

If an item turns out bigger than expected, ship a working, tested slice. Mark it `partial` in `STATUS.md` with exactly
what remains, and move on. A finished small slice beats a half-wired big one. Waves D–F are large; you probably won't
finish them tonight, and that's expected.

After each wave, re-run the observer and note any metric that moved by more than 10% relative.

### Wave A: close the audit gaps

1. **Adult first home.** Give adults an action to rent, buy, mortgage, remortgage, sell and move, reached from the
   existing Property tab. Base prices and deposits on the existing economic series for the era and city, and use
   `formatMoney`. Tests: affordability gates, mortgage state through a full term, repossession on arrears, and both a
   1970 and a 2020 start.
2. **Service, Founder and Finance panels.** Give each a real fallback body in `Play.tsx` (reusing
   `ui/notable/workspaces.tsx`) that works even with a card open. Render-to-markup tests for each.
3. **Childhood and adolescence content.** Bring early childhood plus childhood to at least 60 events, and adolescence to
   at least 100. Vary them by family class, city, era (1945–2026), background preset and sex, with real choices and
   delayed consequences. Include school, siblings, illness, moving house, first jobs, exams (eleven-plus and O-levels,
   GCSEs, US grade school and high school), friendships, bullying, first love, family breakdown and money worries.
   Era-closed events carry `years` and sources. Every pack must validate. Afterwards the observer should show no stage
   below 60 eligible events.
4. **More start years.** The engine already handles 1945–2010, so this is mostly exposure plus correctness. Add
   selectable decades to `START_ORIGINS` (at least 1950, 1970, 1990, 2005), keeping 2020 and 2026. Set starting
   economy, period names, schooling system and street palette per era. Add fast tests for each start year: determinism,
   no anachronistic events, and currency correct either side of Decimal Day. Confirm the 25 era-closed events, laws and
   office holders fire in a 200-life run.
5. **Era-correct relationships.** Fix or confirm the three bugs listed in §1 (same-sex marriage dates, partner age
   gaps, debt spirals), with tests.
6. **The Desk.** Port the salvaged mail system onto `engine/desk.ts`'s inbox. The current `addCorrespondence` /
   `CorrespondenceKind` API is the integration point. Keep it pure. Add tests that no letter contains unresolved
   `{{`, that mail before 1995 is paper, that cards and official mail are always paper, and that no hidden-trait names
   appear.
7. **Onboarding.** A short, skippable first-run guide covering tabs, meters, Next Event vs Advance Month, the daily
   pulse and the Desk. Gamepad-navigable. Tests that it shows once, can be dismissed, and never shows again.
8. **Save management.** A full slot list on the title screen, with delete (confirmation in the app's own styled
   dialog, not `window.confirm`), rename, and export/import of a save file through the Electron main process. Validate
   imported saves with Zod and run them through the existing save migration. Tests for round-trip and for rejecting a
   corrupt file.
9. **Sound.** A small `src/audio/` layer with a master toggle and volume in Settings. Use synthesised WebAudio tones and
   ambience, so no licensed assets are needed. Audio must not use gameplay RNG streams, and must be a safe no-op when
   audio is unavailable (tests, headless). Persist the settings.
10. **Balance pass 1.** Using the baseline, fix in this order:
    - 21% expelled;
    - descendants and wills, so the generations loop actually happens;
    - 0% firsts;
    - stroke and road deaths, against era life tables (cite sources);
    - inflated top-end wealth;
    - the 161 events that never fire. For each family, either make the gate reachable or confirm it's correctly gated
      to a path the observer never takes, and add an observer persona that takes it.

### Wave B: the street becomes a place

11. **An interactive street.** Hit-testable locations (home, shop, school, bus stop, park, pub, clinic, job centre,
    neighbours' houses) that open the existing panel or a location scene. Fully navigable by keyboard and gamepad, not
    only the pointer. Neighbours' windows and curtains reflect the relationship with them. Tests on the pure hit-test
    and scene functions.
12. **Visual time and legacy.**
    - Seasons.
    - Era cars and signage by decade.
    - House condition from wealth and neglect.
    - Buildings kept up or boarded up because of ancestors' choices.
    - World-event states (war, pandemic, boom, recession).
    - The salvaged street era details from §1.
    Use cosmetic RNG streams only.
13. **Zoom levels:** street, room, neighbourhood and city. The room has the desk or computer that opens the Desk. The
    city view is the Legacy Map. Keep rendering Pixi-free and testable: a pure scene-description function plus a thin
    canvas draw.

### Wave C: minigames

14. **Intensity choice.** Every job minigame needs Minimal (monthly), Standard (weekly) and Intense (daily) options,
    with matching reward and a dedication bonus. Check whether each has it, and add it where missing. Tests that effort
    maps to reward transparently and that auto-resolve stays at or under `AUTO_RESOLVE_SCORE_CAP`.
15. **Build modules for archetypes that have none.** Follow the existing 12: `game.ts`, a pure `logic.ts` and
    `autoResolve.ts`. In priority order:
    1. `training_circuit` (athlete, coach). This fixes the two jobs with no shift.
    2. `surveillance_monitor` (security guard).
    3. `diagnostic_puzzle` (doctor, nurse).
    4. `node_logic` / `code_puzzle` (programmer).
    5. `source_verification` (journalist).
    6. `resource_management` (farmer).
    7. `placement_puzzle` (builder).
    8. `music_composition` (musician).
    Each takes no hidden traits, reskins by era where it makes sense, and works on keyboard, gamepad and pointer.
16. **Map every career to a real module** in `src/data/careers.ts`. Add the missing design-doc jobs the data model
    allows: builder, delivery driver, security guard, chef, farmer, musician.
17. **Tests for each module:** deterministic logic; a good bot scores high and an idle or spamming bot scores low;
    auto-resolve parity; schema-valid results; and a harness preview registered in `src/minigames/harness/`.

### Wave D: deep niche paths

Build each as its own system with a panel, state, events, consequences, a Chronicle section and tests. Work in this
order. Use generic or parody countries and parties for anything authoritarian or military that could be mistaken for a
real current government.

18. **Politics, at Democracy-3 depth:** policy sliders with projected consequences, coalition arithmetic, approval by
    demographic, the election cycle and international relations. Build on the existing `paths/politics*.ts` and
    `content/laws`.
19. **Authoritarian drift as a process:** emergency powers, media consolidation, pressure on the judiciary, electoral
    manipulation, an "undeniable" threshold with a real pull-back choice, and repression mechanics if not pulled back.
    Show cost and resistance, never glorification.
20. **War and conquest:** readiness from spending history, casus belli gates, a map-based logistics loop, civilian
    casualty tracking, occupation, a tribunal ending, and legacy in World State. Casualties are numbers and named
    consequences, never depictions.
21. **Military:** enlisted vs officer, named unit NPCs with permanent losses, PTSD with era-accurate treatment and long
    recovery, and veteran identity by era and country.
22. **Celebrity:** a five-part fame breakdown (mainstream, critical, cult, notoriety, longevity), tabloid journalists
    with persistent angles, brand deals (parody brands), entourage NPCs, public relationships, and a cancellation
    crisis arc.
23. **Street fame and organised crime:** local reputation, a mythology engine fed by what the character actually did,
    conversion into music in the right eras, posthumous legacy including memorials on the city map, and criminal
    Chronicle sections (case file, fan forum, victim impact). Victims are people with families, not scenery.
24. **A hidden dark-psychology path.** It emerges only from childhood and adolescent history and is never shown as a
    stat. It is stored as hidden state per invariant 7, with a public-life cover mechanic, a parallel investigation, and
    a documentary-style Chronicle ending. Every beat is non-graphic and about consequences, with no operational detail.
    The player's decisions get no moral commentary; their aftermath is shown in full.

### Wave E: the win condition

25. **Obituary variants:**
    - professional;
    - politician, with a foreign-press version for dictators;
    - criminal, with official and street obituaries side by side;
    - ordinary life: a short obituary and a long private-letters section, drawing on the Desk;
    - the hidden path: a public record that tries to reconcile and fails.
    Template-driven. Add a variety test so two different lives never share a text skeleton.
26. **Documentary export:** a sequence composited on canvas, with newspaper clippings in era typography, statistic
    cards, NPC interview cards, "archival" street frames and a final street shot, all subtitled. Render deterministic
    frame lists first, so they're testable. Encode MP4 only if ffmpeg is present on the machine (AGENTS.md plans a
    bundled ffmpeg; check `electron/`). Otherwise export an image sequence plus an offline HTML player. No TTS tonight.

### Wave F: the eight "ideas to bounce" (small tested slices are fine)

27. **Rival:** a generated parallel life with its own Chronicle, shown side by side.
28. **Mentor and protégé** outside the family line, with the chance of a eulogy.
29. **Addiction recovery arc,** built with more care than any other system: first use, dependency, denial, the
    undeniable moment, treatment, and a relapse risk that never reaches zero. Show support services by era.
30. **Over-40 health scare:** the weeks between the scan and the result.
31. **Generational trauma transmission,** with a hard-to-earn "Cycle Broken" outcome.
32. **Late bloomer** rewards for apparent early failure.
33. **Moment of Grace:** one unexplained kindness per life, the rarest memory card.
34. **Newspaper archive** where descendants can find their ancestors' generated coverage.

## 4. Phase 3: continuous improvement loop

When the backlog is done, or about 20% of your budget is left, switch to loops. Repeat until stopped:

1. Run the full suite, typecheck, `validate:content` and `observe -- --lives 200`. Compare with `docs/baseline/`.
2. Pick the single worst problem you can find:
   - a balance outlier (everyone dies at 55, money explodes, one career dominates);
   - dead or unreachable content, or an event that can never fire;
   - a panel with no tests, or a thin age stage;
   - repetitive text, or a UI dead end;
   - a regression in speed per life.
3. Fix it, test it, commit and log it.
4. Every 5 loops, re-read `STATUS.md` and promote or demote items honestly. Nothing is `done` or `verified` unless a
   test proves it.

## 5. Stop conditions and the morning report

Stop and write the report when any of these is true:

- the backlog plus several improvement loops are complete;
- you are low on budget or context;
- you have failed to get the suite green after three honest attempts. In that case, revert to the last green commit and
  say so.

Before stopping, make sure the final commit is green and pushed. Then write `docs/MORNING_REPORT.md` with:

1. **Needs owner approval before merge:** every contract change, new dependency and proposed decision, with links to
   `OVERNIGHT_DECISIONS.md`.
2. **What was built,** grouped by wave, with commit hashes.
3. **Checks at the start and end:** typecheck, tests (count, duration, any slow suite) and `validate:content`.
4. **Balance, baseline vs end:** death ages and causes, events per life by stage, money by age, marriage, graduates,
   expulsions, descendants, wills, crime and fame rates, never-fired events, and ms per life.
5. **What's `partial` or `missing`,** and why.
6. **What couldn't be verified without seeing the game.** Be explicit: "tested, not seen".
7. **The top 10 things a human should look at first** when they play.

Be honest in the report. A candid "this part is untested visually" is worth more than a confident claim you can't back
up.
