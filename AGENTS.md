# AGENTS.md — LIFESPAN Development Rules

Rules for every AI assistant working on this repo (Claude Code, Freebuff, Gemini) and for humans too.
Read this first, then `docs/DECISIONS.md` and `docs/DESIGN.md`.

## 1. Project identity & source of truth

- **Game:** LIFESPAN — a multi-generational life simulation with BitLife's event-driven surface and Football Manager's
  systemic depth underneath. Real London and New York, birth years 1945–2010, continuing into a simulated future.
- **Target:** Windows 11 on a Lenovo Legion Go (gen 1, Z1 Extreme), docked. Responsive UI tuned for 1920×1080 and
  2560×1440, scaling cleanly to 2560×1600 and 4K. Keyboard + mouse primary; full gamepad navigation required.
- **Stack:** Electron (main process, file I/O, `better-sqlite3`, bundled `ffmpeg`), React + TypeScript (dashboard, Desk,
  Chronicle wiki), PixiJS (street view, maps, minigames, procedural art). TypeScript everywhere.
- **Document precedence:** `docs/DECISIONS.md` > `docs/DESIGN.md` > `docs/source/*` (legacy design docs).
- **`docs/DECISIONS.md` is append-only.** Never edit or delete existing rows. Add a new row only for a decision the
  owner has explicitly approved, and say so in the row.
- `docs/AI_WORKFLOW.md` describes which AI does what and has the prompts for each.

## 2. Architecture invariants (non-negotiable)

1. **Pure deterministic simulation core.** `src/engine/`, `src/world/`, `src/npc/`, `src/systems/`, `src/paths/`,
   `src/writing/` and `src/contracts/` contain **zero** React, Electron, DOM, `window` or PixiJS imports. The whole
   simulation runs headlessly in Node (`npm test`, `tools/observer`) and simulates a full life in seconds.
2. **Seeded RNG streams only.** Never call `Math.random()` (or `Date.now()` for gameplay). Use the injected, separately
   seeded streams (e.g. `rng.world`, `rng.karma`, `rng.health`, `rng.npc`, `rng.minigame`, `rng.text`) so text
   variation or opening a UI panel can never shift a gameplay roll.
3. **Money is integers.** Store money as integer minor units (pence / cents; `bigint` or safe-integer arithmetic). Never
   floats. Display only via the era currency formatter (pre-decimal £sd before 15 Feb 1971, decimal £ and $, simulated
   post-2026 inflation).
4. **Offline, no AI at runtime.** No LLMs, no network APIs, no cloud dependencies. All text comes from the procedural
   writing engine (`src/writing/`) and content packs (`content/`).
5. **NPCs persist; karma is slow.** Never delete an NPC. Dead NPCs are frozen read-only. Active circle ticks every player
   step, background NPCs yearly. No karma payoff within a few in-game weeks; reappearances weighted by severity,
   domain alignment and elapsed years.
6. **Hidden traits stay hidden.** Never show hidden traits (wisdom, manipulation, trustworthiness, social awareness,
   emotional stability, impulse control, integrity, forgiveness, paranoia, health constitution, addiction
   vulnerability, criminal tendency, mental-health fragility, loyalty threshold, dark triad potential, genetic risks)
   anywhere in live gameplay UI. They appear only in the post-death Chronicle.
7. **Tone & content.** Literary, grounded, dry British / New York wit; never silly. Parody brand names only; real public
   institutions (NHS, HMRC, UCAS, IRS…) allowed. Romance suggestive, never explicit. Violence brief and non-graphic. Era
   discrimination modelled honestly through specific events and NPCs, never mocked, never a flat stat penalty.
8. **Contracts first.** Modules talk to each other only through the typed interfaces in `src/contracts/`. Don't invent
   a parallel interface; if a contract is missing something, propose a change to it.
9. **Legacy code.** The old files in `src/` (`engine/character.js`, `engine/EventEngine.js`, `data/WorldEvents.js`,
   `App.js`, `index.js`) are broken prototypes. Their attribute list and world-event entries are harvested into the new
   structure; the code is replaced.

