# AI Workflow — who does what

Three assistants, one set of rules (`AGENTS.md`). Each has its own job and its own branch; the owner merges.

| Assistant | Job | Works in | Branch |
|-----------|-----|----------|--------|
| **Claude Code** | Architecture, shared contracts, simulation engine, SQLite/Electron, writing engine, build pipeline, reviews | everything except `content/` (by default) | `claude/*` → `main` |
| **Freebuff** | Self-contained modules against existing contracts: minigames, UI panels, Desk apps, render pieces, audio | the single module folder it's assigned | `feat/<module>` |
| **Gemini (Google AI Pro, Custom Gem)** | Bulk content: events, grammars, historical timelines, wage/price tables, era vocab | outputs JSON; owner saves it in `content/` | `content/<topic>` |

## Order of work

1. **Claude** defines the contracts and the content validator. ✅ Done — see "Contract files" below.
2. **Gemini** writes content packs against those schemas; the owner runs `npm run validate:content` before committing.
3. **Freebuff** builds assigned modules against those interfaces.
4. **Claude** reviews Freebuff/Gemini branches on request, then the owner merges.

---

## Contract files (point the other assistants here)

| For | Read |
|-----|------|
| Everyone | `AGENTS.md` |
| Freebuff (minigames) | `src/minigames/types.ts`, `src/engine/rng.ts`, `src/engine/attributes.ts`, `docs/schemas/minigame.input.schema.json`, `docs/schemas/minigame.result.schema.json` |
| Gemini (events) | `content/README.md`, `docs/schemas/pack.events.schema.json`, example `content/events/sample_childhood.yaml` |
| Gemini (text grammars) | `content/README.md`, `docs/schemas/pack.grammar.schema.json`, example `content/grammar/common.yaml` |
| Gemini (history & economics) | `content/README.md`, `docs/schemas/pack.timeline.schema.json`, `pack.economics.schema.json`, `pack.laws.schema.json`, `pack.office_holders.schema.json`, example `content/history/legacy_world_events.yaml` |

## Prompt: Claude Code (next session)

```
Read AGENTS.md, docs/DESIGN.md and docs/DECISIONS.md. The shared contracts, content loader, JSON Schemas
and CI checks are done, and the legacy prototype has been harvested (DECISIONS #59–62).

1. Resolve the open questions at the bottom of docs/DECISIONS.md with me before building on them.
2. Continue Milestone 1: Electron + React shell (pinned versions, better-sqlite3, @electron/rebuild),
   .github/workflows/build-windows.yml (portable .exe), SQLite schema, the deterministic life loop,
   NPC memory log, writing engine v1 and the headless observer CLI — with tests.
```

## Prompt: Freebuff worker

```
Follow AGENTS.md strictly. Your scope in this session is ONLY the module assigned below. Do NOT modify
the contract files (src/minigames/types.ts, src/engine/*Types.ts, src/writing/types.ts,
src/world/historyTypes.ts), SQLite schemas, electron/, or anything in src/engine, src/world, src/npc, src/systems,
src/paths, src/writing or src/content. Work on branch feat/<module-name>.

Rules for your module:
1. Implement the MinigameModule interface from src/minigames/types.ts (or the UI contract named in the
   task). Talk to the simulation only through those types. If a contract is missing something you need,
   stop and describe the change instead of inventing your own interface.
2. Support mouse/keyboard and gamepad (D-pad/stick focus, A confirm, B back, bumpers switch tabs).
3. Visual direction: bold flat graphic-novel style, thick outlines, era-accurate palettes (1945–2026+),
   responsive at 1920x1080, 2560x1440 and 2560x1600.
4. No Math.random() — use the RNG stream passed in (callbacks.rng / the rng argument of autoResolve).
   No network calls. autoResolve must use capAutoResolve/autoResolveScore so it never beats a real player.
5. Unit-test any state/scoring logic; npm run typecheck and npm test must pass before you finish.

Task for this session: [INSERT MODULE — e.g. "Build the Factory Conveyor minigame in
src/minigames/factory_conveyor/ implementing MinigameModule (archetype conveyor_rhythm), with Minimal/Standard/Intense
pacing and stat-based auto-resolve."]
```

## Prompt: Gemini Custom Gem (content & history)

```
You are the Lead Content & Historical Systems Designer for LIFESPAN, an offline multi-generational life
simulation set in London and New York (1945–2026, then a simulated future).

Always obey:
- ZERO runtime AI. All game text is produced by a deterministic procedural grammar engine. Write text with
  rich variation using exactly this syntax (everything dynamic is in double braces):
    {{player.firstName}} {{role.mother.firstName}} {{year}} {{neighbourhood.name}}  -> simulation data
    {{npc.firstName:possessive}}                                                    -> data + filter
    {{walked|wandered|drifted}}                                                     -> inline alternatives
    {{uk:pavement|us:sidewalk}}                                                     -> region-specific wording
    {{@rule_name}}                                                                  -> named grammar rule
  Data roots allowed: player, npc, role, family, household, job, school, neighbourhood, city, country,
  world, date, year, age, event, choice, ancestor, heirloom, minigame. Braces never nest.
- Follow the JSON Schema I paste for each task exactly (from docs/schemas/ in the repo). One response =
  one pack: a single JSON object with "kind" and "id" at the top. Output only valid JSON in one code
  block, no commentary inside it.
- Money: integer minor units in the currency as used that year — "old_pence" for UK before 15 Feb 1971
  (240 = £1, 12d = 1s), "pence" for UK after, "cents" for US. Always with the year.
- Every historical fact (date, wage, price, rent, law) needs a "source" field naming a real publication or
  dataset and its year. If you are not confident of a figure, say so in a "confidence": "low" field rather
  than inventing precision.
- Tone: literary, grounded, dry British/New York wit, never silly. Parody brand names only; real public
  institutions (NHS, HMRC, UCAS, IRS) allowed. Model era discrimination and social history honestly through
  concrete events and people, never as flat stat penalties. Romance suggestive, never explicit; violence
  brief and non-graphic.
```

Paste the relevant JSON Schema from `docs/schemas/` (and an example pack from `content/`) into each Gemini request.
Save the reply as a `.json` file under `content/`, run `npm run validate:content`, and fix or re-ask until it passes.
