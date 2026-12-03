# content/

Everything the game *says* and every historical fact it *knows* lives here, as plain files you can edit.
No code needed. Run `npm run validate:content` after any change — it lists every mistake with file and line.

## File basics

- One file = one **pack**. Files can be `.yaml` (easiest to hand-edit) or `.json` (what Gemini produces). Both work.
- Every pack starts with `kind:` and `id:`. Kinds:

| kind | What it holds | Schema |
|------|---------------|--------|
| `events` | Life events: title, body, NPC roles, choices, outcomes, effects | `docs/schemas/pack.events.schema.json` |
| `grammar` | Reusable phrases referenced as `{{@rule_name}}` | `docs/schemas/pack.grammar.schema.json` |
| `timeline` | Historical events (with sources) | `docs/schemas/pack.timeline.schema.json` |
| `economics` | Wages, prices, rents, rates by year (with sources) | `docs/schemas/pack.economics.schema.json` |
| `laws` | Laws and when they applied (with sources) | `docs/schemas/pack.laws.schema.json` |
| `office_holders` | PMs, Presidents, Mayors (with sources) | `docs/schemas/pack.office_holders.schema.json` |

- Folders are just for tidiness: `events/`, `grammar/`, `history/`, `economics/`, `laws/`.
- ids are `lower_snake_case` and must be unique.

## Writing text — the `{{...}}` syntax

| Write | Means |
|-------|-------|
| `{{player.firstName}}` | Data from the game. Roots: `player`, `npc`, `role`, `family`, `household`, `job`, `school`, `neighbourhood`, `city`, `country`, `world`, `date`, `year`, `age`, `event`, `choice`, `ancestor`, `heirloom`, `minigame` |
| `{{role.mother.firstName}}` | Data about one of the event's roles |
| `{{npc.firstName:possessive}}` | Data plus filters: `cap upper lower possessive ordinal plural money date year he him his` (chain with `:`) |
| `{{walked|wandered|drifted}}` | Pick one at random. An empty option is allowed: `{{very |}}` |
| `{{uk:pavement|us:sidewalk}}` | British vs American wording |
| `{{@street_weather}}` | Insert a grammar rule from a `grammar` pack |

Braces can't nest. If you want variety *around* data, make a grammar rule and use `{{@rule}}`.

### Data paths that work today (Milestone 1)

Anything else renders as blank and is counted as "missing text" by `npm run observe`.

| Path | Value |
|------|-------|
| `player.firstName` `surname` `fullName` `age` `sex` `health` `happiness` `stress` `money` `neighbourhood` `socialClass` `retired` | The player |
| `player.attributes.<id>` | A 1–20 attribute (use in conditions; never print hidden ones) |
| `player.employed` `job` `jobTitle` `jobLevel` `wage` | Work (`job` is the career id, e.g. `factory_worker`) |
| `player.educationLevel` (0–3) `educationStage` `school` | Schooling |
| `player.married` `hasPartner` `childrenCount` | Family |
| `role.<id>.firstName` `surname` `fullName` `age` `sex` `alive` `relationship` (−100…100) `favour` `grudge` `nemesis` `bond` `relation` `context` `occupation` `yearsKnown` `memories` | One of the event's people |
| `npc.<field>` | Same fields, for the event's first role |
| `family.surname` · `neighbourhood.name` · `city.name` · `country.name` · `year` · `age` · `date` · `world.averageWage` | Setting |

Pronouns: put the filter on the person, not a field — `{{role.mother:he}}` → "she", `{{role.mother:his}}` → "her",
`{{role.boss:him}}` → "her"/"him". Add `:cap` for the start of a sentence: `{{role.boss:he:cap}}`.

### Events: a few rules

- A `follow_up` effect schedules another event. Roles with the same id carry over; to rename, map them:
  `{ type: follow_up, event: proposal, afterWeeks: { min: 52, max: 200 }, roles: { partner: stranger } }`
  (the next event's `partner` is this event's `stranger`).
- `category: karma` and `category: nemesis` events never fire at random — only the reappearance engine fires them,
  and it binds their **first role** to the person from the past. Make that role `select: any_known`, `nemesis` or
  `ally`, and say in its `when` what kind of history fits (e.g. `role.them.relationship <= -5`).
- `memory` effects are what karma feeds on: severity 1–10 decides how long and how hard it echoes. Most everyday
  moments are 2–4; reserve 7+ for things a person would bring up at your funeral.
- Keep labels short (they're buttons on a controller). Hints must never reveal hidden traits.

## History rules

- Every historical fact needs `sources:` (at least one, with a `title`) and a `confidence:` of `high`, `medium` or `low`.
- Money is whole numbers in that year's smallest unit: `old_pence` for UK before 15 Feb 1971 (240 = £1),
  `pence` after, `cents` for the US. The validator checks the unit matches the date.

See `content/events/sample_childhood.yaml` and `content/history/legacy_world_events.yaml` for working examples.
