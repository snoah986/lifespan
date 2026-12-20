# Agent A log

Newest entry last. Format: see docs/FREEBUFF_PROMPTS.md, shared rules §9.

### 2026-12-19 — round 2 start — baseline
Did: Sync main to 7634813, branch `feat/a-round2`. Baseline checks on main: typecheck pass; `npm test` 156 files, 1299 tests passed; `npm run validate:content` pass.
Files: none yet. Checks: typecheck exit 0; test 156/1299 pass; validate exit 0.
Observer: not run yet (baseline main numbers need one run before A-PT-02 is marked ready).
Assumed: nothing yet. Next: A-PT-02 (SERIOUS age gates).

### 2026-12-19 22:10 — A-PT-02 — REVIEW (PR #9)
Did: Added `src/engine/ageRules.ts` (one age table) and wired every engine gate to it: crime entry 14 (`paths/effects.ts`), vices 18 (`systems/vices.ts`), car 17 UK / 16 US / 18 DE and no finance under 18 (`systems/vehicles.ts`), organised crime track 18 and syndicate/fraud 21 (`notable/engine.ts`, `notable/careers.ts`, `paths/fraud.ts`, `paths/syndicate.ts`), quick gigs with `quickGigsFor` (paper round / Saturday job 13–15, adult gigs 16+, one gig a week, jobless extra shift refused) and power-play/job checks (`systems/careerOverview.ts`, `systems/jobMarket.ts` Education requirement). Leaving Age now fires once after the summer exams via `schoolLeavingDay` + `leavingSchoolCheck` (`systems/education.ts`, `engine/game.ts`); participation age 18 read from a law tagged `raising_participation_age` (none in content yet). HANDOFF For B wiring notes, For C law request + romance-share warning. BOARD row REVIEW, PLAYTEST_BUGS line added.
Files: src/engine/ageRules.ts, src/engine/ageGates.test.ts, src/engine/game.ts, src/notable/careers.ts, src/notable/engine.ts, src/paths/effects.ts, src/paths/fraud.ts, src/paths/syndicate.ts, src/systems/careerOverview.ts, src/systems/education.ts, src/systems/jobMarket.ts, src/systems/vehicles.ts, src/systems/vices.ts, docs/agents/HANDOFF.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 157 files / 1305 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: 200 lives, 1945–2010, seed demo, exit 0: mean lifespan 71.3, median 76, ever married 43.5%, expelled 23.0%, descendants 0.21/life, wills 1.5%, content coverage 678/892, missing text 0.00. Compared with last recorded run (71.0 / 43.5% / 0.21 / 1.5%): no rate moved by more than half.
Assumed: country car ages UK 17 / US 16 / DE 18, vices 18, no driving-age law in the packs yet; crime tiers street 14 / crew 16 / organised 18 / syndicate 21; leaving day 31 Aug after Year 11; participation age read from law tag (no sourced law yet, gap left for C).
Note: shared clone was being used by Agent C mid-ticket (branch switched, uncommitted files carried). Moved this work to a separate worktree at /tmp/agent-a-wt on branch `feat/a-round2` (commit 9ab1dcb + ce433c8). PR #9 https://github.com/snoah986/lifespan/pull/9.
Next: A-PT-03 youth justice.

