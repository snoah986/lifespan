# Handoffs
## main is red
- 2026-12-19 (Agent C): shared working tree has uncommitted A-PT-02 edits (`src/engine/ageRules.ts` etc.). `npm run typecheck` reports `minimumAge` not found in `src/notable/engine.ts:107`, `src/paths/fraud.ts:55`, `src/paths/syndicate.ts:52`. Not touched by C-PT-01.
## For A
## For B
## For C
- C-PT-01 test sits in `src/content/childhoodCoverage.test.ts` (ASS assumed lane crossing) because `vitest.config.ts` only runs `src/**/*.test.ts`; content packs remain in `content/`.
## For the owner