## 3. Folder map

| Folder | Contents | Owner |
|--------|----------|-------|
| `electron/` | Main process, IPC bridge, SQLite persistence, saves (Ironman / Free), ffmpeg export | Claude |
| `src/contracts/` | Shared TypeScript interfaces: events, minigames, content packs, NPC views, UI view-models | Claude (changes need owner OK) |
| `src/engine/` | Time loop, life stages (0–5, 6–12, 13–17, 18–~65, ~65+), event scheduler, consequence resolver | Claude |
| `src/world/` | Cities, neighbourhoods, historical timeline ("real until you diverge"), future sim, World State | Claude |
| `src/npc/` | NPC lifecycle, memory log, reappearance engine, favour/grudge ledger, Nemesis, gossip | Claude |
| `src/systems/` | Upbringing, education, career, finance, relationships, health, housing, base crime, migration | Claude |
| `src/paths/` | Niche paths: politics, military/intel, celebrity, crime (self-contained) | Claude |
| `src/writing/` | Procedural grammar engine, era/region voice, anti-repetition | Claude |
| `src/data/` | Typed code-side data (attribute definitions, enums, lookup tables) | Claude |
| `src/ui/` | React dashboard, event cards, panels, Desk and its apps, Chronicle wiki | Claude + Freebuff |
| `src/render/` | PixiJS street view, zoom levels, procedural part-based art | Claude + Freebuff |
| `src/minigames/` | One self-contained folder per minigame, implementing the minigame contract | Freebuff + Claude |
| `src/audio/` | SFX player, procedural music | Freebuff + Claude |
| `content/` | **Content packs** — events, text grammars, historical timeline, wages/prices, vocab (YAML or JSON) | Owner + Gemini |
| `tools/` | Headless observer CLI (batch-simulate lives, balance stats), content validator | Claude |
| `assets/` | Fonts, Freesound SFX (+ `CREDITS.md`) | Any |
| `docs/` | DECISIONS, DESIGN, AI_WORKFLOW, source design docs | Owner (+ Claude on request) |

## 4. Content packs (`content/`)

- Files may be **`.yaml` or `.json`** (YAML is a superset of JSON; one loader reads both). Gemini outputs JSON; the
  owner hand-edits YAML.
- Every pack is validated against the schemas in `src/contracts/` on load and by `npm run validate:content`. Invalid
  packs fail loudly with file, line and reason.
- **One text syntax everywhere:**
  - `{{player.firstName}}`, `{{npc.fullName}}`, `{{year}}`, `{{neighbourhood.name}}` — data from the simulation
  - `[walk|wander|drift]` — inline alternatives, one picked at random (text RNG stream)
  - `<rule_name>` — expand a named grammar rule defined in the same or a shared pack
  - `{{uk:pavement|us:sidewalk}}` — region-specific wording
- **Historical facts** (dates, wages, prices, rents, laws) must include a `source` field (publication / dataset name and
  year). Unsourced figures are rejected by the validator.
- Money in content is integer minor units with the year it applies to.

## 5. Branches & collaboration

- Each AI works on its own branch; the owner merges. Never push to `main` directly.
  - Claude Code: `claude/*`
  - Freebuff: `freebuff/<module>`
  - Gemini content: committed by the owner to `content/<topic>`
- Stay inside your assigned folders. Touching a file another agent owns needs the owner's OK.
- Claude reviews Freebuff and Gemini branches before merge when asked.

## 6. Verification & build discipline

- Build in milestone order (see `docs/DESIGN.md` §17). Milestone 1 (one thin but complete life in London) before
  anything from Milestone 2+.
- Run `npm run typecheck`, `npm test` and `npm run validate:content` before every commit. No broken builds, no stubs
  that crash, no `TODO` that throws at runtime.
- Pin the exact Electron version; native modules are rebuilt with `@electron/rebuild` in CI.
