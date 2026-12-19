# Handoffs
## main is red
## For A
- C-PT-02 (children's football writing, `src/systems/football.ts:405-415`): age-band matchday text. Under-8/under-10 cards must not mention scouts, notebooks, derbies, away ends or "singing about you all week"; replace `Derby v` label with age-appropriate fixture label (`Kickabout`, `Under-10s match`, etc.). Use `sim.rng.events.pick` over 3+ variants per scenario (level/leading/chasing) per age band; keep `f.matchday` resolution working. Update `src/systems/footballCareer.test.ts:66` which currently expects `Derby v Testford Town`, and add a test that under-8 cards contain none of: scout, notebook, derby, away end, singing.
- C-PT-03 (`src/paths/crime.ts:1433`): `{{uk:Black Maria|us:squad car}}` fires in 2041. Gate "Black Maria" to UK before ~1970 or replace with `police van` for later eras.
- C-PT-04a (`src/engine/schooling.ts:449`): GCSE label is `Choose subjects` and a single focus option; playtest showed "Choose subjects: Maths". Change label to `Choose your GCSE options` and return a real set of subjects in the outcome text (e.g. for maths: "maths, further maths, physics and a language"). Keep `sc.focus` contract unchanged.
- C-PT-04b (`src/engine/pipelines.ts:156`): Armed Forces letter says `(Career tab: Other lives)`; no such tab. Change to `(Work → Career → Armed Forces & Intelligence)`.
## For B
## For C
- C-PT-01 and C-PT-03 content tests live in `src/content/childhoodCoverage.test.ts` and `src/content/playtestTextFixes.test.ts` (ASSUMED lane crossing: vitest only runs `src/**` and `tools/**`); content packs stay in `content/`.
## For the owner
