# Agent C log

Newest entry last. Format: see docs/FREEBUFF_PROMPTS.md, shared rules §9.

### 2026-12-19 21:10 — C-M2-01 — REVIEW (PR opened)
Did: added content/laws/uk_inheritance_laws_1.json with 9 England and Wales inheritance/intestacy laws by era (Administration of Estates Act 1925; Intestates' Estates Act 1952; Family Law Reform Act 1969; Inheritance (Provision for Family and Dependants) Act 1975; statutory legacy orders 1993, 2009, 2020, 2023; Inheritance and Trustees' Powers Act 2014). Researcher pass and verifier pass recorded in docs/agents/SOURCES_uk_inheritance_laws_1.md: 15 source lines, all CONFIRMED, 0 WRONG / DOESN'T SAY / UNREACHABLE; 10+ owner spot-check claims listed in the PR body. The Wills Act 1837 was researched but left out of the pack because the validator rejects law dates before 1900 (1900-2200 range); noted in SOURCES and in HANDOFF For A.
Files: content/laws/uk_inheritance_laws_1.json, docs/agents/SOURCES_uk_inheritance_laws_1.md, docs/agents/HANDOFF.md (For A: england_wales laws do not activate), docs/agents/BOARD.md, docs/agents/LOG_C.md.
Checks: typecheck exit 0; test 155 files / 1297 tests passed; validate:content "Content OK — 88 file(s): 892 events, ... 78 laws, ...". This branch is from main 9decfea, so it has 892 events (C-S-01 is a separate PR #5).
Observer: not run (laws-only content, no change to event weights or simulation).
Assumed: england_wales jurisdiction matches existing UK laws convention (uk_us_laws_3.json) even though the UK profile does not activate it yet (HANDOFF For A). Verifier pass was a second pass in the same session, not an independent reader session — noted at the top of the verifier section.
Next: C-M2-02 (fertility by decade, UK) — C-M2-02 and C-M2-03 remain TODO; C-S-02 waits on A-S-01 handoff; C-S-03 BLOCKED(proposal).
### 2026-12-19 20:10 — C-S-03 — BLOCKED(proposal), PR #4
Did: proposed a new pack kind `mortality` (per country/cause/age band, decadal share-of-deaths points, unit `per_10000_deaths`) plus schema `docs/schemas/pack.mortality.schema.json`; recorded the researcher-pass source notes (9 sources, ICD breaks, gaps). No pack or schema written.
Files: docs/agents/PROPOSALS.md, docs/agents/SOURCES_uk_mortality.md, docs/agents/BOARD.md (C-S-03 row BLOCKED(proposal)).
Checks: typecheck exit 0; test 155 files / 1297 tests passed; validate:content "Content OK — 87 file(s): 892 events, ...". Branch feat/c-c-s-03-proposal, commit 85493e7, PR https://github.com/snoah986/lifespan/pull/4.
Assumed: none. Next: C-S-01. Verifier pass on C-S-03 waits for owner approval of the kind.

### 2026-12-19 20:25 — C-S-01 — IN PROGRESS(C), counts before writing
Did: counted every event the engine can offer at ages 0-18 (isEligible, default player, years 1945-2026, cities london/new_york/berlin). Counts per age band: 0-4: 62 (gap 38 to 100); 5-10: 117 (gap 0); 11-15: 112 (gap 0); 16-18: 260 (gap 0). Total distinct events eligible at some age 0-18: 385 (target 250, already met). Only the 0-4 band is below 100, so that is the only gap to write.
Files: docs/agents/LOG_C.md, docs/agents/BOARD.md (C-S-01 row IN PROGRESS(C)).
Checks: typecheck exit 0; test 155 files / 1297 tests passed; validate:content OK (run on main 9decfea, tree unchanged before this docs-only commit).
Assumed: none. Next: write 40 new early-childhood (ages 0-4) events in a new pack content/events/childhood_2.json, in batches, then run the observer.

### 2026-12-19 20:55 — C-S-01 — REVIEW (PR opened)
Did: added content/events/childhood_2.json, 40 new early-childhood events for ages 0-4 (London and New York, eras 1945-2026, each with age, years and cities gates, unique ids, existing roles/paths/filters only, two choices each). Bumped romance_first_meeting weight 19 -> 21 in content/events/adult_1.json to hold the existing src/systems/romance.test.ts deck-share guard at >=5% after the 40 events joined the total weight (50.35/1029.2 = 4.89% before the bump; 52.35/1031.2 = 5.08% after). Counts after the pack (same isEligible method as the pre-write count): 0-4: 102; 5-10: 117; 11-15: 112; 16-18: 260; total 425. Every band >=100 and total >=250.
Files: content/events/childhood_2.json, content/events/adult_1.json (1 weight line), docs/agents/LOG_C.md, docs/agents/BOARD.md.
Checks: typecheck exit 0; test 155 files / 1297 tests passed; validate:content "Content OK — 88 file(s): 932 events, ...". All run on the committed tree state in this session.
Observer: npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo, exit 0. 717/932 events fired at least once; all 40 of my new events fired (0 of 40 in the never-fired list). ever married 43.5% (was 43.0% in the earlier session at 0c8166c; no halving); mean lifespan 71.0; missing text 0.00. First size check on a 25-event partial file failed the seeded src/engine/game.test.ts grandchild test (a seed-sensitive sample); the 40-event pack passes it, so the pack shipped in one commit.
Assumed: none. Next: C-M2-01 (inheritance and intestacy law by era, UK).
### 2026-12-19 21:15 — C-M2-02 — BLOCKED(proposal)
Did: proposed a new pack kind `fertility` (one series per country/measure/age band; unit `children_per_woman_x100`; decadal or yearly points) in docs/agents/PROPOSALS.md, because no existing pack kind or metric holds a demographic rate. Wrote researcher-pass source notes in docs/agents/SOURCES_uk_fertility.md (ONS TFR series 1938–2020; ONS Births in England and Wales 2024 bulletin; age-specific table referenced). No fertility pack or schema written. Branch feat/c-c-m2-02-proposal, BOARD row BLOCKED(proposal).
Files: docs/agents/PROPOSALS.md, docs/agents/SOURCES_uk_fertility.md, docs/agents/BOARD.md, docs/agents/LOG_C.md.
Checks: typecheck exit 0; test 155 files / 1297 tests passed; validate:content "Content OK — 87 file(s): 892 events, ... 69 laws, ...".
Assumed: none. Next: waits for owner approval of the two proposals (C-S-03 mortality, C-M2-02 fertility).

### 2026-12-19 21:15 — Session summary (Agent C, unattended run)
Done this session:
- C-S-03: proposal for a `mortality` pack kind with source notes, PR #4 https://github.com/snoah986/lifespan/pull/4 — BLOCKED(proposal).
- C-S-01: 40 new early-childhood events (ages 0–4) in content/events/childhood_2.json; counts 0-4: 102, 5-10: 117, 11-15: 112, 16-18: 260, total 425; romance_first_meeting weight 19→21 to hold the romance deck share ≥5%; observer 200 lives: all 40 new events fired, ever married 43.5%; PR #5 https://github.com/snoah986/lifespan/pull/5 — REVIEW.
- C-M2-01: content/laws/uk_inheritance_laws_1.json (9 England and Wales inheritance/intestacy laws, 1926–2023) + SOURCES_uk_inheritance_laws_1.md (15/15 CONFIRMED); HANDOFF For A about the england_wales activation gap (src/world/countries.ts:73); PR #6 https://github.com/snoah986/lifespan/pull/6 — REVIEW.
- C-M2-02: proposal for a `fertility` pack kind + ONS source notes, branch feat/c-c-m2-02-proposal, PR opened — BLOCKED(proposal).
Blocked / waiting:
- C-S-02 waits on A-S-01 (never-firing event list in HANDOFF.md For C — not posted yet).
- C-S-03 BLOCKED(proposal) — PR #4.
- C-M2-02 BLOCKED(proposal) — branch feat/c-c-m2-02-proposal.
Remaining TODO in lane C: C-M2-03 (Will, funeral and heirloom events and text) — not started.
### 2026-12-19 — C-PT-01 — REVIEW

Did: Added 42 era-neutral early-childhood events (ages 1–5) in `content/events/early_years_4.json` so the 0–18 deck reaches 286 events with 105 in the 0–4 band (was 244 events, 63 in 0–4); added `src/content/childhoodCoverage.test.ts` pinning 250+ total, 100+ per band and 5+ per age 0–18.
Files: `content/events/early_years_4.json`, `src/content/childhoodCoverage.test.ts`, `docs/agents/BOARD.md`, `docs/agents/PLAYTEST_BUGS.md`.
Checks: `npx vitest run src/content/childhoodCoverage.test.ts src/content/eraPacks.test.ts` → 13 passed; `npm run validate:content` → Content OK — 88 file(s), 934 events. `npm run typecheck` red on another lane's uncommitted `minimumAge` work; not touched by this ticket.
Assumed: coverage test in `src/content/` because `vitest.config.ts` only includes `src/**` and `tools/**`.
Next: C-PT-02.

### 2026-12-19 — C-PT-02 — BLOCKED(HANDOFF A)

Did: Located the repeated children's football text in `src/systems/football.ts:405-415` (`Derby v`, "singing about you all week", "notebook on the touchline", "Cold morning, half-time oranges"). This is Agent A's folder, so wrote exact requirements in HANDOFF For A and did not edit `src/`.
Files: `docs/agents/HANDOFF.md`, `docs/agents/BOARD.md`, `docs/agents/PLAYTEST_BUGS.md`.
Assumed: none.
Next: C-PT-03.

### 2026-12-19 — C-PT-03 — REVIEW (content parts; engine handoff for Black Maria)

Did: Replaced 1950s props in ungated cards: `wet macintoshes`/`eiderdown` → `rain-damp coats`/`duvet` (`content/events/childhood_1.json`), `flask of tea` → `bottle of squash` (`content/events/early_years_3.json`), and made `daily_bad_night`'s "conversation from 2014" a relative alternative (`content/events/daily_pulse_2020s.json`). Added `src/content/playtestTextFixes.test.ts`. Black Maria in `src/paths/crime.ts:1433` handed to A.
Files: `content/events/childhood_1.json`, `content/events/early_years_3.json`, `content/events/daily_pulse_2020s.json`, `src/content/playtestTextFixes.test.ts`, docs.
Checks: `npx vitest run src/content/playtestTextFixes.test.ts src/content/childhoodCoverage.test.ts src/content/eraPacks.test.ts` → 17 passed; `npm run validate:content` → Content OK — 88 file(s), 934 events.
Assumed: none.
Next: C-PT-04.

### 2026-12-19 — C-PT-04 — BLOCKED(HANDOFF A) (content fixes done)

Did: Removed duplicate smell/boiled milk from `first_day_nursery_gate`; replaced `Patriot_Eagle_88` with `Civic_Badger_52`; converted 612 event titles to sentence case across `content/events/*.json|yaml` (preserving proper nouns/acronyms; template titles fixed in `statecraft_2020s.json`). GCSE options label (`src/engine/schooling.ts:449`) and Armed Forces letter (`src/engine/pipelines.ts:156`) handed to A.
Files: `content/events/*` (27 packs), `src/content/playtestTextFixes.test.ts`, docs.
Checks: same 17 vitest tests passed; `npm run validate:content` passed.
Assumed: proper-noun list curated for title sentence-casing; engine-side text fixes need A.
Next: C-PT-05.

### 2026-12-19 — C-PT-05 — REVIEW

Did: Wrote `docs/agents/SOURCES_c_pt_05.md` with sourced, confidence-tagged data for A-PT-02 (RPA 1947/1973/2013/2015 and NY/German age rules), A-PT-06 (UK NMW youth/apprentice rates 1999–2027, UK NES youth earnings 1979–1988, NY minimum wage 1960–2026, German apprentice pay anchors), A-PT-03 (UK youth justice timeline and YJB 2022/23 + 2024/25 stats, NY Raise the Age and juvenile dispositions, German JGG/StGB), and A-PT-09 (London ONS 2024/25 rents for all 33 boroughs and 30 game neighbourhoods; NYC 2021/2023 NYCHVS borough medians; Berlin 2024 IBB offer rents and BBU existing rents by Bezirk; era backcast rule marked ASSUMED/low). Added `src/content/sourcedData.test.ts`. Ran a separate verifier agent: 228 confirmed, 6 wrong, 9 doesn't say, 0 unreachable; corrected/narrowed all 15 items and replaced Berlin 2026 median source with the official press release.
Files: `docs/agents/SOURCES_c_pt_05.md`, `src/content/sourcedData.test.ts`, `docs/agents/BOARD.md`, `docs/agents/PLAYTEST_BUGS.md`, `docs/agents/HANDOFF.md`, `docs/agents/LOG_C.md`.
Checks: `npx vitest run src/content/sourcedData.test.ts src/content/playtestTextFixes.test.ts src/content/childhoodCoverage.test.ts src/content/eraPacks.test.ts` → 23 passed; `npm run validate:content` → Content OK — 88 file(s), 934 events; `npm run typecheck` → exit 0.
Assumed: older-era per-district rents are low-confidence backcasts from 2024/25 district anchors and citywide curves because official district rent data only starts in the 2020s; content test lives in `src/content/` for the same vitest reason as C-PT-01.
Next: C-CR-01.

### 2026-12-19 — C-CR-01 — REVIEW

Did: Wrote three sourced area-history briefs for 1945–2026 in `docs/research/crime/`: `london_area_history.md` (8 eras, dock closures/estates/1980s unemployment/knife and county-lines eras), `new_york_area_history.md` (8 eras, urban renewal/fiscal crisis/South Bronx fires/crack/Rockefeller/stop-and-frisk/gentrification) and `berlin_area_history.md` (9 eras, division/guest workers/squats/reunification/Neukölln/gentrification). Every figure carries a source id, URL and confidence; no real gangs or criminals named. Removed two unsupported NY placeholder claims and unused source rows.
Files: `docs/research/crime/london_area_history.md`, `docs/research/crime/new_york_area_history.md`, `docs/research/crime/berlin_area_history.md`, `src/content/researchDocs.test.ts`, docs.
Checks: `npx vitest run src/content/researchDocs.test.ts` → 9 passed; `npm run validate:content` → Content OK — 88 file(s), 934 events.
Assumed: 1945–79 district rent/crime detail stays low confidence where no district series was opened; qualitative 1950s–60s crew patterns stay design assumptions.
Next: C-CR-02.

### 2026-12-19 — C-CR-02 — REVIEW

Did: Wrote `london_turf_cells.md` (20 postcode-district cells), `new_york_turf_cells.md` (20 NYPD precinct cells) and `berlin_turf_cells.md` (20 Ortsteil/Kiez cells), each mapped to the game's 30/24/26 neighbourhoods with sources and confidence. Flagged that London outer cells rely on game class tags and Berlin locality details are medium/low until boundary files are checked.
Files: `docs/research/crime/london_turf_cells.md`, `docs/research/crime/new_york_turf_cells.md`, `docs/research/crime/berlin_turf_cells.md`, docs.
Checks: same batch.
Assumed: precinct-sector and postcode-boundary edge cases can be refined when X-CR-01 defines the cell schema.
Next: C-CR-03.

### 2026-12-19 — C-CR-03 — REVIEW

Did: Wrote `uk_justice_extensions.md` (12 suggested entries), `us_ny_justice_extensions.md` (14) and `germany_justice_extensions.md` (12) with effective dates, nearest existing rule enum, suggested game-tuning effects and confidence. Noted that `rule` values are provisional until X-CR-01 adds youth/weapons/enterprise fields; `mandatoryMinimumMonths` for life/three-strikes/Rockefeller are game abstractions.
Files: `docs/research/crime/uk_justice_extensions.md`, `docs/research/crime/us_ny_justice_extensions.md`, `docs/research/crime/germany_justice_extensions.md`, docs.
Checks: same batch.
Assumed: no edits to `content/justice/` until the X-CR-01 schema lands.
Next: C-SP-01.

### 2026-12-19 — C-SP-01 — REVIEW

Did: Wrote `docs/research/sport/sport_packs.md` (319 lines, 34 opened sources): UK football, rugby union, athletics and boxing; German football and handball; US basketball. Each sport has skill-word vocabulary, age-curve anchors, era-by-era competition structure, transfer/contract rules, confidence tags and a source table with exact quotes/cells. Real leagues/institutions may be used; game clubs stay invented. Added the sport docs to `src/content/researchDocs.test.ts`.
Files: `docs/research/sport/sport_packs.md`, `src/content/researchDocs.test.ts`, docs.
Checks: `npx vitest run src/content/researchDocs.test.ts src/content/lifePagesGrammar.test.ts src/content/loader.test.ts` → 26 passed; `npm run validate:content` → Content OK — 91 file(s), 86 grammar rules.
Assumed: rugby senior peak age stays low (no study opened); handball transfer-window dates and reunification-era East German club integration marked low; US track/baseball/American football were outside the brief even though they exist in `content/sports/us_sports_pathways.json` and need a follow-up.
Next: C-FM-01.

### 2026-12-19 — C-FM-01 — REVIEW

Did: Wrote three sourced fame research briefs: `phones_platforms.md` (136 lines, 20 sources; device eras 1945–2026, platform launch/fade/feature anchors with UK/US/Germany notes and parody-name reminder), `press_by_era.md` (200 lines, 21 sources; press era map, real outlet list for parody mapping, media-law timeline) and `item_prices_by_era.md` (184 lines, 24 sources; UK ONS staples 1950–2024, UK retail anchors, US BLS 1980–2024, German DM-era anchors and Destatis context, CPI trends). Added the three docs to `src/content/researchDocs.test.ts`.
Files: `docs/research/fame/phones_platforms.md`, `docs/research/fame/press_by_era.md`, `docs/research/fame/item_prices_by_era.md`, `src/content/researchDocs.test.ts`, docs.
Checks: same batch.
Assumed: German C-Netz exact start year (1985 vs 1986) is medium; undated outlet lists are medium for era existence only; no official German 2020s nominal item prices or UK album/laptop nominal prices were sourced, so those use Destatis/ONS index trends; real platform/outlet names are research facts only and packs must use parody names (C-FM-02/03).
Next: C-LP-01.

### 2026-12-19 — C-LP-01 — REVIEW

Did: Wrote `content/grammar/life_pages_doors.yaml` (26 rules, one per starter + notable career, with era and region variants), `life_pages_chapters.yaml` (9 chapter title + summary pairs: childhood, school, first job, family, football, fame, crime, later, closing) and `life_pages_health.yaml` (12 word/line rules for body, mind, stress, sleep, appetite, paranoia, addiction, vices, doctor, therapy, fitness and recovery; no numbers). Added `src/content/lifePagesGrammar.test.ts` (5 tests). Registered the 56 future runtime rules in `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` because validator flags unreferenced rules until A-LP-01/B-LP wire them.
Files: `content/grammar/life_pages_doors.yaml`, `content/grammar/life_pages_chapters.yaml`, `content/grammar/life_pages_health.yaml`, `src/content/lifePagesGrammar.test.ts`, `src/content/parse.ts`, docs.
Checks: 26 focused tests passed; `npm run validate:content` → Content OK — 91 file(s), 86 grammar rules; typecheck passed.
Assumed: rule names are the proposed interface (`door_offer_<career>`, `chapter_title_<stage>`, `chapter_summary_<stage>`, `health_*`) until X-LP-01 lands; door texts avoid opener names so A-LP-01/B-LP supply the NPC, cost and expiry; `src/content/parse.ts` allowlist is a minimal lane crossing to be removed once runtime calls exist.
Next: write HANDOFF and stop; remaining C rows are blocked on X-contracts or handoffs to A.

## World systems research — content/c-ws-01 (C-WS-01)

Added `docs/research/world/` with a README index and six sourced briefs: wars 1945–2026 (goals and endings),
UK/US/German military ranks and service rules, courts and judges, elections and parties, intelligence history,
and sanctions history. Every brief has a source table with URLs and confidence levels; low-confidence or
contested items are marked in the text.

C-WS-02 stays BLOCKED(X-WS-01): contracts are in REVIEW but the row says BLOCKED, so no parody names or
grammars were written. Next step after unblocking: turn the research into `content/grammar/world_*.yaml` and a
fictional-names pack (parties, firms, operations, units).

Checks: `npm run typecheck`, `npm test`, `npm run validate:content` in the `content/c-ws-01` worktree.

## World systems names and grammars — content/c-ws-02 (C-WS-02)

Checked the C-WS-02 block: X-WS-01 is REVIEW and its contracts (`22ebee8`) are merged into `origin/main`
(`src/contracts/actions.ts`, `incidents.ts`, `economy.ts`, `src/engine/actions.ts`, schemas, resolver tests).
The block was out of date, so C-WS-02 moved to REVIEW. The branch also carries the C-WS-01 research from
`content/c-ws-01` (already REVIEW) as its source.

Added eight grammar packs:
- `content/grammar/world_names.yaml`: fictional party, extremist party, firm, operation, unit and asset names.
- `content/grammar/world_case_files.yaml`: case summaries, prosecution and defence lines, accused-lawyer choice,
  and one evidence note per `EVIDENCE_KINDS` value.
- `content/grammar/world_rulings.yaml`: verdicts matching `VERDICTS`, sentence lines and appeal results.
- `content/grammar/world_briefings.yaml`: mission openings, cover stories, assets, lawful and unlawful methods
  (unlawful lines name consequences), debriefs.
- `content/grammar/world_war_reports.yaml`: monthly report, supply, morale, casualties, home front, refused and
  unlawful orders.
- `content/grammar/world_peace_terms.yaml`: terms, signing, rejection, aftermath.
- `content/grammar/world_campaign_speeches.yaml`: opening, platform, attack, authoritarian note, closing.
- `content/grammar/world_inbox_results.yaml`: Inbox titles and result bodies for Law, Military, Spy, War,
  Politics and Business.

Added `src/content/worldGrammar.test.ts` (6 tests) and registered the 69 future runtime rules in
`RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` (same pattern as C-LP-01; remove once A-WS/B-WS call them).
No digits in prose, no graphic detail, real public institutions allowed, all parties/firms/units/operations
fictional.

Files: `content/grammar/world_*.yaml` (8 packs), `src/content/worldGrammar.test.ts`, `src/content/parse.ts`,
docs. Checks: `npm run validate:content` -> Content OK (103 files, 163 grammar rules); `npm run typecheck`;
`npm test`.
Assumed: rule names are the proposed interface for A-WS/B-WS until handlers call them. Next: C rows blocked on
handoffs to A; no further unblocked C-WS row.

## World grammars matched to handlers — content/c-ws-03 (C-WS-03)

Matched the text rules to the A-WS-05/06/07 handlers without editing them. Branch `content/c-ws-03` from main
`f199ee7` in `.worktrees/c-ws-03`.

Added:
- `content/grammar/world_military_lines.yaml` (14 rules): enlist, posting, promotion, command, passed over, and
the training, deployment, gathering and covert results from `military.ts` and `service.ts`, plus leak and
retirement lines.
- `world_rulings.yaml`: `ruling_appeal_sentence_reduced`, `ruling_appeal_conviction_quashed` (`lawBench.ts`).
- `world_briefings.yaml`: clear board, war mission, era-based historical mission (`years` variants 1939–2026),
tension mission, asset recruit, failed debrief, lawful/unlawful blown debrief, exposure incident summary
(`spy.ts`).
- `world_inbox_results.yaml`: enlisted, passed over, operation done and spy briefing bodies.
- Registered the 29 new rules in `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` next to the 69 C-WS-02 names;
both blocks come out as A wires the handlers.
- `docs/research/world/content_map.md`: handler / outcome → rule table with line numbers on `origin/feat/a-ws-07`,
and a HANDOFF For A entry with the same mapping. No handler files were changed (Agent A owns them).
- `src/content/worldGrammar.test.ts`: new pack and rules added to `PACK_FILES`/`REQUIRED`; unlawful blown line
checked for a named consequence.

Assumed: rules hold static prose only, so handlers keep ranks, labels, targets and figures around the rule text.
Next: wait for A to call the rules, then remove the allowlist blocks with C-WS-04..07 rows.

## law.ts case-file lines — content/c-ws-03 (C-WS-03 follow-up)

Added the remaining plain English lines from `src/systems/law.ts` (A-WS-04 ladder) to the packs, without editing
any handler. Branch `content/c-ws-03` in `.worktrees/c-ws-03`.

- `content/grammar/world_case_files.yaml` +18 rules: evidence review (`case_file_review_strong`/`_useful`/`_thin`),
  tactic (`case_file_tactic_settle`/`_plea`/`_trial`), witness (`case_file_witness_call`/`_discredit`/`_skip`),
  leverage (`case_file_leverage_legal`/`_aggressive`/`_bribe`), results (`case_file_result_plea`/`_settled`/`_won`/
  `_lost`/`_struck_off`). Unlawful lines (discredit, aggressive, bribe) name their costs (ethics, heat, exposure,
  tribunal or court). No digits, no graphic detail.
- `src/content/parse.ts`: the 18 rules added to `RUNTIME_GRAMMAR_ROOTS` in the C-WS-03 block (116 world rules in
  total; remove each name when A calls it).
- `src/content/worldGrammar.test.ts`: 18 rules added to `REQUIRED`; consequence check added for the bribe and
  discredit lines.
- `docs/research/world/content_map.md`: new `src/systems/law.ts` section (handler, line, rule); refusals and tags
  recorded as staying in code.
- `docs/agents/HANDOFF.md`: For A entry with the line-to-rule mapping; `BOARD.md` C-WS-03 title updated.

Assumed: `case_file_result_struck_off` holds a verb phrase ("is struck off...") so the handler prefixes the
player's name. Checks: `npm run validate:content`, `npm run typecheck`, focused `worldGrammar.test.ts`.

## Modern event coverage — content/c-modern-events (2026-12-27)

### 2026-12-27 — Modern event coverage audit and school-years pack
Did: audited eligible content events with `isEligible` by city, year and age stage (nominal ages 3/9/15/35/70). Childhood and adolescence were thinnest at 2000 and 2010 (London childhood 26 at 2000 vs 29 at 1990; 21 at 2010 vs 25 at 2005). Added 21 distinct events in `content/events/modern_school_years.yaml` (11 childhood, 10 adolescence; years.from 2000–2022; city gates on `primary_tests_letter`, `mock_exam_progress_wall`, `test_prep_course_leaflet`; no tags). Added `src/content/modernCoverage.test.ts` (6 tests). No historical pack edited; EVENTS_PER_YEAR unchanged.
Counts after (London / New York, childhood, adolescence): 2000 29/28 and 34/32; 2005 30/29 and 34/32; 2010 30/30 and 36/34; 2020 30/30 and 39/37; 2026 30/30 and 40/38.
Checks: see PR body.
Next: none.
