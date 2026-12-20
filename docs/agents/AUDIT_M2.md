# M2 audit — inheritance, heirs, estate, World State, contacts, causality

**Ticket:** A-M2-01
**Lane:** A (Systems)
**Date:** 2026-12-19
**Author:** Agent A
**Status:** audit only (no code changed)

Baseline observer run (50 lives, seed demo): `Legacy records: 0.04 descendants per life · wills: 2.0%`.
Targets from the agent prompt: wills written ≥ 40% of lives dying after 60; descendants per life ≥ 1.2.

## 1. Inheritance and heirs

### Existing code
- `src/engine/heir.ts:9` `keptAssetValue` — sums housing equity, car equity, property portfolio equity, savings, index fund and pension pot, so the heir's cash inheritance excludes assets that stay in the family.
- `src/engine/heir.ts:24` `continueAsHeir(state, heirId)` — the generation handover. Guards: life must have ended, heir must be a living adult child (≥ 18). Clones state, builds a new `Player` from the child NPC, carries over `assets`, `lifestyle` stash, `property`, `justiceLedger`, `memoir`, and wipes the parent's personal record (queue, scheduled, event history, log, paths, etc.). Re-seeds RNG with `seed:heir:<id>:<year>`. Sets `ended = false`.
- `src/systems/memoir.ts:96` `HeirSummary` interface; `src/systems/memoir.ts:106` `heirSummary(sim)` — picks the chosen or best child, reports age/readiness/groomed.
- `src/systems/memoir.ts:126` `groomHeir(sim, childId?)` — marks a child as heir, raises relationship/loyalty/attributes, sets `memoir.heirId` and `memoir.groomed`.
- `src/systems/memoir.ts:145` `HeirPacket` interface; `src/systems/memoir.ts:159` `heirPreview(sim)`; `src/systems/memoir.ts:173` `heirCarryover(sim)`; `src/systems/memoir.ts:178` `transferHeir(sim)` — writes the groomed heir's packet (cash, stash, properties, rivals, title) onto the `LegacyRecord`.
- `src/engine/game.ts:998-1003` `die()` calls `sealLegacy(sim)`, `settleEstate()`, `transferHeir(sim)`.
- `src/ui/App.tsx:66-69` `onContinueAsHeir` — calls `Game.start(continueAsHeir(...))` and saves.

### State fields
- `src/engine/state.ts:169` `Npc.inheritance?: Money`.
- `src/engine/state.ts:160-164` `MemoirState { works, legacyTitle?, heirId?, groomed? }`.
- `src/engine/state.ts:519-536` `LegacyRecord` (id, name, relation, generation, birthDay, parentId, deathDay, inherited, attributes, lifePath, title, willSplit, stash, properties, rivals, inheritedTitle).
- `src/engine/state.ts:752` `memoir?: MemoirState`.

### Gaps
- Descendants are not simulated as full NPCs. Children exist as `Npc` with `relation: 'child'`, but nothing grows them, partners them or has them bear children. `state.legacy` only gains rows when `continueAsHeir` runs or when children are created in tests. Observer shows 0.04 descendants per life.
- `continueAsHeir` requires an adult child (≥ 18) and throws otherwise; there is no path for a minor heir or a line that has died out (the doc wants an unrelated character in the same city who inherits the world but not the assets).
- No era fertility data; no content pack for it (C-M2-02 not started).
- `Npc.inheritance` is additive (`add`) on death; the heir's starting money in `continueAsHeir` subtracts `keptAssetValue`, which keeps housing/savings/pension in the family. This is the one place the "World State carried to the heir" partially happens (assets, stash, property, justice ledger).

## 2. Wills and estate

