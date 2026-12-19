# Agent A log

Newest entry last. Format: see docs/FREEBUFF_PROMPTS.md, shared rules §9.

### 2026-12-19 — A-M2-02 — IN PROGRESS (code complete, checks green)
Did: Fixed the float round-trip in `willPreview` (BigInt amounts, last row gets the remainder so preview sums to the estate). Added `intestacyHeirs(sim)` reading active laws (primogeniture / spouse-share tags) with a children-first default, and `settleEstate` now uses it. Added `ensureWill(sim)` and wired it into birthdays (every year), marriage (`marry`), and childbirth (`have_child` and `bond: child` effects). Routed the `sign_will` content effect through `makeWill` so shares/reactions stay consistent. Exported new helpers from `src/systems/estate.ts`.
Files: src/systems/estate.ts, src/engine/events.ts, src/engine/game.ts, src/systems/storyBeats.ts, docs/agents/BOARD.md, docs/agents/LOG_A.md.
Checks: typecheck pass; npm test 155 files / 1297 tests pass; validate:content 87 files OK. Observer (50 lives, seed demo): Legacy records 0.04 descendants per life · wills 84.0% (was 2.0%).
Assumed: Intestacy law detection uses id/tag keyword matching (primogeniture, intestacy_spouse, spouse_inherits, community_property, dower, curtesy, spousal) until C-M2-01 delivers structured packs; default remains living children. Auto-draft uses spouse + children equally; no property/illness triggers added to avoid circular imports.
Next: Set BOARD row to REVIEW and open PR `feat/a-m2-02-wills` after pushing. Continue A-M2-03 (descendants) on its own branch once merged.
