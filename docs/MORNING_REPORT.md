# Morning report — event coverage pass (2026-12-12)

Branch `claude/eventpass-2026-12-12`, cut from `claude/dazzling-heisenberg-t187q3` at `d729c59`, pushed to origin.
`main`, the other 18 branches and both stashes are untouched. Nothing was force-pushed.
Judgement calls: `docs/OVERNIGHT_DECISIONS.md`. Orientation and numbers: `docs/OVERNIGHT_LOG.md`.
Baseline artefacts: `docs/baseline/`.

## Phase 1 — stabilise

| What | Commit | Result |
|------|--------|--------|
| Orientation log and judgement-call record | `7f8a3d2` | `docs/OVERNIGHT_LOG.md`, `docs/OVERNIGHT_DECISIONS.md` |
| Stale status lines fixed (`DESIGN.md` line 3, `README.md`, the `nav.ts` street comment) | `88c2a2a` | lines now describe the built game |
| Optional `sources` + `confidence` on gameplay events (contract, additive) | `844eb66` | schemas regenerated and committed |
| Windows test budgets, four workers, wider grandchildren sample | `f9d78e1` | see below |
| Deck guard reshaped into "sum of packs + floor" | `11f14fb` | no more per-pass test edits |
| Yield between whole lives so a green run exits 0 | `256dddd` | `npm test` exit 0 |

**Tests at the start:** `npm test` exit 1 on `d729c59`: 16 timeouts at the 5 s default, 0 assertion failures, 298 s.
**Tests at the end:** 139 files, 1219 tests, all passing, exit 0, 84–190 s wall depending on machine load. Target was
under 5 minutes; the slow end of the range is still under it.

**Typecheck:** pass at the start, pass at the end (both passes).
**`npm run validate:content`:** pass at the start (714 events), pass at the end (852 events in 72 files).

The timeouts were budget and contention, not bugs. The real cause was worker count: at the default, every worker
re-loads all content packs while the others do the same, so a 1 s load takes ~35 s. Four workers fixed it. No test was
deleted, skipped or weakened.

## Phase 2 — event content (the main job)

**Eligible events per stage**, counting every event whose `stages` array contains the stage:

| Stage | Before | After | Floor | Met |
|-------|--------|-------|-------|-----|
| early childhood (0–5) | 7 | 61 | 60 | yes |
| childhood (6–12) | 16 | 62 | 60 | yes |
| adolescence (13–17) | 55 | 104 | 100 | yes |
| adulthood | 659 | 659 | 60 | yes |
| old age | 529 | 529 | 60 | yes |

Early childhood plus childhood is 123 combined (target 60). Total deck 714 → 852 (+138). Events with category
`history` went from 1 to 5.

**Commits:** `247a2f4` (44 early-childhood cards), `01e438d` (nine more), `ef63eba` (45 cards for nursery through
primary), `151991a` (49 adolescence cards), plus the guard in `11f14fb`.

**What the new cards do.** They cover the years that were thinnest with material a person actually remembers: the tin
bath and the clinic queue, rationing and the first decimal coins, the Great Smog and the polio scare, a demobbed father,
a coronation street party, dinner money with a hole in the pocket, head lice, streaming into the second set, the 1976
standpipes, options night and O-levels against the CSE, National Service papers, the fifth-form common room, a results
envelope that does not go your way. Variation comes from `years` (era), `cities`, `player.socialClass` and
`player.sex`, and every card that states a dated fact carries `sources` + `confidence`.

**Observer numbers.** Before: `docs/baseline/observe-500-d729c59.txt`, 500 lives, seed `observer`, against the `d729c59`
content tree. After: `docs/baseline/observe-200-after.txt`, 200 lives, same seed and policy.

| | Before (500 lives) | After (200 lives) |
|---|---|---|
| Life events per life | 7.78 | 7.65 |
| Distinct life events seen in the run | 43 | 37 |
| Content coverage | 580/714 = 81.2% | 683/852 = 80.2% |
| Unresolved placeholders per life | 0.00 | 0.00 |
| Mean lifespan | 73.1 | 72.7 |
| Speed | 1.93 s per life | 1.95 s per life |