### Existing code
- `src/systems/estate.ts:12` `CHARITY_ID`.
- `src/systems/estate.ts:14-27` `BeneficiaryOption`, `WillPreviewRow`, `WillPreview` interfaces.
- `src/systems/estate.ts:36` `beneficiaryOptions(sim)` — lists living related/close NPCs plus charity.
- `src/systems/estate.ts:55` `willPreview(sim)` — estate = `netWorth(player) + portfolioNetWorth`; signed flag from `player.will`.
- `src/systems/estate.ts:89` `makeWill(sim, ids, shares?)` — validates (≤ 8, alive), records `player.will`, fires `willReactions`.
- `src/systems/estate.ts:148` `settleEstate(sim)` — divides estate on death: named beneficiaries else living children; charity shares leave the family; debts are written off (estate ≤ 0 returns early with a letter); updates `npc.inheritance` and `LegacyRecord.inherited`/attributes/lifePath.
- `src/systems/estate.ts:206` `shareSummary(preview)`.
- `src/systems/estate.ts:101` `willReactions(sim, previous, next)` — spouse and children react to changes in treatment (grudge/relationship shifts).
- `src/engine/state.ts:427` `Player.will?: { beneficiaries; signedDay; shares? }`.
- `src/ui/FamilyPanel.tsx:26` `FamilyTab = 'dating' | 'partner' | 'children' | 'will'`; `src/ui/FamilyPanel.tsx:31` "Will & Estate" sub-tab; `src/ui/FamilyPanel.tsx:231` `Will` component.
- `tools/observer.ts:239` `willsSigned` counter; `tools/observer.ts:376` `if (s.player.will) willsSigned++`.

### Gaps
- Only 2.0% of lives (50-life run) leave a will. `makeWill` is never called by the engine except in the observer's heir persona (line 155) and in tests. There is no life beat that prompts will-writing (marriage, children, illness, age, property). This is ticket A-M2-02.
- Intestacy follows "living children" only; no content-pack laws (C-M2-01 not started). `settleEstate` hard-codes children-first.
- Estate math uses `BigInt(Math.floor(Number(estate.units) * share))` in `willPreview` (line 80) — a float round-trip on money, which breaks the Money-as-bigint invariant. `settleEstate` does the split in bigint, so preview and settlement can disagree.
- Charity share is a fixed id, not a real NPC; no funeral events.
- No heirloom objects (M2-05): nothing in `state` or `estate.ts`.

## 3. World State carried between generations

### Existing code
- `src/engine/state.ts:682` `brokenAnchors: string[]`; `src/engine/state.ts:684` `anchorLog?: AnchorRecord[]`; `src/engine/state.ts:686` `headlines?: Headline[]`.
- `src/engine/state.ts:688-700` `world?: { crackdownCity, crackdownUntil, appliedRipples, tension, wars, alliances, sanctions, economy }`.
- `src/engine/state.ts:799` `legacy: LegacyRecord[]`.
- `src/engine/anchors.ts:43` `breakAnchor(sim, anchor, source, note)` — records, re-syncs laws, headline, domain reaction, transatlantic ripples.
- `src/engine/anchors.ts:25` `addHeadline`; `src/engine/anchors.ts:108` `recordCounterfactual`.
- `src/engine/worldView.ts:57` `worldField(state, parts)` — read-only `world.*` data paths (anchors, anchorYears, divergence, diverged, unrest, crackdown, tension, wars, warWeariness, sanctioned).
- `src/engine/worldView.ts:35` `anchorDomain`; `src/engine/worldView.ts:52` `crackdownActive`.
- `src/world/property.ts` — property portfolio with rent/mortgage/cashflow; `state.property` (line 703).
- `src/engine/state.ts:1166` save migration defaults `state.legacy` to a founder record.

### What carries over in `continueAsHeir`
- `assets` (housing, savings, index fund, pension) — cloned.
- `lifestyle` stash (buried/crypto/offshore) — cloned (test asserts `loaded.player.lifestyle.stash.offshore`).
- `property` portfolio — cloned.
- `justiceLedger` — cloned (test asserts perpetrator ids unchanged).
- `memoir` (works, legacyTitle, heirId cleared).
- `npcs` map (living and dead) — cloned, minus the heir NPC.
- `memory` — cloned.
- `legacy` array — cloned (heir gets a new row via `transferHeir`).
- `world`, `brokenAnchors`, `anchorLog`, `headlines`, `activeLaws`, `policyModifiers` — cloned (state clone).
- `neighbourhood`, `socialClass` — taken from parent.

