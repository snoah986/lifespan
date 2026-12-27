# Agent B log

Newest entry last. Format: see docs/FREEBUFF_PROMPTS.md, shared rules §9.

## Round 2 — feat/b-round2 (Buffy, Agent B)

Done, each with its Done-when test:
- B-PT-01 immediate rendering (`src/ui/frame/renderImmediacy.test.ts`), B-PT-02 money sign/colour/chart (`src/ui/moneyDisplay.test.ts`), B-PT-03 rail and clock (`src/ui/frame/railNav.test.tsx`), B-PT-04 opaque transmissions and words over numbers (`src/ui/popups.test.tsx`), B-PT-05 child-appropriate You page and vices (`src/ui/childScreens.test.tsx`), B-PT-06 school screen buttons and match lines (`src/ui/schoolScreen.test.tsx`), B-PT-07 start screen and family picker (`src/ui/frame/startScreen.test.tsx`), B-PT-08 factory readability (`src/minigames/factory_conveyor/readability.test.ts`), B-PT-09 small text/status lines (`src/ui/smallText.test.ts`).
- B-LP-02 Profile and B-LP-03 Health and mind, B-LP-05 Lifestyle split (`src/ui/lifePages.test.tsx`). You now has four light pages: Profile, Life story, Lifestyle, Health and mind. Legacy desk moved to Public life → Spotlight. Stash & Wash and Exile moved to Crime; Nights out moved to Public life.
- B-S-01 sound (`src/audio/audio.test.ts`), B-S-02 saves screen (`src/ui/standing.test.tsx`), B-S-03 glossary (`src/ui/standing.test.tsx`, `src/ui/frame/glossary.ts`), B-S-04 dead-end sweep (`src/ui/standing.test.tsx`), B-S-05 tappable street (`src/ui/standing.test.tsx`).
- B-M2-01 is BLOCKED(A-M2 not delivered): no A-M2 entries exist in HANDOFF.md/LOG_A.md.

Checks: `npm run typecheck`, `npm test` (168 files, 1366 tests; 2 stale UI/factory assertions updated to the new agreed behaviour), `npm run validate:content` — all green locally in `.worktrees/b-round2`. No Playwright or browser is installed, so UI was verified by rendered-markup/source tests, not by eye.

## World systems — feat/b-ws-01 (Buffy, Agent B)

- B-WS-01 Inbox screen: `src/ui/InboxPanel.tsx` + pure `src/ui/inboxModel.ts`; page `inbox` under Feed (`src/ui/frame/sections.ts`, `Play.tsx`, `pageHeroModel.ts`, `styles.css`), rail badge from `unreadActionInboxCount(game.sim)`.
- Tests: `src/ui/inboxModel.test.ts` (5 tests) covers merge of action results and letters as one kind, filters and unread counts, newest/important ordering and importance words, links to people/places/incidents/cases/wars/businesses, rendered screen and wiring. `frame.test.ts` and `pageHeroModel.test.ts` updated for the new page.
- B-WS-02..06 remain BLOCKED(A-WS-04/06/07/08/10); the missing Agent A APIs are listed in HANDOFF.md under For B.

Checks: `npm run typecheck` 0, `npm test` 0 (183 files, 1444 tests), `npm run validate:content` 0. No browser installed; UI checked by rendered markup and source tests, not by eye.