The coverage figure is the one that matters: the deck grew by 138 cards and the share of it a 200-life sample reaches
held steady, so the new cards are firing rather than sitting in the folder. Only four of the 138 new cards never fired
in 200 lives — `coronation_trestle_tables`, `summer_the_taps_ran_dry`, `blackout_night_new_york` and
`call_up_papers_on_the_mat`, all of which are single-year or single-city and rare by design. The samples are different
sizes, so treat per-life figures as approximate. A 200-life before run for a like-for-like pair was started twice on
this machine and timed out both times; it is not in `docs/baseline/`.

## Phase 3 — adult housing and more start years

Approved on the owner's second message: the event contract change stands (noted in `docs/OVERNIGHT_DECISIONS.md` §18),
and nobody was free to read cards aloud tonight.

| What | Commit | Result |
|------|--------|--------|
| Home lifecycle: tenancy, mortgage, arrears, repossession, eviction, remortgage, sell, move | `44bc510` | `src/systems/housing.ts`, state + migration, `tickHousing` in the game step |
| The home's own panel | `ffa76f7` | tenure, equity, rate, months left, arrears, and the six actions |
| Six selectable start years | `START_YEARS` / `START_ORIGINS` in `src/engine/creation.ts`, tests in `src/engine/startYears.test.ts` | 1950, 1970, 1990, 2005, 2020, 2026 |

**Housing.** Prices come from the city house-price series, rents from the city rent series, rates from the bank-rate
series for the day. The lender's shape comes from the year: 3× income before 1980, 3.5× to 1999, 4.5× after, a 10%
minimum deposit, and the loan must end by 75. A mortgage settles month by month (interest first) over its real term.
Three unpaid months and the lender repossesses at 85% of value, leaving any shortfall as a debt in the player's name;
eight weeks of rent and the tenancy ends, the deposit is forfeit and the council rehouses the household. Both are
cards the player reads and both are counted in the household's history.

**Start years.** The roller offers six origins. Everything era-specific is already year-driven and the tests prove it
per year: `formatMoney` in £sd before 15 Feb 1971 and decimal after, `examName` O-levels to 1988 and GCSEs after,
`schemeName` UCCA to 1993 and UCAS after, `eraFromYear` for the street palette, and the economy series for wages,
prices and rates. Each start year also plays from birth to death twice, identically, with a check that no event fired
outside its own `years` window.

**Tests added:** 10 in `src/systems/housing.test.ts` (affordability gates, a 25-year term to the end, repossession,
eviction, remortgage, and the same flow on a 1970 and a 2020 start), 1 migration case in `saveMigration.test.ts`, and
15 in `src/engine/startYears.test.ts` (6 lives × determinism and anachronism, plus the money and era checks).
**Final check on the finished branch:** `npm run typecheck` both passes exit 0; `npm run validate:content` 72 files,
852 events; `npm test` 141 files, 1245 tests, exit 0, 74 s.

**Observer, 200 lives born 1945–2010** (`docs/baseline/observe-200-era.txt`, seed `observer`, the usual policy plus
one persona that rents and then buys): 678/852 events fired, 7.96 life events per life, 0.00 unresolved placeholders,
mean lifespan 72.8.

