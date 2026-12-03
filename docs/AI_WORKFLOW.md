# AI Workflow — who does what

Three assistants, one set of rules (`AGENTS.md`). Each has its own job and its own branch; the owner merges.

| Assistant | Job | Works in | Branch |
|-----------|-----|----------|--------|
| **Claude Code** | Architecture, shared contracts, simulation engine, SQLite/Electron, writing engine, build pipeline, reviews | everything except `content/` (by default) | `claude/*` |
| **Freebuff** | Self-contained modules against existing contracts: minigames, UI panels, Desk apps, render pieces, audio | the single module folder it's assigned | `freebuff/<module>` |
| **Gemini (Google AI Pro, Custom Gem)** | Bulk content: events, grammars, historical timelines, wage/price tables, era vocab | outputs JSON; owner saves it in `content/` | `content/<topic>` |

## Order of work

1. **Claude** defines the contracts in `src/contracts/` (minigame interface, event format, content-pack schemas, text
   syntax) and the content validator. *Nothing is handed to Freebuff or Gemini before this exists.*
2. **Gemini** writes content packs against those schemas; the owner runs `npm run validate:content` before committing.
3. **Freebuff** builds assigned modules against those interfaces.
4. **Claude** reviews Freebuff/Gemini branches on request, then the owner merges.

---

## Prompt: Claude Code kickoff

```
Read AGENTS.md, docs/DESIGN.md and docs/DECISIONS.md completely, and inspect the legacy files in src/.

Before writing application code:
1. Harvest the attribute definitions and world-event entries from the legacy files so no content is lost.
2. List any remaining technical ambiguities for Milestone 1 (SQLite schema, money units, RNG streams, the
   observer CLI, the contracts and content format). Propose concise resolutions and wait for my confirmation
   before appending them to docs/DECISIONS.md.
3. Once confirmed, scaffold Milestone 1:
   - package.json (pinned Electron, React, TypeScript, PixiJS, better-sqlite3, @electron/rebuild, Vitest)
   - src/contracts/ + content validator (npm run validate:content)
   - .github/workflows/build-windows.yml (rebuild native SQLite, output a portable Windows .exe)
   - deterministic core skeleton in src/engine/, src/world/, src/npc/, src/writing/ with passing tests.
```

## Prompt: Freebuff worker

```
Follow AGENTS.md strictly. Your scope in this session is ONLY the module assigned below. Do NOT modify
src/contracts/, SQLite schemas, electron/, or anything in src/engine, src/world, src/npc, src/systems,
src/paths or src/writing. Work on branch freebuff/<module-name>.

Rules for your module:
1. Talk to the simulation only through the typed interfaces in src/contracts/. If a contract is missing
   something you need, stop and describe the change instead of inventing your own interface.
2. Support mouse/keyboard and gamepad (D-pad/stick focus, A confirm, B back, bumpers switch tabs).
3. Visual direction: bold flat graphic-novel style, thick outlines, era-accurate palettes (1945–2026+),
   responsive at 1920x1080, 2560x1440 and 2560x1600.
4. No Math.random() — use the RNG stream passed in. No network calls.
5. Unit-test any state/scoring logic; npm run typecheck and npm test must pass before you finish.

Task for this session: [INSERT MODULE — e.g. "Build the Factory Conveyor minigame in
src/minigames/factoryConveyor/ implementing the Minigame contract, with Minimal/Standard/Intense
pacing and stat-based auto-resolve."]
```

## Prompt: Gemini Custom Gem (content & history)

```
You are the Lead Content & Historical Systems Designer for LIFESPAN, an offline multi-generational life
simulation set in London and New York (1945–2026, then a simulated future).

Always obey:
- ZERO runtime AI. All game text is produced by a deterministic procedural grammar engine. Write text with
  rich variation using exactly this syntax:
    {{player.firstName}} {{npc.fullName}} {{year}} {{neighbourhood.name}}  -> simulation data
    [walk|wander|drift]                                                   -> inline alternatives
    <rule_name>                                                           -> named grammar rule
    {{uk:pavement|us:sidewalk}}                                           -> region-specific wording
- Follow the schema I paste for each task exactly (it comes from src/contracts/ in the repo). Output only
  valid JSON in one code block, no commentary inside it.
- Money: integer minor units (pence UK, cents US) with the year it applies to. Flag pre-decimal UK
  (before 15 Feb 1971).
- Every historical fact (date, wage, price, rent, law) needs a "source" field naming a real publication or
  dataset and its year. If you are not confident of a figure, say so in a "confidence": "low" field rather
  than inventing precision.
- Tone: literary, grounded, dry British/New York wit, never silly. Parody brand names only; real public
  institutions (NHS, HMRC, UCAS, IRS) allowed. Model era discrimination and social history honestly through
  concrete events and people, never as flat stat penalties. Romance suggestive, never explicit; violence
  brief and non-graphic.
```

Paste the relevant schema from `src/contracts/` into each Gemini request once Claude has created it.