### 2026-12-20 — Request to Agent A: A-WS-04 (with A-WS-05) next
Checked the board and remote branches: main has X-WS-01 only; A-WS-01 is in REVIEW (PR #19); Agent A has A-WS-03 in progress in `.worktrees/a-ws-03`. A-WS-04/05 are unblocked and next in A's Law plan, so added a request under `## For A` in HANDOFF.md asking A to pick up A-WS-04 and A-WS-05 as a pair, then A-WS-06, A-WS-07, A-WS-08, A-WS-10 in board order, and to write the API names under `## For B`. No code change; B-WS-02..06 stay blocked until those APIs reach main.
Checks: `npm run typecheck`, `npm test`, `npm run validate:content` run before commit.

## World systems — feat/b-ws-02 (Buffy, Agent B)

### 2026-12-20 — B-WS-02 Law screens
A-WS-04 reached main (671633a), so started B-WS-02 on a fresh branch from origin/main. Added `src/ui/lawModel.ts` (plain-word court/side/evidence/verdict words, offer groups from `lawCaseOffers`, case file view, court list) and rebuilt `src/ui/LawPanel.tsx`: briefs on offer with Prosecute / Defend, the case file and courtroom steps (evidence review, tactic, witness, leverage), resolve through `resolveTakenCase`, closed-case ruling, the defend-yourself / hire-counsel choice for an accused lawyer, and the court case list. Added `src/ui/lawModel.test.ts` (4 tests) and small law styles.
Gap: the bench ruling and appeal screen needs A-WS-05 (`src/systems/lawBench.ts`, PR #22) on main; recorded under For B in HANDOFF.md.
Checks: `npm run typecheck` 0, `npm test` 0, `npm run validate:content` 0. No browser installed; UI checked by rendered markup and source tests, not by eye.

### 2026-12-20 — B-WS-02 follow-up: bench ruling and appeal screens
A-WS-05 is on main. Added `benchView`, `appealView`, `appealGrounds`, `BENCH_VERDICTS` and `sentenceWords` to `src/ui/lawModel.ts`, and two groups to `src/ui/LawPanel.tsx`: "On the bench" (a judge reads the case, enters a sentence in weeks up to the court limit and rules guilty / not guilty / dismissed / settled via `ruleCase`) and "Rulings open to appeal" (each ruling waiting to become final, with grounds via `appealCase`; supreme court rulings locked with the engine reason). Added a fifth test to `src/ui/lawModel.test.ts` covering the rendered bench, the ruling, and the appeal closing the case. No engine or contract files changed.
Checks: `npm run typecheck` 0, `npx vitest run src/ui/lawModel.test.ts` 0 (5 tests), `npm run validate:content` 0.
- PR #30 (base main).
## World systems — feat/b-ws-03 (Buffy, Agent B)

### 2026-12-20 — B-WS-03 Military screens
A-WS-06 is on main (PR #23). Added `src/ui/militaryModel.ts` (branch, era and meter words; enlist options with the era age rule; postings; operations with the engine lock reason for covert; promotion view from `promotionBoardReady`; rank ladder; command words) and `src/ui/MilitaryPanel.tsx` (four branch cards to enlist, then Service record, Postings, Operations, Command and promotion, and the ladder). Wired it to the Service page: `src/ui/Play.tsx` renders `MilitaryPanel` for `service`, `src/ui/frame/sections.ts` makes `service` a door like `law` (the notable `service` track still shows its own workspace), and `src/ui/frame/PathTakeover.tsx` shows branch, rank and command held on the Service banner. Added `src/ui/militaryModel.test.ts` (4 tests) and small military styles. No engine, contract or minigame files changed.
Gap for A: `ServiceState` has no unit name or identity field; the screen shows Branch, Rank, Posting, Command and the ladder instead. Recorded under For A and For B in HANDOFF.md.
## World systems — feat/b-ws-04 (Buffy, Agent B)

### 2026-12-20 — B-WS-04 Spy screens
A-WS-07 is on main (PR #24). Added `src/ui/spyModel.ts` (plain words for mission source, difficulty, status, asset loyalty and exposure and world tension; open missions, assets as named NPCs, debriefs, burned count, lawful/unlawful method options with the engine's lock reasons) and `src/ui/SpyPanel.tsx` (briefing desk, mission board with asset picker and both methods, assets and recruit, debriefs). Added the Spy page under Paths: `src/ui/frame/sections.ts` (PageId `spy`, label Spy), `src/ui/Play.tsx` renders `SpyPanel`, `src/ui/frame/PathTakeover.tsx` has the takeover banner with open taskings and assets. Added `src/ui/spyModel.test.ts` (4 tests) and small spy styles. The screen never calls `spyMissions` itself; the briefing action generates taskings, so opening the page does not draw from the service stream. No engine, contract or minigame files changed.
Gaps for A: `SpyMission` stores no outcome text or method for a fuller debrief; the spy handlers have no Intelligence-branch or service gate, so the Spy page is a door for every life. Recorded under For A and For B in HANDOFF.md.
## World systems — feat/b-ws-05 (Buffy, Agent B)

### 2026-12-20 — B-WS-05 War screens
A-WS-08 is on main (PR #26). Added `src/ui/warModel.ts` (plain words for goals, phases, region control, war meters, weariness, plans and outcomes; `warViews(sim)` for active and ended wars; `planOptions` with the engine's lock reasons; `peaceOptions` with the engine's public preconditions for terms; `warStatus`; `commandNote`) and `src/ui/WarPanel.tsx` (campaign card, theatre map of region cards, monthly plan with lawful plans and unlawful orders side by side, next month, peace talks, wars on the record). Added the War page under Paths: `src/ui/frame/sections.ts` (PageId `war`, label War), `src/ui/Play.tsx` renders `WarPanel`, `src/ui/frame/PathTakeover.tsx` banner (at war count, planning), `src/ui/frame/frame.css` (`.frame.path-war` look). Inbox war links open the War page (`inboxModel.ts`, test updated). Added `src/ui/warModel.test.ts` (4 tests) and small war styles. No engine or contract files changed.
Gaps for A: `goalMet` is private and there is no exported `peaceReady(sim, warId)`, so the peace group uses the engine's public fields (a goal-met-only case shows "Not open yet" and the victory terms can be refused by the engine with plain text); regions have no coordinates so the theatre map is a grid of region cards. Recorded under For A and For B in HANDOFF.md.
## World systems — feat/b-ws-06 (Buffy, Agent B)

### 2026-12-20 — B-WS-06 Politics screens
A-WS-10 is on main (b1211fc). Added `src/ui/partyModel.ts` (plain words for party size, press, platform axes, coup readiness, the five ruler pressures and the risk of overthrow; founding gate; growth options with the engine lock reasons; election and coup gates; `rulerView` from `authoritarianState`) and `src/ui/PartyPanel.tsx` (Your party / Find your own party, Party work, Two roads to power with readiness meter, election and coup, Ruler's pressures with the five pressure meters and four controls). Rendered inside the existing Politics page for adults at the bottom (`src/ui/PoliticsPanel.tsx`); no new page. Added `src/ui/partyModel.test.ts` (4 tests) and small party styles. No engine, contract or minigame files changed.
Gap for A: `authoritarian_check` runs only from the yearly tick; there is no exported player action for it, so the pressures panel has no "face the risk" button. Recorded under For A and For B in HANDOFF.md.
Checks: `npm run typecheck` 0, `npm test` 0, `npm run validate:content` 0. No browser installed; UI checked by rendered markup and source tests, not by eye.

## Modern starts — feat/b-modern-start (2026-12-27)

### 2026-12-27 — Modern start options on the year step
Did: the "When are you born?" step now puts modern starts first (years 2000 and later, newest first, Present 2026 first and auto-focused) with the plain birth line "Born <year>", and an optional "Past eras · 1950–1990" switch that reveals the older years (1950, 1970, 1990 all still reachable). Pure helpers `originGroups`, `bornLine` and `pastEraLabel` in `src/ui/frame/descentModel.ts`; four new tests in `src/ui/frame/startScreen.test.tsx`; styles in `src/ui/frame/frame.css`. All cards and the switch carry `data-nav`. `StartPage.tsx` was not changed: it holds Start Life / Continue / Settings; the year picker lives in `Descent.tsx`. No creation engine or event packs touched.
Checks: see PR body.
Next: none.
