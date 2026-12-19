# Contract proposals (owner approves; Claude Code or Agent A applies, then runs npm run schemas)

### 2026-12-19 — C — new pack kind "mortality" + metric "share_of_deaths_per_10000" · docs/agents/SOURCES_uk_mortality.md
Why: C-S-03 needs share-of-deaths by cause per age band per decade to feed `src/systems/health.ts:33-42` `pickCause` (weighted causes by age and year). No existing pack kind or metric covers this. The economics schema's `metric` enum is all money/rate indicators, and its `unit` enum is all money units; stretching it to a death-share metric would be wrong — the engine needs cause shares, not prices.
Diff: add a new pack kind `mortality` (not economics). One file = one (country, cause, age_band) series; points are decades. Fields: `kind: "mortality"`, `id` (e.g. `uk_heart_disease_45_64`), `country` (UK/US/DE), `cause` (one of the engine causes: heart_disease, cancer, stroke, pneumonia, dementia, road_accident, fall, other), `age_band` (0-4, 5-14, 15-29, 30-44, 45-64, 65-74, 75-84, 85+), `points[{decade_start, value, unit, sources, confidence}]`. Unit: `per_10000_deaths`, an integer = share of deaths × 10,000 so values stay whole numbers like the other packs. File location: `content/mortality/<id>.json`, one file per (country, cause, age_band) — e.g. `content/mortality/uk_heart_disease_45_64.json` holds the 1950s→2010s decadal share of deaths from heart disease among deaths aged 45–64 in England & Wales. New schema file: `docs/schemas/pack.mortality.schema.json`.
Used by: C-S-03 (first pack written against it); `pickCause` weights are era-aware already, so the pack informs the relative shape of cause shares by decade, not the absolute death probability (that stays `baseAnnualMortality` × `eraFactor`).
Status: OPEN — research done (sources opened this session); needs owner approval + `npm run schemas` before any mortality pack is written.

### <date> — <agent> — <file>
Why: … · Diff: … · Used by: … · Status: OPEN