### Gaps
- Wealth is partially carried (cash inheritance = estate minus kept assets), but debts die with the player (`settleEstate` writes off negative estates). The doc wants wealth, debts, grudges, favours, reputation and neighbourhood to pass down. Debts are not passed (by design, "debts die with you"); favours/grudges live on the NPC rows (cloned), so they do carry, but there is no explicit "family reputation" or "neighbourhood stat" inheritance beyond cloning.
- `player.flags` is reset to `[]` in `continueAsHeir` (line 49); `criminal_record` does not follow the heir. The doc says the family name carries scandals. `LegacyRecord.rivals` exists but is only populated by `transferHeir`.
- No "family name standing" field; reputation is per-player.
- World State carries over only because the whole state is cloned; there is no explicit handover or summary. A sealed ancestor folder (M2-08) does not exist.

## 4. Contacts and Leverage book

### Existing code (no dedicated model)
- `src/engine/state.ts:176-179` `Npc`: `relationship`, `favour` (0–20), `grudge` (0–20).
- `src/systems/npcMemory.ts:12` `loyaltyOf(npc)`; `src/systems/npcMemory.ts:16` `snitchRiskOf(sim, npc)`; `src/systems/npcMemory.ts:27` `arcOf(npc)`; `src/systems/npcMemory.ts:42` `innerCircle(sim)` (top 8 by snitch risk/loyalty).
- `src/systems/npcMemory.ts:50` `investInNpc(sim, npcId)` — spends a week of average earnings to raise loyalty/favour and lower snitch risk.
- `src/systems/npcMemory.ts:67` `tickNpcMemory(sim)` — twice-yearly drift; re-reads base snitch risk (fix for inflated snitch risk in old saves).
- `src/npc/reappearance.ts` — karma candidate selection weighted by severity, time, domain, favour, grudge, nemesis.
- `src/engine/eventTypes.ts:149-157` `ledger` effect (favour/grudge ±10) in content events.
- `src/ui/FamilyPanel.tsx` and `src/ui/PathsPanel.tsx` reference contacts; no standalone contacts book UI.

### Gaps
- No "Contacts & Leverage book" data structure (M2-06). The model is the Npc fields plus `innerCircle`. A Desk app and a filterable/sortable address book do not exist.
- Hidden traits are never in the ledger (invariant holds: `innerCircle` and `npcMemory` read only relationship/favour/grudge/loyalty/snitchRisk/arc, not attributes). Need to keep it that way in M2-06.
- No "dig for dirt", "call in a favour" action set beyond `investInNpc`.

## 5. Causality across generations

### Existing code
- `src/engine/chronicle.ts:22` `ChronicleLink { title, day, causes: { interaction, day, age, npc }[] }`.
- `src/engine/chronicle.ts:42` `Chronicle.causality: ChronicleLink[]`.
- `src/engine/chronicle.ts:174-183` builds causality from `state.log` entries that have `causes`, resolved against `state.memory` and `state.npcs`.
- `src/engine/state.ts:625` `Card.causes?: string[]` (memory ids that caused a karma card).
- `src/engine/state.ts:638` `LogEntry.causes?: string[]`.
- `src/engine/state.ts:211-223` `MemoryEntry` (id, npcId, day, playerAge, interaction, domain, valence, severity, eventId, resurfaced).
- `src/npc/reappearance.ts` ~line 195 sets `causes` from the strongest ready memories when a karma card fires.
- `src/ui/ChronicleView.tsx` renders the Chronicle (including causality).

### Gaps
- Causality links are within one life only. Nothing links an heir's Chronicle milestone to an ancestor's event. M2-07 needs cross-generation cause links.
- `LegacyRecord` has no field for ancestor cause ids or a sealed ancestor snapshot.
- `continueAsHeir` clears `eventHistory`, `firedHistory`, `lifeEvents`, `log` (new log starts fresh), so the ancestor's causes are not carried in a queryable form — only `state.memory` and `state.npcs` survive. A sealed folder (M2-08) is the natural home for the ancestor's Chronicle.

## 6. Sealed ancestor folder

