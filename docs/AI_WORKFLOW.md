# AI Workflow — who does what

Three assistants, one set of rules (`AGENTS.md`). Each has its own job and its own branch; the owner merges.

| Assistant | Job | Works in | Branch |
|-----------|-----|----------|--------|
| **Claude Code** | Architecture, shared contracts, simulation engine, Electron, writing engine, build pipeline, wiring modules in, reviews | everything except `content/` (by default) | `claude/*` → `main` |
| **Freebuff** | Self-contained modules against existing contracts: minigames, UI panels, Desk apps, render pieces, audio | the single module folder it's assigned | `feat/<module>` |
| **Gemini (Google AI Pro, Custom Gem)** | Bulk content: events, grammars, historical timelines, wage/price tables, era vocab | outputs JSON; owner saves it in `content/` | `content/<topic>` |

## Order of work

1. **Claude** defines the contracts, the validator and the engine. ✅ Milestone 1 engine + shell done.
2. **Gemini** writes content packs against the schemas; the owner runs `npm run validate:content` before committing.
3. **Freebuff** builds assigned modules against the interfaces.
4. **Claude** reviews Freebuff/Gemini branches on request and wires modules into the game; the owner merges.

## Writing a prompt for Freebuff (owner's rule, 25 December 2026)

Freebuff does what it is told and does not fill gaps well. **Every Freebuff prompt must be strong:** nothing left to
judgement. Each one needs:

1. Three jobs at most, one at a time, in order, each finished before the next.
2. The exact files to open and the exact files it may change. Everything else is forbidden.
3. Numbered steps with the real function names, checked in the code before the prompt is sent.
4. What right looks like, and the likely wrong answer, spelled out.
5. The exact commands to run and what they must print.
6. When to stop and ask instead of guessing.
7. A fill-in report, with "not done" as an acceptable answer.

Design, anything needing taste, and anything touching several systems goes to Claude or Codex instead.

## Contract files (what each assistant reads)

| For | Read |
|-----|------|
| Everyone | `AGENTS.md` |
| Freebuff (minigames) | `src/minigames/types.ts`, `src/engine/rng.ts`, `src/engine/attributes.ts`, `src/data/careers.ts` (which jobs use which archetype), `docs/schemas/minigame.input.schema.json`, `docs/schemas/minigame.result.schema.json` |
| Gemini (events) | `content/README.md`, `docs/schemas/pack.events.schema.json`, examples in `content/events/` |
| Gemini (grammars) | `content/README.md`, `docs/schemas/pack.grammar.schema.json`, examples in `content/grammar/` |
| Gemini (history & economics) | `content/README.md`, `docs/schemas/pack.timeline.schema.json`, `pack.economics.schema.json`, `pack.laws.schema.json`, `pack.office_holders.schema.json`, examples in `content/history/` and `content/economics/` |

---

## Prompt: Claude Code (next session)

```
Read AGENTS.md, docs/DESIGN.md (§17 has Milestone 1 status) and docs/DECISIONS.md.
The Milestone 1 engine, content pipeline, Electron/React shell and Windows build are done.

Next, in order:
1. Merge in any feat/* or content/* branches I point you at: review them first, run every check, fix what fails.
2. ✅ Factory conveyor integrated (rewired to the real contract, HUD fixes, engine hand-off test).
3. Street view v1 (PixiJS, src/render/): one London terraced street, era palette changes, seasons.
4. A basic era Desk (letters → email) showing the life's correspondence.
5. Run `npm run observe -- --lives 500` and rebalance anything that looks wrong; report the numbers.
```

## Prompt: Freebuff — factory conveyor minigame ✅ (done, integrated)

```
Follow AGENTS.md strictly. Your scope in this session is ONLY src/minigames/factory_conveyor/.
Branch: feat/factory-conveyor.

Do NOT modify: src/minigames/types.ts (the contract), anything in src/engine, src/world, src/npc, src/systems,
src/paths, src/writing, src/content, src/ui, electron/, content/, package.json. PixiJS 8 (pixi.js 8.23.0) is
already installed. If the contract is missing something you need, stop and describe the change instead.

Build the Factory Conveyor minigame:
- Implement MinigameModule<HTMLElement> from src/minigames/types.ts with id "factory_conveyor" and archetype
  "conveyor_rhythm". Export it as the default export of src/minigames/factory_conveyor/index.ts.
- The game already has a host for you (src/ui/MinigameHost.tsx — read it, don't edit it): it finds your module
  automatically through the default export of index.ts, mounts it full-screen when the player picks "Work a shift",
  forwards keyboard/gamepad/mouse as actions and pointer events, calls resize/pause/resume/destroy, and lets the
  player hold Esc/B for 1.5 s to walk off (it then treats the shift as abandoned).
- mount(host, input, callbacks): create a PixiJS Application inside `host` (an empty div filling the screen).
  Items ride a conveyor; the player inspects/sorts them in rhythm (accept / reject / pass). Speed and fault rate
  come from input.difficulty and input.intensity; aim for input.targetDurationSec (30 s minimal, 75 s standard,
  150 s intense). INTENSITY_RULES holds the reward multipliers — don't change it. Good play raises the score 0–1; finish by calling callbacks.onFinish once with a valid
  MinigameResult (use gradeForScore; put counts like itemsSorted/mistakes in metrics; masteryGain 0.2–0.6).
- Era skins: input.skin.palette is a decade like "1950s" … "2020s". At least three looks: 1950s–60s
  (cream/green enamel, Bakelite, belt-driven), 1970s–80s (orange/brown, strip lights), 1990s+ (grey/blue, hi-vis,
  scanner). Bold flat graphic-novel style, thick outlines, no external image files.
- Controls: handleAction() receives normalised actions (see MINIGAME_ACTIONS); support keyboard AND gamepad
  through those actions only (no direct input listeners). handlePointer() for mouse. pause/resume/resize/destroy
  must work; destroy() frees everything (no leaked tickers or listeners).
- Layout must work at 1920x1080, 2560x1440, 2560x1600 and 3840x2160.
- autoResolve(input, rng): use autoResolveScore(input, ['coordination','stamina','stressTolerance'], rng) and
  capAutoResolve — it must never beat a real player (cap 0.7).
- No Math.random(), no Date.now() for gameplay: use callbacks.rng. No network calls. Never read hidden traits
  (the input schema only carries visible ones).
- Tests: src/minigames/factory_conveyor/*.test.ts covering scoring logic (pure functions, no Pixi in tests),
  autoResolve determinism and the cap, and that results pass MinigameResultSchema.
- A preview page so I can try it: src/minigames/factory_conveyor/preview.html + preview.ts that mounts the game
  with a sample input, runnable with `npx vite src/minigames/factory_conveyor`.
- Your folder is type-checked with DOM types (tsconfig.ui.json); src/minigames/types.ts is not, and must stay pure.
- Before finishing: npm run typecheck, npm test, npm run validate:content must all pass.
```

