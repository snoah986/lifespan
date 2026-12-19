# Handoffs
## main is red
## For A
- Need: include England and Wales (`england_wales`) in the UK profile's `lawJurisdictions` in `src/world/countries.ts:73`, or have the estate system read England and Wales laws, because the new UK inheritance pack (`content/laws/uk_inheritance_laws_1.json`, C-M2-01) uses the schema's `england_wales` jurisdiction, as do the other 9 England and Wales laws in `content/laws/uk_us_laws_3.json`. Today the UK profile is `['uk', 'greater_london']` (file notes this as a known gap), so these laws never become active and A's `intestacyHeirs` (A-M2-02) cannot see the `spouse_inherits` tags. By ticket C-M2-01.
## For B

### 2026-12-19 — A-PT-02 age table — use it in the screens (by A-PT-02, PR pending)
One age table now lives in `src/engine/ageRules.ts`: `AGE_RULES`, `minimumAge(sim, rule)`, `ageRuleReason(sim, rule)` (text `Opens at N.` or undefined), `meetsAgeRule(sim, rule)`. Rules: crime 14, crimeCrew 16, crimeOrganised 18, crimeSyndicate 21, vices 18, car (UK 17 / US 16 / DE 18), carFinance 18, finance 18, business 18, jobs (15 before 1973, 16 after), gig 16, youthGig 13, leavingSchool 16.
- Vices panel (`src/ui/Play.tsx:676` area): show or grey the vice buttons from `ageRuleReason(sim, 'vices')`; `useVice` already refuses under 18.
- Garage: buy reasons from `ageRuleReason(sim, 'car')` (driving) and `minimumAge(sim, 'carFinance')` for finance; `buyVehicle` refuses under 17 in the UK and refuses finance under 18.
- Quick gigs (`src/ui/CareerPanel.tsx:247-263`): use `quickGigsFor(game.sim)` from `src/systems/careerOverview.ts` for the list (paper round and Saturday job under 16; labouring and bike deliveries from 16; the extra shift is gone from the market). `takeQuickGig` allows one cash-in-hand day a week and refuses a jobless extra shift.
- On-the-job power plays (`src/ui/CareerPanel.tsx:110`): show the group only when `game.state.player.job` exists; `careerPowerMove` already refuses with no job.
- Job market: `jobMarket()` vacancies now include an `Education` requirement when `state.player.education.stage !== 'finished'`, and `closedReason` says `Finish your education first.`; show that reason instead of adverts to a pupil.
- Notable careers grid: hide a track when `game.notableEntryBlocked(id)` or `notableAgeBlock(sim, id)` returns a reason the player can never clear. Royalty for a commoner returns `This track belongs to a royal birth or marriage.`; syndicate now reads `Opens at 18.` from the table (was 16).
- Leaving Age card now fires after the summer exams (end of August after Year 11), not on the birthday.

## For C

### 2026-12-19 — A-PT-02 needs a sourced participation-age law (by A-PT-02, PR pending)
Need: a laws-pack entry for England tagged `raising_participation_age` (raising of the participation age: education or training to 18), with sources and confidence. `src/systems/education.ts raisingParticipationAge(sim)` reads active law tags from `content/laws`; no date is hard-coded in code. Until it lands, the leaving card keeps the lower leaving age.
Note on C-PT-01 (`content/c-round2`, commit af69713): the 42 new weight-1 events dropped the romance beat deck share to 4.88%, below the 5% guard in `src/systems/romance.test.ts` (npm test fails). C-S-01 hit the same guard and raised `romance_first_meeting` weight in `content/events/adult_1.json` (19 to 21); do the same before opening the PR.
### 2026-12-19 — A-PT-03 needs sourced youth justice entries (by A-PT-03, PR #10)
Need in `content/justice/uk_justice_system.json`, `us_justice_system.json`, `de_justice_system.json`:
1. Youth court / appropriate adult rule per era and country (when under-18s stop going to adult court, and what the court is called).
2. Youth disposals by era and seriousness: a light disposal (UK referral order), a supervision disposal (UK youth rehabilitation order), and a custody disposal (UK detention and training order; US juvenile detention; DE youth custody / Jugendstrafe) with the years each opens or closes, sourced.
3. A record-spending rule for youth convictions: a `record_spending` or `rehabilitation` rule whose id contains `youth` (e.g. `uk_youth_record_spending`) with `recordSpentAfterMonths` and its source. `src/systems/youthJustice.ts` reads the shortest active rule with `youth` in its id; with none present it falls back to 12 months (ASSUMED, in QUESTIONS.md).
Until these land, engine text uses `byRegion` wording in `src/systems/youthJustice.ts` (Youth Court / Family Court / Jugendgericht; referral order / youth rehabilitation order / detention and training order plus US/DE wording) and a fixed 12-month youth spending period. No historical dates are hard-coded in code.

## For the owner

## Agent B — round 2 handoff (feat/b-round2)

Branch: `feat/b-round2` (pushed). PR create link: https://github.com/snoah986/lifespan/pull/new/feat/b-round2 (no `gh` CLI/token on the machine, so the PR was not created by tooling).

All unblocked lane B rows are in REVIEW: B-PT-01..09, B-LP-02/03/05, B-S-01..05. B-LP-01/04 stay BLOCKED(X-LP-01). B-M2-01 is BLOCKED(A-M2 not delivered).

For Agent A / engine:
- `src/notable/engine.ts` still appends `(Score N.)` to generated result text (~lines 251, 267). UI strips it at display; remove at source when convenient.
- Money large-figure rounding rule (A-PT-06) was absent; B used compact `formatMoney` and `−£` signs.

For Agent C:
- No content files were touched. The glossary in `src/ui/frame/glossary.ts` uses plain words; content grammars can align health/relationship words with it.

Notes:
- UI checks are vitest markup/source tests only; Playwright is not installed and no browser visual pass was done. UI should be eyeballed at 1920×1080 and 2560×1440 with mouse, keyboard and gamepad in Electron before merge.
- New tests: `src/ui/frame/renderImmediacy.test.ts`, `src/ui/moneyDisplay.test.ts`, `src/ui/frame/railNav.test.tsx`, `src/ui/popups.test.tsx`, `src/ui/childScreens.test.tsx`, `src/ui/schoolScreen.test.tsx`, `src/ui/frame/startScreen.test.tsx`, `src/minigames/factory_conveyor/readability.test.ts`, `src/ui/smallText.test.ts`, `src/ui/lifePages.test.tsx`, `src/audio/audio.test.ts`, `src/ui/standing.test.tsx`.
