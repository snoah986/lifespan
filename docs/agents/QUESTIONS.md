# Questions for the owner
### <date> — <agent> — <ticket>
Question: … · What I assumed meanwhile: … · Status: OPEN

## From Agent B — round 2 (feat/b-round2)

- **ASSUMED:** Playwright/browser is not installed in this workspace and no new dependency was added; UI rows are verified with vitest + `renderToStaticMarkup` + CSS/source assertions, not visual screenshots. If the project wants browser-level verification, add Playwright as a dev dependency and a separate UI job.
- **ASSUMED:** A's large-figure display rule (A-PT-06) was not present in HANDOFF when money display was fixed. Money uses the existing `formatMoney(..., { style: 'compact' })` and consistent `−£` for negatives; align with A's rule when it lands.
- **FOR A (engine):** `src/notable/engine.ts` still emits `(Score N.)` in generated result text (around lines 251 and 267). The UI now strips this tail from displayed result text (B-PT-04), but the engine should stop appending it at source so the log and other consumers do not carry raw numbers.
- **ASSUMED:** B-S-01 uses synthesised WebAudio cues and a quiet era music bed (no downloaded/Freesound assets), so no asset credits were added. Mute and volume live in localStorage and are shared by Start → Settings and in-game Settings.
- **ASSUMED:** B-S-02 puts Load / Delete (two-step confirm) / Ironman marker in Start → Settings. Loading an ended save opens the Chronicle.
- **ASSUMED:** B-S-03 adds a `help` page ("Help & glossary") under World. Terms are static plain-words entries in `src/ui/frame/glossary.ts`.
- **FOR A / B-M2-01:** A-M2 systems are not listed in HANDOFF.md; B-M2-01 is marked BLOCKED(A-M2 not delivered) and no A-M2 screens were built.
### 2026-12-19 — Agent A — A-PT-03
Question: which sourced youth record-spending periods and youth disposal names/dates should the justice packs carry? · What I assumed meanwhile: a 12-month default youth record-spending period when the active pack has no rule with `youth` in its id, and generic region wording for youth court and disposals (referral order, youth rehabilitation order, detention and training order; US and DE equivalents); sourced entries requested from Agent C in HANDOFF.md. · Status: OPEN

### 2026-12-19 — Agent A — A-PT-06
Question: what sourced youth and apprentice pay rates by era should the economics packs carry for the UK, US and Germany? · What I assumed meanwhile: under-18s earn 60% of the adult rate and 18–20 year-olds 80% for the same job; handoff to Agent C requests the sourced series. · Status: OPEN
