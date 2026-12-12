# Overnight log — event coverage pass (2026-12-12)

Branch `claude/eventpass-2026-12-12`, cut from `claude/dazzling-heisenberg-t187q3` at `d729c59`.
Judgement calls are in `docs/OVERNIGHT_DECISIONS.md`. Owner decisions in `docs/DECISIONS.md` are untouched.

## Orientation (how this repo actually works)

1. **The loop.** A life is a `Game` (`src/engine/game.ts`) over an immutable-ish `LifeState` (`src/engine/state.ts`).
   `Game.start(createLifeState(seed, opts, content), content)` builds the world; `advance('step'|'next'|'year')` moves
   the clock and returns `{ steps, stoppedBy }`; a pending card lives in `game.currentCard`; `choose(id)` resolves a
   choice into an outcome, `acknowledge()` clears the card. `playToEnd(game, policy)` is the headless driver used by the
   tests and the observer.
2. **Where state lives.** All persistent simulation state is one serialisable `LifeState`: player, NPCs (never deleted,
   frozen at death), event history and cooldowns, economy/world, paths, ledgers, inbox, log, annals. `game.save()` is the
   canonical snapshot string, so a save/load round trip is compared by string equality in the tests.
3. **How content flows.** `content/**/*.json|yaml` → `src/content/parse.ts` (Zod schema + cross-pack checks) →
   `src/content/loader.ts` (fs) → `content.events: Map<id, EventDef>` → `src/engine/events.ts` (`isEligible` filters on
   stage/age/years/city/`when`/cooldown, `pickContentEvent` weights the rest, `applyEffects` mutates the sim). Grammar
   rules resolve `{{...}}` through `src/writing/`.
4. **Content is data.** Events never call engine code; they only set `when` conditions, `roles` and `effects`. New
   behaviour needs an effect type in the contract, so content work stays inside `content/`.
5. **Tests.** Vitest, colocated `src/**/*.test.ts(x)` plus `tools/**`. Pure-engine tests drive `Game`/`playToEnd`
   headlessly; UI panels are rendered with `renderToStaticMarkup` and asserted on markup. Content packs are tested by
   loading the real `content/` directory, not fixtures.
6. **Determinism.** Every rollout uses seeded streams from `src/engine/rng.ts`; no `Math.random()`/`Date.now()` in
   gameplay. Cosmetic work (street art, text variants) uses its own stream, so it cannot shift a gameplay roll.
7. **Money.** `bigint` minor units via `src/engine/money.ts`; content writes `old_pence` (before 15 Feb 1971), `pence`
   after, `cents` for the US, always with a `year`.
8. **Commands.** `npm run typecheck` (two passes), `npm test`, `npm run validate:content`, `npm run observe -- --lives N`,
   `npm run schemas` (only when a contract file changes).
9. **On this Windows machine** the suite was very slow before this pass (16 timeouts, 298 s). Timeouts are sized per
   test now; see the baseline section below.
10. **Rules that bite.** Do not edit `docs/DECISIONS.md`; do not change contract files without an additive change plus
    regenerated schemas; never weaken a test to make it pass.

## Baseline (before any change)

Recorded on `claude/dazzling-heisenberg-t187q3` at `d729c59`, 2026-12-12. Files in `docs/baseline/`.

- `npm run typecheck`: **pass** (both passes).
- `npm test`: **fail** — 16 tests timed out, no assertion failures.
- `npm run validate:content`: **pass**.
- `npm run observe -- --lives 500`: see `docs/baseline/observe-500-d729c59.txt`.
- Eligible events per stage (every `stages` entry counted): early childhood **7**, childhood **16**,
  adolescence **55**, adulthood **659**, old age **529**. Total 714. One event has category `history`.