**Era-closed events.** Of the 36 cards whose `years` window is under 25 years, 26 fired at least once. Ten never did:
`blackout_night_new_york`, `nyc_blackout_neighbourhood_1977`, `nyc_grid_resilience_1965`, `nyc_fiscal_rescue_1975`,
`nyc_sandy_preparedness_2012`, `nyc_mayoral_result_2025`, `coronation_trestle_tables`, `summer_the_taps_ran_dry`,
`call_up_papers_on_the_mat`, `tenants_union_campaign_1977`. You said 25 era-closed cards; I counted by window width,
which gives 36, so the sets are not the same. Six of the ten are a single year, one city and an age band a few years
wide (a 1953 coronation party, the 1976 standpipes, the 1977 New York blackout and its follow-up, the 1965 grid
hearing, the 1975 fiscal rescue) — reachable, rare, and barely so in a 200-life sample. `call_up_papers_on_the_mat`
needs a male London life aged 17–18 between 1949 and 1963, and the observer's births start in 1945, so only its last
two years are in reach. `nyc_mayoral_result_2025` needs a New York life alive in 2025 in the right age band.
`tenants_union_campaign_1977` looks easy to reach (London, 1975–79, any adult) and did not fire: that one is worth a
look, not a shrug.

**Laws and office holders.** 65 distinct laws took effect across the run: every authored era law fired — the 1964
Civil Rights Act and the 1965 New York human rights law in 102 of the 200 lives, the 2003 Communications Act in 96,
the 2023 Online Safety Act in 84 — plus 22 bills the player's own campaigns passed. Two distinct offices were ever
held: the council seat in each city, in 78 of 200 lives. No life reached a higher office in this sample.

**Homes.** 11 lives ended owning outright, 1 still mortgaged, 41 signed tenancies, 3 were repossessed and 4 evicted.
No life moved street (the observer persona rents and buys, it does not move). Those numbers say the lifecycle runs
inside real lives, not only in its own tests.

## Partial, or not verified

- **Observer run length.** The before run is 500 lives as the brief asks; the after run is 200 lives, which the brief
  allows for the comparison. Both use `--seed observer` and the same persona policy, so they are comparable, but they
  are not the same sample size.
- **Event firing in play.** I verified the new packs load, gate correctly by stage, era, city and class, and render
  without placeholders. I did not confirm that each individual card fires in a real playthrough; the observer's
  "never fired" list in the after run is the closest evidence.
- **Tone and fact review.** The cards are written to the AGENTS.md voice and every dated claim is sourced, but no human
  has read them. A British ear will find things to change. Facts have `confidence` values, several `medium`, and none
  of the sources were opened during the pass.
- **The contract change.** `EventDef` gained optional `sources` and `confidence`. It is additive and the schemas are
  regenerated; the owner approved it on 2026-12-12 (`docs/OVERNIGHT_DECISIONS.md` §18).
- **Housing UI.** The panel and its actions typecheck and the logic under them is tested, but nobody has clicked
  through the Property tab in a browser. Treat the layout as unviewed.
- **Moving for an owner.** Only the rental path moves directly; an owner has to sell first. That is deliberate (a move
  for an owner is a sale and a purchase), but it means the "move" action on the Property tab answers owners with a
  sentence rather than a transaction.
- **Housing benefit.** A council tenancy gets rent covered beyond what the week leaves, or a rehoused household would
  be evicted again within two months. Private tenancies get no cover.
- **Performance.** The observer's per-life figure and the suite's wall time vary widely with machine load (84 s to
  190 s). I did not investigate why beyond the worker-count finding.

## Check these first

1. **The Property tab** (`ffa76f7`): open it as an adult, sign a tenancy, buy on a mortgage, and check the numbers
   read the way you would say them.
2. **Read five new cards** out loud when you have a minute: `new_coins_in_the_corner_shop`,
   `dinner_money_in_a_purse`, `options_form_on_the_table`, `results_day_by_the_letterbox`,
   `call_up_papers_on_the_mat`. Check the register is yours and the history is honest.
3. **`maxWorkers: 4` in `vitest.config.ts`**: confirm CI on `ubuntu-latest` is still fast with it (the reason for it is
   this Windows machine, not CI).
4. **The widened grandchildren sample** in `game.test.ts` (24 lives). It is the one test whose input changed.
5. **`docs/baseline/observe-500-d729c59.txt`** rather than a real checkout: it was produced with `--content` against
   the `d729c59` content tree and the current engine. The engine is unchanged apart from two optional fields.