### Existing code
- None. No sealed folder, no snapshot of an ancestor's Chronicle in state, no Desk app for it.

### Gaps
- M2-08 entirely unbuilt. Needs a read-only snapshot of the dead ancestor's Chronicle (and files/letters/diary) kept in the save, reachable from the heir's Desk. State field TBD (proposal if it touches a contract).

## 7. Heirlooms

### Existing code
- None. No heirloom type, no provenance record, no UI.

### Gaps
- M2-05 entirely unbuilt. Named objects with a history passing through wills. Needs a state field and content (C-M2-03).

## 8. Legacy Map

### Existing code
- `src/engine/chronicle.ts:46` `Chronicle.legacyMap: { name, relation, generation, inherited? }[]`.
- `src/engine/chronicle.ts:199` built from `state.legacy`.
- `src/ui/ChronicleView.tsx` / `src/ui/frame/chronicleFile.ts` render timeline by decade.
- No dedicated Legacy Map screen or city-zoom overlay.

### Gaps
- M2 (Legacy Map) and City zoom are B-lane UI work; A provides the data (`state.legacy`, `state.property`, `state.world`). Data is mostly there; A may need to enrich `LegacyRecord` (generation tracking, inherited assets) — already present.

## 9. Other M2-relevant systems already built
- `src/systems/parenting.ts` `coachChild` — coaches a child's attributes and path; called in estate tests; feeds `LegacyRecord.attributes`/`lifePath` on death.
- `src/engine/schooling.ts` — interactive school life; `describeSchooling` feeds the Chronicle Education section.
- `src/engine/anchors.ts` / `src/engine/worldView.ts` — World State divergence system (DECISIONS #67) is built and persists across generations via state clone.
- `src/world/property.ts` — property portfolio; passes through `continueAsHeir`.
- `src/systems/memoir.ts` — memoir/docuseries, legacy title, heir grooming; `sealLegacy` sets the epitaph.

## 10. Known bugs relevant to M2
- A-BUG-01: Evening Courier shows 1991 front page in 2019 — `paperName`/`addHeadline` in `src/engine/anchors.ts:22` and headline lookup. "Latest one not after today" fix.
- A-BUG-02: snitch risk in old saves — migration in `src/engine/state.ts:1112-1119` already re-reads base snitch risk in `tickNpcMemory` (`src/systems/npcMemory.ts:67`); migration reset of stored snitch risk to base is the open item.

## 11. Recommendations for M2 ticket order (A lane)
1. A-M2-02 Wills: add era-sensible life beats (marriage, children, illness, age, property) that call `makeWill`/prompt the player; make intestacy follow C's laws pack. Fix the float round-trip in `willPreview`.
2. A-M2-03 Descendants: simulate children as full NPCs (grow, partner, reproduce); target ≥ 1.2 per life; needs C-M2-02 fertility data; until then use a placeholder curve and log the gap.
3. A-M2-04 World State to heir: explicit handover list (wealth, debts, grudges, favours, reputation, neighbourhood) — mostly clone; add family-reputation and flag inheritance; document.
4. A-M2-05 Heirlooms: new state field + provenance; content from C-M2-03.
5. A-M2-06 Contacts & Leverage book: build on Npc favour/grudge/loyalty; add actions; keep hidden traits out.
6. A-M2-07 Causality across generations: link heir Chronicle milestones to ancestor events; needs sealed folder.
7. A-M2-08 Sealed ancestor folder: read-only snapshot of ancestor Chronicle in save.

Handoffs needed: B (contacts book UI, Legacy Map, heirloom cards, sealed folder Desk app, causality web UI); C (intestacy laws by era, fertility by decade, heirloom text, will/funeral events).

## 12. Invariants to re-check before each M2 PR
- No React/Electron/DOM/Pixi in `src/engine`, `src/world`, `src/npc`, `src/systems`, `src/paths`, `src/writing`, `src/content`.
- Money stays bigint; `willPreview` float round-trip is a known violation to fix in A-M2-02.
- Saves must keep loading; any new GameState field needs a migration in `deserialiseState` (`src/engine/state.ts:1094`) and a test.
- Hidden traits never appear in live UI or minigames.