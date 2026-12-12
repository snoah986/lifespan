# Overnight log — event coverage pass (2026-12-12)

Branch `claude/eventpass-2026-12-12`, cut from `claude/dazzling-heisenberg-t187q3` at `d729c59`.
Judgement calls are in `docs/OVERNIGHT_DECISIONS.md`. Owner decisions in `docs/DECISIONS.md` are untouched.

## Orientation (how this repo actually works)

1. **The loop.** A life is a `Game` (`src/engine/game.ts`) over one serialisable `LifeState` (`src/engine/state.ts`).
   `Game.start(createLifeState(seed, opts, content), content)` builds the world; `advance('step'|'next'|'year')` moves
   the clock and returns `{ steps, stoppedBy }`; a pending card lives in `game.currentCard`; `choose(id)` resolves a
   choice into an outcome, `acknowledge()` clears the card. `playToEnd(game, policy)` is the headless driver used by the
   tests and by the observer.
2. **Where state lives.** All persistent simulation state is that one `LifeState`: player, NPCs (never deleted, frozen
   at death), event history and cooldowns, economy and world, paths, ledgers, inbox, log, annals. `game.save()` is the
   canonical snapshot string, so a save/load round trip is compared by string equality in the tests.
3. **How content flows.** `content/**/*.json|yaml` → `src/content/parse.ts` (Zod schema + cross-pack checks) →
   `src/content/loader.ts` (fs) → `content.events: Map<id, EventDef>` → `src/engine/events.ts` (`isEligible` filters on
   stage, age, years, city, `when` and cooldown; `pickContentEvent` weights the rest; `applyEffects` mutates the sim).
   `{{...}}` in any text goes through `src/writing/`.
4. **Content is data.** Events set `when` conditions, `roles` and `effects`; they never call engine code. New behaviour
   needs an effect type in the contract, so content work stays inside `content/` (plus optional citations, below).
5. **Tests.** Vitest, colocated `src/**/*.test.ts(x)` plus `tools/**`. Engine tests drive `Game`/`playToEnd` headlessly;
   UI panels are rendered with `renderToStaticMarkup` and asserted on markup; content is tested by loading the real
   `content/` folder, not fixtures. `src/content/eraPacks.test.ts` is the guard for this pass.
6. **Determinism.** Every rollout uses seeded streams from `src/engine/rng.ts`. Cosmetic work (street art, text
   variants) has its own stream, so it can never shift a gameplay roll.
7. **Money.** `bigint` minor units in `src/engine/money.ts`; content writes `old_pence` (before 15 Feb 1971), `pence`
   after, `cents` for the US, always with a `year`.
8. **Commands.** `npm run typecheck` (two passes), `npm test`, `npm run validate:content`, `npm run observe -- --lives N`
   (`--content <dir>` points it at another content tree), `npm run schemas` (only when a contract file changes).
9. **On this Windows machine** the suite used to take 298 s with 16 timeouts. It is now green in about 100–190 s; see
   "Test timing" below for what changed and why.
10. **Rules that bite.** Do not edit `docs/DECISIONS.md`; a contract change must be additive, with `npm run schemas`
    and `docs/schemas/` committed; never weaken a test to make it pass.

## Baseline (before this pass)

On `claude/dazzling-heisenberg-t187q3` at `d729c59`, 2026-12-12. Files in `docs/baseline/`.

- `npm run typecheck`: **pass** (both passes).
- `npm test`: **exit 1** — 16 tests timed out at the 5 s default, no assertion failures, 298 s wall.
- `npm run validate:content`: **pass**, 714 events in 34 event packs.
- `npm run observe -- --lives 500`: `docs/baseline/observe-500-d729c59.txt`.

## Eligible events per stage

Counted the way the brief counts them: every event whose `stages` array contains the stage, read from the loader's map.

| Stage | Before (`d729c59`) | After | Change |
|-------|-------------------|-------|--------|
| early childhood (0–5) | 7 | 61 | +54 |
| childhood (6–12) | 16 | 62 | +46 |
| adolescence (13–17) | 55 | 104 | +49 |
| adulthood (18–64) | 659 | 659 | — |
| old age (65+) | 529 | 529 | — |
| **total deck** | **714** | **852** | **+138** |
| events with category `history` | 1 | 5 | +4 |

Adolescence passes the 100 floor and no stage is now under 60. Early childhood plus childhood is 123 combined (floor 60).

## What was added

Five packs, all `kind: events`, all passing `npm run validate:content`:

- `content/events/early_years_1.json` — 44 cards, ages 0–5: home birth and the tin bath, the clinic queue, sweetshops
  before and after Decimal Day, the Great Smog, the polio scare, a demobbed father, a coronation street party, the first
  fridge, the rent man, the tablet at the kitchen table, the fire escape, the yellow school bus.
- `content/events/early_years_2.json` — 22 cards that straddle nursery and primary school (3–8): the uniform shop,
  dinner money, a first best friend, a first funeral, a first lie, a redundancy notice in the hall, the 1976 standpipes.
- `content/events/early_years_3.json` — 23 cards, ages 6–12: school dinners, a canal in a heatwave, head lice, a tab at
  the corner shop, streaming and the second set, a school play, the after-school computer club, fireworks night.
- `content/events/adolescence_1.json` — 24 cards, ages 13–15: the first day at the big school, options night, O-levels
  versus the CSE, the first period, a friend who changes tables, parents arguing through the floorboards, a first note.
- `content/events/adolescence_2.json` — 25 cards, ages 16–18: results day, leaving at sixteen, the sixth form, the first
  interview, National Service papers, the UCAS form, the driving test, a party that got out of hand, the last summer.

Every card that states a dated fact carries `sources` and a `confidence`. See `src/engine/eventTypes.ts` for the small
additive contract change that made a citation possible on a gameplay card.

## Test timing (the Phase 1 fix)

The 16 timeouts were budget problems, not logic problems. Three changes, smallest first:

1. `testTimeout` and `hookTimeout` are 30 s globally in `vitest.config.ts`, and the whole-life tests state their own
   (90–150 s). No assertion changed.
2. `maxWorkers: 4`. This was the real cause: with the default (one worker per core) each worker re-loads 72 content
   packs while the others do the same, a 1 s load becomes 35 s, and the suite goes from ~90 s to ~300 s.
3. The grandchildren test plays 24 lives instead of 14 (new cards consume seeded draws, and 14 lives stopped producing
   a grandchild) and yields to the event loop between lives, because a 34 s synchronous block made vitest report a
   false "Timeout calling onTaskUpdate" on an otherwise green run — which exits 1.

Result: 139 files, 1219 tests, all passing, `npm test` exit 0, 84–187 s depending on machine load (108 s on the final
tree). Every previous run either timed out or exited 1 on a false pool error.

## What was not done

Phase 3 (adult first home, extra start years) was not started. Reasons and entry points are in
`docs/OVERNIGHT_DECISIONS.md` §11 and `docs/MORNING_REPORT.md`.
