# Handoffs
## main is red
## For A
- C-CR-01/02/03 research is in `docs/research/crime/`: area history for London, New York and Berlin; turf cells (postcodes/precincts/Kieze); and justice pack extensions for UK, US/NY and Germany. Sources and confidence are on every entry. Use these when A-CR-02..07 unblock after X-CR-01; no `content/` packs were written yet.
- C-PT-05: sourced data for A-PT-02/03/06/09 is in `docs/agents/SOURCES_c_pt_05.md` (researcher + verifier passes; 15 non-confirmed items corrected/narrowed). It has RPA/age-rule dates, UK/NY/German youth and apprentice wage anchors, UK/US/German youth justice disposals, and per-district rents for London (33 boroughs, 30 neighbourhoods), New York (5 boroughs, 24 neighbourhoods) and Berlin (12 Bezirke, 26 neighbourhoods). Every figure has a source id and confidence. Use the 2024/25 anchors for A-PT-09 and mark older-era district values low confidence; see §4.4 for the backcast rule.
- C-PT-02 (children's football writing, `src/systems/football.ts:405-415`): age-band matchday text. Under-8/under-10 cards must not mention scouts, notebooks, derbies, away ends or "singing about you all week"; replace `Derby v` label with age-appropriate fixture label (`Kickabout`, `Under-10s match`, etc.). Use `sim.rng.events.pick` over 3+ variants per scenario (level/leading/chasing) per age band; keep `f.matchday` resolution working. Update `src/systems/footballCareer.test.ts:66` which currently expects `Derby v Testford Town`, and add a test that under-8 cards contain none of: scout, notebook, derby, away end, singing.
- C-PT-03 (`src/paths/crime.ts:1433`): `{{uk:Black Maria|us:squad car}}` fires in 2041. Gate "Black Maria" to UK before ~1970 or replace with `police van` for later eras.
- C-PT-04a (`src/engine/schooling.ts:449`): GCSE label is `Choose subjects` and a single focus option; playtest showed "Choose subjects: Maths". Change label to `Choose your GCSE options` and return a real set of subjects in the outcome text (e.g. for maths: "maths, further maths, physics and a language"). Keep `sc.focus` contract unchanged.
- C-PT-04b (`src/engine/pipelines.ts:156`): Armed Forces letter says `(Career tab: Other lives)`; no such tab. Change to `(Work → Career → Armed Forces & Intelligence)`.
## For B
## For C
- C-PT-01, C-PT-03/04 and C-PT-05 tests live in `src/content/childhoodCoverage.test.ts`, `src/content/playtestTextFixes.test.ts` and `src/content/sourcedData.test.ts` (ASSUMED lane crossing: vitest only runs `src/**` and `tools/**`); content packs stay in `content/`.
- C-PT-05: `docs/agents/SOURCES_c_pt_05.md` is a research/source file, not a content pack yet; when X-CR-01 lands the district rent data can feed packs.
## For the owner
