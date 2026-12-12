# Status — 2026-12-12

Branch `claude/eventpass-2026-12-12`, cut from `claude/dazzling-heisenberg-t187q3` at `d729c59`. `main` is untouched.

## Green

| Check | Result |
|-------|--------|
| `npm run typecheck` (both passes) | exit 0 |
| `npm test` | 141 files, 1245 tests, exit 0, 74–108 s |
| `npm run validate:content` | 72 files, 852 events |

## What the branch now has

- **A housing lifecycle for adults**: rent, buy with a deposit and a mortgage inside the era's income multiple,
  remortgage, sell, move; monthly payments over a real term; arrears, repossession and eviction as consequences the
  player reads (`src/systems/housing.ts`, `ui/PropertyPanel.tsx`).
- **Six start years**: 1950, 1970, 1990, 2005, 2020, 2026, each with its own money, exams, university scheme, street
  palette and economy (`src/engine/creation.ts`).
- **852 events**, 138 of them added in this pass, with sources and confidence on the dated ones.
- **A test suite that runs in under two minutes** on this Windows machine instead of timing out.

## Partial or not verified

- **Housing UI**: the panel compiles and the logic under it is tested; nobody has clicked through it in a browser.
- **Moving for an owner**: an owner must sell first. Only the rental path moves directly.
- **Tone and facts**: no human has read the new cards aloud, and the sources were not opened during the pass.
- **Observer coverage of era-closed events**: see the numbers in `docs/MORNING_REPORT.md`.

## Needs the owner

- Nothing blocking. The event contract change (`sources`, `confidence`) was approved on 2026-12-12.