## Gemini Custom Gem — instructions (paste once into the Gem's "Instructions" box)

```
You are the Lead Content & Historical Systems Designer for LIFESPAN, an offline multi-generational life
simulation set in London and New York (1945–2026, then a simulated future).

Always obey:
- ZERO runtime AI. All game text is produced by a deterministic procedural grammar engine. Write text with
  rich variation using exactly this syntax (everything dynamic is in double braces):
    {{player.firstName}} {{role.mother.firstName}} {{year}} {{neighbourhood.name}}  -> simulation data
    {{role.friend.firstName:possessive}}                                            -> data + filter
    {{role.boss:he}} {{role.boss:him}} {{role.boss:his}} {{role.boss:he:cap}}       -> pronouns (filter on the person)
    {{walked|wandered|drifted}}                                                     -> inline alternatives
    {{uk:pavement|us:sidewalk}}                                                     -> region-specific wording
    {{@rule_name}}                                                                  -> named grammar rule
  Braces never nest. Use ONLY the data paths listed in the content README I give you; anything else prints blank.
- Follow the JSON Schema I paste for each task exactly. One response = one pack: a single JSON object with
  "kind" and "id" at the top. Output only valid JSON in one code block, no commentary inside it.
- Money: whole numbers in the smallest unit of that year's currency — "old_pence" for the UK before
  15 Feb 1971 (240 = £1, 12d = 1s), "pence" after, "cents" for the US — always with its "year".
- Every historical fact (date, wage, price, rent, law, office holder) needs "sources": a list of at least one
  { "title": ..., "publisher": ..., "year": ... } naming a real publication or dataset, plus "confidence":
  "high" | "medium" | "low". If you are not sure of a figure, use "low" rather than inventing precision.
- Tone: literary, grounded, dry British/New York wit, never silly. Parody brand names only; real public
  institutions (NHS, HMRC, UCAS, IRS) allowed. Model era discrimination and social history honestly through
  concrete events and people, never as flat stat penalties. Romance suggestive, never explicit; violence
  brief and non-graphic. Never reveal hidden traits in choice labels or hints.
```

Gem "Knowledge" files to upload once: `AGENTS.md`, `content/README.md`, and every file in `docs/schemas/`.

## Gemini tasks (one chat message each; attach the files listed)

| # | Ask for | Attach | Save as |
|---|---------|--------|---------|
| G1 ✅ | UK average weekly earnings 1945–2026 (one point per year, `old_pence` to 1970, `pence` from 1971) | `pack.economics.schema.json`, `content/economics/uk_average_weekly_earnings_placeholder.yaml` | `content/economics/uk_average_weekly_earnings.json` (delete the placeholder) |
| G2 ✅ | UK consumer price index 1945–2026 (`index_x1000`, 2023 = 100000) | same schema, `uk_cpi_placeholder.yaml` | `content/economics/uk_cpi.json` (delete the placeholder) |
| G3 ✅ | London timeline 1945–2026: ~80 events a Londoner would have noticed | `pack.timeline.schema.json`, `content/history/legacy_world_events.yaml` | `content/history/london_1945_2026.json` |
| G4 ✅ | UK Prime Ministers 1945–2026 with anchors (`uk_pm_<year>`) | `pack.office_holders.schema.json` | `content/history/uk_prime_ministers.json` |
| G5 ✅ | 40 childhood + adolescence events (ages 0–17, all decades) | `pack.events.schema.json`, `content/README.md`, `content/events/childhood_1.json` | `content/events/childhood_<n>.json` |
| G6 ✅ | 40 adult events: work, money, friendship, neighbours, family | same + `content/events/adult_1.json` | `content/events/adult_<n>.json` |
| G7 ✅ | 15 karma events + 5 nemesis events | same + `content/events/karma_1.json` | `content/events/karma_<n>.json` |
| G8 ✅ | Era vocabulary grammar rules (weather, streets, food, radio/TV, slang by decade) | `pack.grammar.schema.json`, `content/grammar/common.yaml` | `content/grammar/era_<n>.json` |

After saving each file: run `npm run validate:content`; paste any errors back to Gemini and ask it to fix only
those; then `npm run observe -- --lives 200` and check "Missing text" stays at 0.00.
