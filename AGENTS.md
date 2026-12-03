# AGENTS.md — LIFESPAN Development Rules

Rules for every AI assistant working on this repo (Claude Code, Freebuff, Gemini) and for humans too.
Read this first, then `docs/DECISIONS.md` and `docs/DESIGN.md`.

## 1. Project identity & source of truth

- **Game:** LIFESPAN — a multi-generational life simulation with BitLife's event-driven surface and Football Manager's
  systemic depth underneath. Real London and New York, birth years 1945–2010, continuing into a simulated future.
- **Target:** Windows 11 on a Lenovo Legion Go (gen 1, Z1 Extreme), docked. Responsive UI tuned for 1920×1080 and
  2560×1440, scaling cleanly to 2560×1600 and 4K. Keyboard + mouse primary; full gamepad navigation required.
- **Stack:** Electron (main process, file I/O, `better-sqlite3`, bundled `ffmpeg`), React + TypeScript (dashboard, Desk,
  Chronicle wiki), PixiJS (street view, maps, minigames, procedural art), Zod (runtime validation), `yaml`. TypeScript
  everywhere.
- **Document precedence:** `docs/DECISIONS.md` > `docs/DESIGN.md` > `docs/source/*` (legacy design docs).
- **`docs/DECISIONS.md` is append-only and owner-approved.** Never edit or delete existing rows. Add a new row only for
  a decision the owner has explicitly approved in conversation, and say so in the row.
- `docs/AI_WORKFLOW.md` describes which AI does what and has the prompts for each.

## 2. Architecture invariants (non-negotiable)

1. **Pure deterministic simulation core.** `src/engine/`, `src/world/`, `src/npc/`, `src/systems/`, `src/paths/`,
   `src/writing/` and `src/content/` contain **zero** React, Electron, DOM, `window` or PixiJS imports
   (`src/content/` may use `node:fs`). The contract files `src/minigames/types.ts` must stay pure too. The whole
   simulation runs headlessly in Node (`npm test`, `tools/`) and simulates a full life in seconds.
2. **Seeded RNG streams only.** Never call `Math.random()` (or use `Date.now()` for gameplay). Use the injected streams
   from `src/engine/rng.ts` (`creation`, `world`, `events`, `karma`, `npc`, `health`, `minigame`, `text`) so text
   variation or opening a UI panel can never shift a gameplay roll.
3. **Money is integers.** Use the `Money` type from `src/engine/money.ts` (bigint; GBP in 1/4800ths of a pound, USD in
   cents) — never floats. In content: `old_pence` (UK before 15 Feb 1971), `pence` (UK after), `cents` (US). Display
   only via `formatMoney` (£sd before Decimal Day, coins rounded to what was in circulation).
4. **Offline, no AI at runtime.** No LLMs, no network APIs, no cloud dependencies. All text comes from the procedural
   writing engine (`src/writing/`) and content packs (`content/`).
5. **NPCs persist; karma is slow.** Never delete an NPC. Dead NPCs are frozen read-only. Active circle ticks every player
   step, background NPCs yearly. No karma payoff within a few in-game weeks; reappearances weighted by severity,
   domain alignment and elapsed years.
6. **Hidden traits stay hidden.** Visibility is defined once in `src/engine/attributes.ts`. Never show hidden traits
   anywhere in live gameplay UI, and never pass them to minigames (the minigame input schema rejects them). They appear
   only in the post-death Chronicle.
7. **Tone & content.** Literary, grounded, dry British / New York wit; never silly. Parody brand names only; real public
   institutions (NHS, HMRC, UCAS, IRS…) allowed. Romance suggestive, never explicit. Violence brief and non-graphic. Era
   discrimination modelled honestly through specific events and NPCs, never mocked, never a flat stat penalty.
8. **Contracts first.** Modules talk to each other only through the shared contracts (section 4). Don't invent a
   parallel interface; if a contract is missing something, stop and propose a change to it.

## 3. Folder map

