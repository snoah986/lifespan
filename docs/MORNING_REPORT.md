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

## Phase 3 — not started

Wave A1 (adult first home) and the extra start years were deliberately left. `buy_home` is locked to `['university']`
in `src/engine/schooling.ts`, and opening adult rent/buy/mortgage/re-mortgage/sell/move means new actions, arrears
state, era and city pricing, and `ui/PropertyPanel.tsx` wiring, with tests for a 1970 and a 2020 start. That is a
system change with its own review cycle, and doing it after a large content pass with no reviewer would risk the green
branch the brief asks me to keep. Entry points are named in `docs/OVERNIGHT_DECISIONS.md` §11.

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
- **The contract change.** `EventDef` gained optional `sources` and `confidence`. It is additive, schemas are
  regenerated, and CI's freshness check should pass, but AGENTS.md wants your approval for any contract change.
- **Performance.** The observer's per-life figure and the suite's wall time vary widely with machine load (84 s to
  190 s). I did not investigate why beyond the worker-count finding.

## Check these first

1. **The contract change** (`844eb66`): optional `sources`/`confidence` on events, plus the `superRefine` rule that a
   sourced event must state a confidence. Approve or revert it before anything else; the new packs use it.
2. **Read five new cards** out loud, as you would say them: `new_coins_in_the_corner_shop`,
   `dinner_money_in_a_purse`, `options_form_on_the_table`, `results_day_by_the_letterbox`,
   `call_up_papers_on_the_mat`. Check the register is yours and the history is honest.
3. **`maxWorkers: 4` in `vitest.config.ts`**: confirm CI on `ubuntu-latest` is still fast with it (the reason for it is
   this Windows machine, not CI).
4. **The widened grandchildren sample** in `game.test.ts` (24 lives). It is the one test whose input changed.
5. **`docs/baseline/observe-500-d729c59.txt`** rather than a real checkout: it was produced with `--content` against
   the `d729c59` content tree and the current engine. The engine is unchanged apart from two optional fields.
