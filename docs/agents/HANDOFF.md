# Handoffs
## main is red
## For A
- Need: include England and Wales (`england_wales`) in the UK profile's `lawJurisdictions` in `src/world/countries.ts:73`, or have the estate system read England and Wales laws, because the new UK inheritance pack (`content/laws/uk_inheritance_laws_1.json`, C-M2-01) uses the schema's `england_wales` jurisdiction, as do the other 9 England and Wales laws in `content/laws/uk_us_laws_3.json`. Today the UK profile is `['uk', 'greater_london']` (file notes this as a known gap), so these laws never become active and A's `intestacyHeirs` (A-M2-02) cannot see the `spouse_inherits` tags. By ticket C-M2-01.
- C-LP-01 grammars are ready in `content/grammar/`: `life_pages_doors.yaml` (`{{@door_offer_<career>}}` for every starter and notable career; era/region variants, no opener name so A-LP-01/B-LP supply who opened it, cost and expiry), `life_pages_chapters.yaml` (`{{@chapter_title_<stage>}}` and `{{@chapter_summary_<stage>}}` for childhood, school, first_job, family, football, fame, crime, later, closing) and `life_pages_health.yaml` (12 `health_*` word/line rules, no numbers). I added those 56 future runtime rule names to `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` (minimal lane crossing) so `npm run validate:content` passes before A-LP-01/B-LP exist; remove that block once the runtime callers reference the rules directly.
- C-SP-01 research is in `docs/research/sport/sport_packs.md` (34 sources): skills, age curves, era-by-era competition structure and transfer/contract rules for UK football/rugby union/athletics/boxing, German football/handball and US basketball. Use it for A-SP-01 when X-SP-01 lands; real leagues/institutions may be named, game clubs must stay invented. Note US track/baseball/American football were outside the brief and need a follow-up if their pathways get packs.
- C-FM-01 research is in `docs/research/fame/`: `phones_platforms.md` (device/platform launch/fade/feature anchors, UK/US/Germany notes), `press_by_era.md` (press eras, real outlet list for parody mapping, media-law timeline) and `item_prices_by_era.md` (UK ONS staples 1950–2024, UK retail anchors, US BLS 1980–2024, German DM-era anchors, CPI trends). Real platform/outlet names are research facts only; packs must use parody names.
- C-CR-01/02/03 research is in `docs/research/crime/`: area history for London, New York and Berlin; turf cells (postcodes/precincts/Kieze); and justice pack extensions for UK, US/NY and Germany. Sources and confidence are on every entry. Use these when A-CR-02..07 unblock after X-CR-01; no `content/` packs were written yet.
- C-PT-05: sourced data for A-PT-02/03/06/09 is in `docs/agents/SOURCES_c_pt_05.md` (researcher + verifier passes; 15 non-confirmed items corrected/narrowed). It has RPA/age-rule dates, UK/NY/German youth and apprentice wage anchors, UK/US/German youth justice disposals, and per-district rents for London (33 boroughs, 30 neighbourhoods), New York (5 boroughs, 24 neighbourhoods) and Berlin (12 Bezirke, 26 neighbourhoods). Every figure has a source id and confidence. Use the 2024/25 anchors for A-PT-09 and mark older-era district values low confidence; see §4.4 for the backcast rule.
- C-PT-02 (children's football writing, `src/systems/football.ts:405-415`): age-band matchday text. Under-8/under-10 cards must not mention scouts, notebooks, derbies, away ends or "singing about you all week"; replace `Derby v` label with age-appropriate fixture label (`Kickabout`, `Under-10s match`, etc.). Use `sim.rng.events.pick` over 3+ variants per scenario (level/leading/chasing) per age band; keep `f.matchday` resolution working. Update `src/systems/footballCareer.test.ts:66` which currently expects `Derby v Testford Town`, and add a test that under-8 cards contain none of: scout, notebook, derby, away end, singing.
- C-PT-03 (`src/paths/crime.ts:1433`): `{{uk:Black Maria|us:squad car}}` fires in 2041. Gate "Black Maria" to UK before ~1970 or replace with `police van` for later eras.
- C-PT-04a (`src/engine/schooling.ts:449`): GCSE label is `Choose subjects` and a single focus option; playtest showed "Choose subjects: Maths". Change label to `Choose your GCSE options` and return a real set of subjects in the outcome text (e.g. for maths: "maths, further maths, physics and a language"). Keep `sc.focus` contract unchanged.
- C-PT-04b (`src/engine/pipelines.ts:156`): Armed Forces letter says `(Career tab: Other lives)`; no such tab. Change to `(Work → Career → Armed Forces & Intelligence)`.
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

- C-LP-01 tests live in `src/content/lifePagesGrammar.test.ts`; sport/fame research docs are pinned in `src/content/researchDocs.test.ts`.
- C-PT-01, C-PT-03/04 and C-PT-05 tests live in `src/content/childhoodCoverage.test.ts`, `src/content/playtestTextFixes.test.ts` and `src/content/sourcedData.test.ts` (ASSUMED lane crossing: vitest only runs `src/**` and `tools/**`); content packs stay in `content/`.
- C-PT-05: `docs/agents/SOURCES_c_pt_05.md` is a research/source file, not a content pack yet; when X-CR-01 lands the district rent data can feed packs.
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