| Folder | Contents | Owner |
|--------|----------|-------|
| `electron/` | Main process, IPC bridge, SQLite persistence, saves (Ironman / Free), ffmpeg export | Claude |
| `src/engine/` | Time loop, life stages, event scheduler, consequence resolver, RNG, attributes, conditions | Claude |
| `src/world/` | Cities, neighbourhoods, historical timeline ("real until you diverge"), future sim, World State | Claude |
| `src/npc/` | NPC lifecycle, memory log, reappearance engine, favour/grudge ledger, Nemesis, gossip | Claude |
| `src/systems/` | Upbringing, education, career, finance, relationships, health, housing, base crime, migration | Claude |
| `src/paths/` | Niche paths: politics, military/intel, celebrity, crime (self-contained) | Claude |
| `src/writing/` | Template syntax, grammar engine, era/region voice, anti-repetition | Claude |
| `src/content/` | Content-pack loader and cross-pack validation | Claude |
| `src/ui/` | React dashboard, event cards, panels, Desk and its apps, Chronicle wiki | Claude + Freebuff |
| `src/render/` | PixiJS street view, zoom levels, procedural part-based art | Claude + Freebuff |
| `src/minigames/<name>/` | One self-contained folder per minigame implementing `MinigameModule` | Freebuff + Claude |
| `src/audio/` | SFX player, procedural music | Freebuff + Claude |
| `content/` | **Content packs** — events, grammars, timeline, economics, laws, office holders (`.yaml` / `.json`) | Owner + Gemini |
| `tools/` | CLIs: content validator, schema export, (soon) headless observer | Claude |
| `assets/` | Fonts, Freesound SFX (+ `CREDITS.md`) | Any |
| `docs/` | DECISIONS, DESIGN, AI_WORKFLOW, generated JSON Schemas, source design docs | Owner (+ Claude on request) |

## 4. Shared contracts (the files other assistants build against)

| Contract | TypeScript + Zod | JSON Schema (generated) |
|----------|------------------|-------------------------|
| Minigame I/O + module interface | `src/minigames/types.ts` | `docs/schemas/minigame.input.schema.json`, `minigame.result.schema.json` |
| Events, choices, outcomes, effects | `src/engine/eventTypes.ts` | `docs/schemas/pack.events.schema.json` |
| Conditions (used everywhere) | `src/engine/conditionTypes.ts` | (embedded in the pack schemas) |
| Text syntax + grammar packs | `src/writing/types.ts` | `docs/schemas/pack.grammar.schema.json` |
| History, economics, laws, office holders | `src/world/historyTypes.ts` | `docs/schemas/pack.timeline/economics/laws/office_holders.schema.json` |
| Attributes (visible / hidden) | `src/engine/attributes.ts` | — |
| RNG streams | `src/engine/rng.ts` | — |
| Money + calendar | `src/engine/money.ts`, `src/engine/calendar.ts` | — |

- Changing a contract needs the owner's OK. After any change run `npm run schemas` and commit `docs/schemas/`
  (CI fails if they are stale). JSON Schemas cover structure; cross-field rules (Decimal Day units, role references,
  template syntax, grammar references, duplicate ids) are enforced by `npm run validate:content`.

## 5. Content packs (`content/`)

- Files may be **`.yaml` or `.json`**; one loader reads both. Gemini outputs JSON; the owner hand-edits YAML. One file =
  one pack with a top-level `kind` and `id`. Guide: `content/README.md`.
- **One text syntax — everything dynamic is `{{...}}`:**
  - `{{player.firstName}}`, `{{role.mother.firstName}}`, `{{neighbourhood.name}}` — simulation data
  - `{{npc.firstName:possessive}}` — data + filters (`cap upper lower possessive ordinal plural money date year he him his`)
  - `{{walked|wandered|drifted}}` — inline alternatives (text RNG stream picks one)
  - `{{uk:pavement|us:sidewalk}}` — region wording (both required)
  - `{{@rule_name}}` — expand a grammar rule
- **Historical facts** need `sources` (≥1, with `title`) and `confidence` (`high`/`medium`/`low`). Unsourced figures are
  rejected. Prefer `confidence: low` to invented precision.
- Every pack must pass `npm run validate:content`, which fails loudly with file, line and reason.

## 6. Branches & collaboration

| Branch | Who | What |
|--------|-----|------|
| `main` | owner merges | Integration branch: engine, DB, CI. Never push directly. |
| `claude/*` | Claude Code | Engine, contracts, persistence, CI work → owner merges to `main` |
| `feat/<module>` | Freebuff | One module per branch (e.g. `feat/factory-conveyor`) → owner merges |
| `content/<topic>` | Gemini (committed by owner) | Content packs (e.g. `content/uk-wages-1945-2026`) → owner merges |

- Stay inside your assigned folders. Touching a file another agent owns needs the owner's OK.
- CI (`.github/workflows/checks.yml`) runs typecheck, tests, content validation and the schema-freshness check on all
  of these branches. Don't merge red branches.
- Claude reviews `feat/*` and `content/*` branches before merge when asked.

## 7. Verification & build discipline

- Build in milestone order (see `docs/DESIGN.md` §17). Milestone 1 (one thin but complete life in London) before
  anything from Milestone 2+.
- Before every commit: `npm run typecheck`, `npm test`, `npm run validate:content` (and `npm run schemas` if a
  contract changed). No broken builds, no stubs that crash, no `TODO` that throws at runtime.
- Pin exact dependency versions. Native modules are rebuilt for the pinned Electron with `@electron/rebuild` in CI.