### 2026-12-19 22:12 — A-PT-03 youth justice — REVIEW (PR #10)
Did: Named the offence in the arrest card, trial card, charge and sentence letters (`src/systems/youthJustice.ts` `offenceName` + `src/paths/crime.ts`, `src/paths/paths.ts`). Under-18s now go through a youth court with an appropriate adult: `concludeTrial` routes to `concludeYouth`, with a light disposal (referral order / region wording) plus a small youth fine that parents pay, a supervision disposal (youth rehabilitation order), or a youth custody disposal (detention and training order, capped at 12 months) by seriousness; the linked case is marked `youth: true`. Fines now live in a ledger with a 28-day due date (`src/systems/fines.ts`, `state.fines` + `JusticeCase.youth`, migration defaults in `state.ts`/`creation.ts`): `tickFines` runs in the monthly loop and resolves each fine once — paid from the money on the due date, or missed (costs added, +10 heat, +6 stress, card `fine_missed`). Job market record checks now use `recordSpentMonths`/`recordSpentNow`: youth convictions spend on the shorter youth schedule (12 months ASSUMED until C adds a sourced rule whose id contains `youth`), adult convictions keep the pack period. HANDOFF For C request for sourced youth courts/disposals/record rule, QUESTIONS ASSUMED entry. BOARD row REVIEW, PLAYTEST_BUGS fixed line.
Files: src/systems/youthJustice.ts, src/systems/fines.ts, src/paths/youthJustice.test.ts, src/paths/paths.ts, src/paths/crime.ts, src/engine/state.ts, src/engine/creation.ts, src/engine/game.ts, src/systems/jobMarket.ts, docs/agents/HANDOFF.md, docs/agents/QUESTIONS.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 158 files / 1310 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: 200 lives, 1945–2010, seed demo, exit 0: mean lifespan 71.6, median 76, ever married 43.5%, expelled 23.0%, descendants 0.20/life, wills 1.5%, content coverage 679/892, missing text 0.00. Compared with A-PT-02 run (71.3 / 43.5% / 0.21 / 1.5%): no rate moved by more than half.
Assumed: youth record-spending default 12 months (no sourced youth rule in content/justice yet); generic youth court / disposal names by region; youth fines are small (half a week's average earnings) and paid by parents; arrests still follow real heat only (`tickCrime` requires heat or an active operation).
Next: A-PT-04.
### 2026-12-19 — A-M2-01 — REVIEW

Did: Audited existing code for inheritance, heirs, estate, World State, contacts and causality. Wrote docs/agents/AUDIT_M2.md with file:line references. No code changed.
Files: docs/agents/AUDIT_M2.md (new); docs/agents/BOARD.md (row claimed); docs/agents/LOG_A.md.
Checks: npm ci ok; npm run typecheck ok (tsc + ui); npm test 155 files / 1297 tests passed; npm run validate:content ok (87 files, 892 events, 892 events... 892 events, 30 grammar rules, ...). Observer baseline (50 lives, seed demo): Legacy records 0.04 descendants per life; wills 2.0%.
Observer: 0.04 descendants/life, 2.0% wills (target ≥1.2 and ≥40%).
Assumed: none.
Next: A-M2-02 (wills as a real life beat); fix float round-trip in willPreview. Branch feat/a-m2-01-audit-inheritance (local only; not pushed).
### 2026-12-19 — A-M2-02 — IN PROGRESS (code complete, checks green)
Did: Fixed the float round-trip in `willPreview` (BigInt amounts, last row gets the remainder so preview sums to the estate). Added `intestacyHeirs(sim)` reading active laws (primogeniture / spouse-share tags) with a children-first default, and `settleEstate` now uses it. Added `ensureWill(sim)` and wired it into birthdays (every year), marriage (`marry`), and childbirth (`have_child` and `bond: child` effects). Routed the `sign_will` content effect through `makeWill` so shares/reactions stay consistent. Exported new helpers from `src/systems/estate.ts`.
Files: src/systems/estate.ts, src/engine/events.ts, src/engine/game.ts, src/systems/storyBeats.ts, docs/agents/BOARD.md, docs/agents/LOG_A.md.
Checks: typecheck pass; npm test 155 files / 1297 tests pass; validate:content 87 files OK. Observer (50 lives, seed demo): Legacy records 0.04 descendants per life · wills 84.0% (was 2.0%).
Assumed: Intestacy law detection uses id/tag keyword matching (primogeniture, intestacy_spouse, spouse_inherits, community_property, dower, curtesy, spousal) until C-M2-01 delivers structured packs; default remains living children. Auto-draft uses spouse + children equally; no property/illness triggers added to avoid circular imports.
Next: Set BOARD row to REVIEW and open PR `feat/a-m2-02-wills` after pushing. Continue A-M2-03 (descendants) on its own branch once merged.

### 2026-12-19 23:20 — A-PT-04 calendar and clock — REVIEW (PR #11)
Did: Calendar steps are now calendar-aligned and anchored on the birth date (`src/engine/calendar.ts` `addMonths`, `src/engine/events.ts` `nextStepDay`, `STEP_LABEL`, `stepInfo` in `src/engine/game.ts`): seasons (3 months) in early childhood and old age, a 4-month school term in childhood, a calendar month for teenagers, a week for adults; each step is capped at the next birthday so birthdays land on the exact date every year and the day of the month never drifts. `STEP_DAYS` now states the real maximum (92/123/31/7/92) and `stepInfo(sim)` returns `{ days, label }`. Seasonal cards are gated by month/date window (`inSeasonalWindow` / `isPickable`, used by `pickContentEvent`): Christmas cards in December, New Year late Dec–3 Jan, Bonfire 1–10 Nov, Halloween 20–31 Oct, Valentine 7–15 Feb. Date conditions now read `date.month`, `date.day`, `date.year` (`src/engine/sim.ts`). Emigration now converts tenancy rent/deposit and vehicle payments/upkeep (`src/engine/events.ts`), which the shifted step timing exposed as a USD/GBP crash in the observer. HANDOFF For B: show `stepInfo` label and drop the doubled "Month used" line.
Files: src/engine/calendar.ts, src/engine/events.ts, src/engine/game.ts, src/engine/sim.ts, src/engine/calendarClock.test.ts, docs/agents/HANDOFF.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 159 files / 1314 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: 200 lives, 1945–2010, seed demo, exit 0: mean lifespan 72.5, median 75, ever married 45.0%, expelled rate not printed in this run, descendants 0.18/life, wills 2.0%, content coverage 675/892, missing text 0.00. Compared with A-PT-03 run (71.6 / 43.5% / 0.20 / 1.5% / 679): lifespan +0.9, married +1.5pp, descendants -0.02, wills +0.5pp, coverage -4; no rate fell by half. Seasonal cards now appear less often (only in season).
Assumed: early childhood now steps by season (3 months) instead of a year so seasonal cards can fire for every birthday and the clock says what it covers; seasonal detection uses the words in the event id/title (Christmas, New Year, Bonfire, Halloween, Valentine); no content schema change.
Next: A-PT-05.

### 2026-12-19 23:30 — A-PT-05 family and people — REVIEW (PR #12)
Did: Sibling role casting now only uses siblings within 5 years of the player's age and creates a peer-age sibling when missing (older siblings are never cast as small children); `new_arrival_in_the_next_room` creates a real age-0 sibling NPC with the family surname instead of recasting an older sibling; `cardboard_boxes_on_moving_day` moves the household to a different neighbourhood of the same class in the same city, increments housing history moves and sets `moved_house`; parents, siblings and grandparents now all share the player's surname; given names fit South Asian / Hispanic / Vietnamese surnames from the name tables (`src/data/names.ts`, `createPerson` picks given name after surname). HANDOFF For B for the UI-only items: duplicate people/count on a screen, one relation label per relative, siblings under "Your people", friend label thresholds, date/age labels.
Files: src/engine/events.ts, src/engine/creation.ts, src/engine/sim.ts, src/data/names.ts, src/engine/familyPeople.test.ts, docs/agents/HANDOFF.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 160 files / 1318 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: 200 lives, 1945–2010, seed demo, exit 0: mean lifespan 72.4, median 74, ever married 47.5%, descendants 0.30/life, wills 4.0%, content coverage 680/892, missing text 0.00. Compared with A-PT-04 (72.5 / 45.0% / 0.18 / 2.0% / 675): lifespan -0.1, married +2.5pp, descendants +0.12, wills +2.0pp, coverage +5; no rate fell by half. (Observer run used the same mechanic code; the name-pairing change uses the same one RNG draw per name.)
Assumed: siblings more than 5 years apart are not cast in child sibling roles; named cultural pools for given names are small generic lists (not sourced); moving-day card always moves the household when it fires.
Next: A-PT-06.

### 2026-12-19 23:40 — A-PT-06 money, wages and prices — REVIEW (PR #13)
Did: Youth pay now uses `youthWageMultiplier(age)` (`src/engine/sim.ts`): under 18 = 0.6 of adult, 18–20 = 0.8, 21+ = 1.0; applied in `weeklyWage` and in job-market advertised pay (`src/systems/jobMarket.ts`). `homePrice` (`src/systems/finance.ts`) now values the typical home once a year (1 January), so it no longer changes each month. Added `roundForDisplay(money, date)` in `src/engine/money.ts` (nearest £1 for £100–£999, £10 for £1,000–£9,999, £100 for £10,000+, small sums exact) as the display rule for B. `netWorth` (engine) already counts cash, savings, index fund, pension, home equity and car equity; tests lock that. HANDOFF For B: apply the rounding rule, use `netWorth` on Business/Shell, fix "need £ more" shortfall text. HANDOFF For C + QUESTIONS: sourced youth/apprentice wage rates by era (ASSUMED 0.6/0.8 until then).
Files: src/engine/sim.ts, src/engine/money.ts, src/systems/jobMarket.ts, src/systems/finance.ts, src/systems/moneyWages.test.ts, docs/agents/HANDOFF.md, docs/agents/QUESTIONS.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 160 files / 1322 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: 200 lives, 1945–2010, seed demo, exit 0: mean lifespan 72.4, median 75, ever employed 99.0%, ever married 46.0%, descendants 0.27/life, wills 5.5%, content coverage 674/892, missing text 0.00. Compared with A-PT-05 (72.4 / 47.5% / 0.30 / 4.0% / 680): lifespan 0.0, married -1.5pp, descendants -0.03, wills +1.5pp, coverage -6; no rate fell by half.
Assumed: youth pay shares 0.6 (under 18) and 0.8 (18–20) until C supplies sourced rates; price rounding bands as above; typical home price at 1 January of the current year.
Next: A-PT-08 (A-PT-07 is BLOCKED(X-SP-01)).

### 2026-12-19 23:45 — A-PT-08 state that sticks — REVIEW (PR #14, UI items handed to B)
Did: `careerReceipts.turningPoints` (`src/systems/careerOverview.ts`) now counts arrests, trials, justice record entries, crime and fine events, so an arrest and conviction no longer show "0 turning points". Added `src/systems/stateSticks.test.ts` (2 tests): turning points include arrest and conviction; a letter marked read stays read across a clock step and a save/load. Remaining bullets are UI/content side and handed to B in HANDOFF.md: Desk read/unread and unread badge in one place; de-duplicate "A record follows you" in the feed by (eventId, day, title); one mood word from happiness + stress; age labels aligned with `stageForAge`; check "The Pile-on" choice/outcome text with C.
Files: src/systems/careerOverview.ts, src/systems/stateSticks.test.ts, docs/agents/HANDOFF.md, docs/agents/BOARD.md, docs/agents/PLAYTEST_BUGS.md, docs/agents/LOG_A.md.
Checks: typecheck exit 0; `npm test` 162 files / 1324 tests passed; `npm run validate:content` exit 0 (87 files, 892 events, 69 laws).
Observer: not run — no simulation behaviour changed (log/turning-point query and tests only).
Assumed: turning-point prefixes career_, path_arrest, path_trial, justice_, crime_, fine_ plus the two record/sentence titles.
Next: none completed after this; A-PT-09, A-PT-10, M2, BUG and S rows remain TODO on the board (see handoff).

### 2026-12-19 23:55 — A-PT-08 engine side completed; partial-row engine helpers — REVIEW (PR #14)
Did: `log()` dedupe per day+title; `markInboxRead`/`unreadMailCount` in desk.ts; `src/engine/stateWords.ts` (`moodWord`, `ageWord`); `src/systems/people.ts` (`dedupePeople`, `relationLabel`, `friendStanding`); `householdNetWorth` in estate.ts; `shortfall` in money.ts. Tests: `src/systems/stateSticks.test.ts` now 7 tests covering every A-PT-08 engine bullet plus the helper rules.
Checks: typecheck exit 0; `npm test` 164 files / 1334 tests passed; `npm run validate:content` exit 0. Observer result recorded in next entry.
For B/C: see HANDOFF.md entry (use the engine helpers; age-1 content label for C).

### 2026-12-19 23:56 — A-PT-09 map districts engine plumbing — REVIEW (PR #15)
Did: `src/world/neighbourhoods.ts` now gives every district a distinct profile: hand-set baselines for named London, New York and Berlin districts, plus a stable name-based offset for other districts (housing access kept at base for unnamed districts so the deposit rule stays unchanged). `src/world/districts.test.ts` (2 tests): London named districts have distinct profiles and expected rent order; unnamed London and New York districts differ.
Checks: typecheck 0; `npm test` 164 files / 1334 tests; validate 0. Observer `npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo`: exit 0, mean lifespan 72.8, median 75, 49.0% ever married, 0.27 descendants, 4.5% wills, coverage 675/892, missing text 0.00. Assumed: modelled baselines until C-PT-05 sourced data lands; flagged in HANDOFF.

### 2026-12-19 23:57 — A-PT-10 minigame era skin for future decades — REVIEW (PR #16)
Did: `src/minigames/factory_conveyor/skins.ts` `eraLabel` returns the real decade for 2030+ (2042 → 2040s) instead of 2010s–20s; latest scanner skin still used for future dates; added `eraPalette(year)`. `src/minigames/factory_conveyor/eraLabel.test.ts` (3 tests): latest skin fallback for 2040s, future labels, past labels unchanged.
Checks: as above. No simulation change.

### 2026-12-20 — Docs: A-PT-05/A-PT-06 helper fixed lines; A-PT-09 modelled-baseline note
Did: added Fixed in PR #14 lines under A-PT-05 and A-PT-06 in PLAYTEST_BUGS.md; marked A-PT-09 modelled district baselines (until C-PT-05 lands) in BOARD.md and HANDOFF.md for C. No code change.
## 2026-12-19 — A-BZ-01 systems slice
- Added map-backed business neighbourhood selection, persistent `businessType` / `neighbourhood`, legacy-save defaults, and an RNG-free monthly preview sharing the live operating calculation: `src/world/business.ts`, `src/engine/state.ts`.
- Event-created businesses now receive type and neighbourhood fields: `src/engine/events.ts`.
- Added selection, preview/tick consistency, invalid-location, and save-migration coverage: `src/world/business.test.ts`.
- Checks: typecheck passed; content validation passed (87 files); full tests passed (156 files, 1,300 tests); build passed with existing chunk-size warning; observer passed (200 lives, 42.5% ever married, 0 missing text, 679/892 events fired). `git diff origin/main -- src/minigames/` is empty.
- Next: Freebuff can implement B-BZ-01 against the APIs in HANDOFF.md. Systems next: distinct flows for franchise/start-up/property/company, then staged scale, notable contracts, and ownership/legacy.

### 2026-12-20 — A-M2-01 audit inheritance, heirs, estate, World State, contacts, causality — REVIEW (PR #17)
Did: wrote `docs/agents/AUDIT_M2.md` with file:line for existing code (`estate.ts`, `heir.ts`, `memoir.ts`, `state.ts`, `annals.ts`, `ripples.ts`, `chronicle.ts`, `npcMemory.ts`), gaps for A-M2-02..08, observer baseline (wills 4.5%, descendants 0.27, heir packets 4/200), order and hooks. No code.
Checks: docs-only change; typecheck, tests and validate:content run and passed (see PR body).

### 2026-12-20 — A-WS-01 story-card choices and monthly path ticks on the shared action flow — REVIEW
Did: `resolveContentChoice` now sends `life.content_card_choice` through `resolveAction` (origin `story_card`, roles/card text in plain inputs) and files an Inbox entry; the handler keeps the daily-pulse choice stream, weighted outcomes, effects, log entry and shift summary unchanged. `tickPaths` now sends `life.monthly_paths` through `resolveAction` (origin `monthly_tick`, actor system) and returns the cards raised by the handler (encoded in outcome data). Added two tests in `src/engine/actions.test.ts`: a content-card choice and a monthly path tick each leave an `ActionRecord`. No contract changes.
Files: `src/engine/events.ts`, `src/paths/paths.ts`, `src/engine/actions.test.ts`, `docs/agents/BOARD.md`, `docs/agents/LOG_A.md`.
Checks: `npx vitest run src/engine/actions.test.ts` 8 passed; `npm test` 182 files / 1441 tests passed; `npm run typecheck` exit 0; `npm run validate:content` exit 0 (95 files, 974 events).
Assumed: story-card choices create an Inbox entry; monthly path ticks stay silent in the Inbox (contract says most monthly ticks omit Inbox) but leave an ActionRecord. Cards returned from the monthly handler are JSON in `outcome.data.cards` because the action outcome contract only allows plain values.
PR: #19 (`feat/a-ws-01`).
Next: vertical slice Law row (A-WS-03 incidents → cases), then Law ladder/judges, Military and Spy slice.
