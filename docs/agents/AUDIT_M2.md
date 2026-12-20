# M2 audit — inheritance, heirs, estate, World State, contacts, causality

Ticket A-M2-01. No code. Lines refer to branch `feat/a-m2-01` (base PR #16).

## 1. Wills and estate

What exists:
- `src/engine/state.ts:427` — `Player.will?: { beneficiaries: string[]; signedDay: Day; shares?: Record<string, number> }`.
- `src/systems/estate.ts:44` — `beneficiaryOptions(sim)`: living NPCs plus `CHARITY_ID` (`estate.ts:13`).
- `src/systems/estate.ts:63` — `willPreview(sim)`: rows, shares and summary from `netWorth(player)` + `portfolioNetWorth(sim)`.
- `src/systems/estate.ts:97` — `makeWill(sim, ids, shares?)`: writes `player.will`, logs the event.
- `src/systems/estate.ts:156` — `settleEstate(sim)`: named living beneficiaries, else living children; splits by weights; adds correspondence to heirs; nothing passes when there are no heirs or debts exceed assets.
- `src/systems/estate.ts:214` — `shareSummary(preview)` for UI text.
- `src/engine/annals.ts:46` `businessEquity`, `:59` `portfolioValue`, `:67` `estateValue`, `:71` `snapshot`, `:76` `snapshotOf`, `:107` `recordAnnal` (`state.annals`, `state.ts:799`).
- Called from `src/engine/game.ts:1001-1014` on death (`settleEstate` after `recordAnnal`).

Gaps:
- No intestacy rules from the laws pack: fallback is living children only, split equally (`estate.ts:173-176`). No spouse, parental or sibling fallback, no era/jurisdiction rules.
- `settleEstate` uses `netWorth(player) + portfolioNetWorth(sim)` only. Business equity (`annals.ts:46`), assets in `state.property` and other debts are not in the estate.
- No will-writing life beat in the engine: `makeWill` has no scheduled trigger. Observer: wills 4.5% (`LOG_A` 2026-12-19 A-PT-09 run).

## 2. Heirs and generational hand-off

What exists:
- `src/engine/heir.ts:24` — `continueAsHeir(state, heirId)`: requires ended life and a living adult child (`relation === 'child'`, age >= 18, alive); clones state, makes the child the player, keeps `player.assets`, subtracts kept asset value from inheritance (`keptAssetValue` `heir.ts:9`), resets queue/log/scheduled/annals/event history, keeps NPCs and `state.legacy`, resets memoir heir.
- `src/systems/memoir.ts:86` `sealLegacy`, `:106` `heirSummary`, `:126` `groomHeir`, `:145` `HeirPacket`, `:159` `heirPreview`, `:173` `heirCarryover`, `:178` `transferHeir` (writes `willSplit`, `stash`, `properties`, `rivals`, `inheritedTitle` onto the heir's `LegacyRecord`).
- `src/engine/state.ts:517-536` — `LegacyRecord`; default founder at `state.ts:1171`.
- Tests: `src/engine/heir.test.ts` (2 tests).

Gaps:
- No heir beyond a direct adult child; grandchildren cannot inherit.
- `continueAsHeir` keeps the whole state clone (NPCs, property, businesses, world ledgers stay) but resets `next.log` to one entry (`heir.ts:83-91`), so the family chronicle is not stitched to the new life.
- `rivals` carried only in `transferHeir` when the heir was groomed; other heirs get no packet record.

## 3. World State

What exists:
- `src/engine/state.ts:688-702` — `state.world`: crackdown, appliedRipples, tension, wars, alliances, sanctions, economy.
- `src/engine/state.ts:685` — world headlines; `src/engine/ripples.ts:55` `monthlyRipples(sim)`; `state.crossLinks` (`state.ts:808`) stores applied/seen ripple ids.
- `src/engine/annals.ts:107` — yearly snapshot; `src/engine/chronicle.ts:67` `buildChronicle`, `:210` `chronicleToText`.

Gaps:
- No sealed read-only ancestor snapshot in the save (A-M2-08); Chronicle is rebuilt from live state and the old `log` is replaced (`heir.ts:83`).
- `state.world` is global, not per-generation; no record of which world facts passed.

## 4. Contacts, favours and grudges

What exists:
- `src/engine/state.ts:170-181` — `Npc`: relation, bond, context, metDay, relationship (−100..100), favour (0–20), grudge (0–20), nemesis, occupation, isBoss, lastReappeared.
- `src/systems/npcMemory.ts:12` `loyaltyOf`, `:16` `snitchRiskOf`, `:27` `arcOf`, `:37` `arcLabel`, `:42` `innerCircle`, `:50` `investInNpc`, `:67` `tickNpcMemory` (called monthly from `game.ts:733`).
- `src/npc/reappearance.ts` — reappearance engine and karma weights.
- `src/engine/conditionTypes.ts` — conditions on favour/grudge for content.
- Hidden traits live only in `src/engine/attributes.ts` and are not in these records.

Gaps:
- No "Contacts & Leverage" book model (A-M2-06): favour/grudge are numbers on each NPC, with no ledger of who owes whom or what the player knows.
- Only `rivals` (grudge list) are copied onto the heir packet; favours and contacts are not.

## 5. Causality across generations

What exists:
- `LogEntry.causes` at `src/engine/state.ts:625` and `:638`.
- `src/engine/chronicle.ts:17-35` — ChronicleSection, ChronicleLink, Chronicle; `buildChronicle` `:67` builds links from log causes/ripples.
- `src/engine/ripples.ts:55` — ripple notes (`state.ripples`, `state.ts:803`).
- `LegacyRecord` (`state.ts:517-536`) has no cause link to ancestor events.

Gaps:
- Chronicle causes only link events in the current `state.log`. `continueAsHeir` resets `log` (`heir.ts:83-91`), so descendant events cannot cite an ancestor's event id (A-M2-07).
- `recordAnnal` snapshots carry numbers, not causes.

## 6. Observer baseline (A-PT-09 run, 200 lives, 1945–2010, seed demo)

- wills 4.5% (target >= 40% of lives dying after 60), descendants 0.27 per life (target >= 1.2), 0.00 missing text, 675/892 events fired.
- Heir packets 4 across 200 lives.

## 7. Order and hooks for the M2 tickets

1. A-M2-02 wills: will-writing triggers (marriage, child, illness, property, age) in `estate.ts` or new `systems/wills.ts`; intestacy from laws pack; extend `settleEstate` (`estate.ts:156`) to spouse/children/parents/siblings and business/property/debt.
2. A-M2-03 descendants: full child NPCs, target >= 1.2; feeds `heir.ts:27`.
3. A-M2-04 World State to heir: extend `heir.ts:24` and `memoir.ts:178` to carry favours, grudges, reputation, neighbourhood, debts.
4. A-M2-05 heirlooms: new Heirloom type on `GameState` and `LegacyRecord` (`state.ts:517`), passed in `settleEstate`.
5. A-M2-06 Contacts & Leverage book: build on `Npc.favour`/`grudge` (`state.ts:175-177`) and `npcMemory.ts`; never include hidden traits.
6. A-M2-07 causality: keep an ancestor event index across `continueAsHeir`, link `chronicle.ts:22` to ancestor entries.
7. A-M2-08 sealed ancestor folder: read-only snapshot next to `legacy`, written in `game.ts:1012-1014`, kept in `continueAsHeir`.
