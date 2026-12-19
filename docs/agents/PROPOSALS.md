# Contract proposals (owner approves; Claude Code or Agent A applies, then runs npm run schemas)
### 2026-12-19 — C — new pack kind "fertility" + unit "children_per_woman_x100" · docs/agents/SOURCES_uk_fertility.md
Why: C-M2-02 needs UK fertility by decade for the generations work (descendants, A-M2-03). No existing pack kind or metric covers it: the economics schema's `metric` enum holds only money, price and economic rates (average_weekly_earnings … unemployment_rate, bank_rate), and its units are currencies, basis_points and index_x1000. Fertility is a demographic rate in children per woman, not money.
Diff: add a new pack kind `fertility` (not economics). One file = one (country, measure, age_band) series; points are years or decades. Fields: `kind: "fertility"`, `id` (e.g. `uk_total_fertility_rate`), `country` (UK/US/DE), `measure` (`total_fertility_rate` or `age_specific_fertility_rate`), `age_band` (only for age-specific series: `under_20`, `20_24`, `25_29`, `30_34`, `35_39`, `40_plus`), `points[{year, value, unit, sources, confidence}]`. Unit `children_per_woman_x100`, an integer = children per woman × 100 (so 2.93 is 293, 1.41 is 141). File location `content/fertility/<id>.json`; new schema `docs/schemas/pack.fertility.schema.json`.
Used by: C-M2-02 (first pack written against it) and A-M2-03 descendants. Nothing reads fertility today (grep finds only the event id `life_fertility` in content/events/life_streets_2020s.json).
Status: OPEN — research notes started (sources opened this session); needs owner approval + `npm run schemas` before any fertility pack is written.

### <date> — <agent> — <file>
Why: … · Diff: … · Used by: … · Status: OPEN
