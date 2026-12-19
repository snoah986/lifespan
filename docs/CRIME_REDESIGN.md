# Crime path redesign — plan for owner review

Status: **APPROVED PLAN, not built yet** (owner answered §11 on 19 Dec 2026). Tickets are in `docs/agents/BOARD.md`,
section "Crime redesign". New contracts below need the owner's OK (AGENTS.md §4) and, once
approved, a row in `docs/DECISIONS.md` written by the owner.

## 1. What the owner asked for (survey, 19 Dec 2026)

| Topic | Decision |
|-------|----------|
| Granularity | Postcode / block / Kiez turf, and it is **dynamic**: crews form where an area declines and move when it gentrifies. |
| Era | Crime changes by city **and** era, 1945 → simulated future. |
| Cities | London, New York and Berlin, **all at the same full depth**, built together. |
| Real gangs | **All fictional** crews and firms (historical ones too), on **real geography** and real historical patterns. |
| Belonging | **Roots and relationships**: where you grew up, school, family, cousins, years on the estate, who vouches for you. A rich kid from Kensington cannot join a Wood Green crew; he gets his own routes. Race is never a stat. |
| Dynamics | A **neighbourhood economy sim** drives where crime goes; history drives it until the player's life diverges. |
| Youth | **Exploitation framing**: under-18s can be groomed in (debt, cousins, phones), with exits and real youth justice. |
| Knives | Big part of London. Carrying is a choice; victims stay in the world; outcomes off-screen; fear touches non-offenders too. More knife content than a minimal pass. |
| Play | Event cards; crew and rank ladder; exits and consequences. (Map turf layer not requested — see §11 Q1.) |
| Existing path | **Rebuild on top**: keep heat, laundering, justice, prison, probation; the street layer goes underneath; today's syndicate becomes the top of the ladder. |
| Crime types | Street gangs, drugs and supply lines, organised crime, fraud and white-collar, property and acquisitive crime. |
| Systems depth | Crews as living NPC groups; full local justice; local voice and slang; community and families. |
| Way out | **Drill / rap as a fully simulated exit**: scene ladder, the street pulls back, crossover with the crew, built on the existing fame path. Played as **cards + a release studio** (no minigame). |
| Builders | Plan first; owner reviews before anyone builds. |

Note: the owner did not tick "sourced history pack", but AGENTS.md §5 already requires `sources` and `confidence` on
every historical fact, and Agent C works with a verifier pass. That stays mandatory. Fictional crews need no source;
the history they sit on (crime rates, policing operations, laws, drug eras) does.

## 2. What exists today (to keep or replace)

| Piece | File | Fate |
|-------|------|------|
| Generic crime path, "the trade", crew, contacts, raids | `src/paths/crime.ts` (1,552 lines) | Split: street layer replaces the low end; heat, raids, laundering, contacts stay as the shared core. |
| Enterprise scaling, supply routes | `src/paths/crimeScale.ts` | Becomes the "supplier / organised" tiers above the street. |
| Syndicate | `src/paths/syndicate.ts` | Top of the ladder, reached only from the streets or a firm. |
| Fraud | `src/paths/fraud.ts` | Becomes the white-collar branch (the "Kensington route"). |
| Prison, probation, licence | `src/paths/crime.ts`, `prison.test.ts` | Keep; add youth custody and country rules. |
| Neighbourhood pressures | `src/world/neighbourhoods.ts` (`crimeExposureBp`, hard-coded working / gentrifying sets) | Replaced by a data-driven deprivation model (§4). |
| Justice packs | `content/justice/*_justice_system.json` (a handful of rules per country) | Extended with youth, weapons, joint enterprise, RICO etc. (§7). |
| Map "Turf & heat" layer | `src/ui/map/cityMap.ts:166` (syndicate holds the roughest districts) | Fed by the new turf model. |
| Fame path, music lane, studio notable career | `src/paths/fame.ts`, `src/notable/engine.ts` | The drill / rap exit builds on these (§9). |

Known bugs this fixes (from the owner's play videos): crime open at 14 with three different age rules; a 15-year-old
tried in a Magistrates' Court with an adult fine; arrested with 0 heat; "Black Maria" in 2041; one crime system for
every city.

## 3. Shape of the system

```
neighbourhood economy (yearly)  ──▶  deprivation per area  ──▶  crews form / grow / split / move
          ▲                                                           │
   history packs until divergence                                     ▼
                                                    turf cells (postcode / block / Kiez) owned by crews
                                                                      │
player roots & ties ──▶ belonging score per crew ──▶ offers, grooming, rank ladder, beefs
                                                                      │
                                   incidents (knife, robbery, raid) ──▶ local justice ──▶ prison / exits
                                                                      │
                                                  drill / rap exit (fame path) pulls out or drags back
```

Everything stays in the pure core (`src/world/`, `src/npc/`, `src/paths/`), seeded RNG only, money as `Money`.

## 4. Neighbourhood economy and turf (new contract)

- **Area model.** Every map district per city gets a yearly state: `deprivationBp`, `rentBp`, `youthServicesBp`,
  `policingBp`, `estateShareBp`, `gentrificationBp`, `drugMarket` (era product + demand), `violenceBp`. Seeded from a
  new history pack per city (sourced, with confidence) up to the divergence year, then simulated from the economy
  (`src/world/economy.ts`), housing, laws and player actions.
- **Turf cells.** Below districts: London outward postcodes (N22, N17, SE15…), NYC blocks grouped by precinct, Berlin
  Kieze. Each cell has an owner crew (or none), contested flag, and a heat value. Cells are content (geography),
  crews are simulated.
- **Dynamics.** When deprivation in an area crosses a threshold for several years, a crew can form there (from local
  NPC youth) or an existing crew expands into it. Gentrification raises rents, cuts estates, raises policing: crews
  lose cells and either fold, move outward, or switch to supply lines. Over decades crime visibly migrates.
- **History anchoring.** Until divergence the pack sets where hotspots were in each era (e.g. London: East End and
  south London firms in the 1950s–60s; inner-city estates in the 1980s–90s; outer boroughs and county lines after
  2010). Fictional crew names, real places and dates.

## 5. Crews as living NPC groups (new contract)

- A crew: fictional name, home cells, era style (firm / gang / crew / clan / family), rank ladder, members (NPCs that
  persist, age, get jailed, die, leave), alliances and beefs with neighbouring crews, reputation, money.
- Ladders by type and era, e.g. London 2010s street crew: *younger → older → running a line → link / supplier*;
  1960s firm: *runner → frontman → lieutenant → guv'nor*; NYC family: *associate → soldier → capo*.
- Beefs are memories between crews and individuals; they flare from incidents, music, insults online, prison.
  NPCs never get deleted (invariant 5); dead members are frozen and remembered.

## 6. Belonging, youth entry and the "Kensington route"

- **Belonging score per crew** from: grew up in a cell or the next one, years lived there, school, family and cousin
  ties, friends in the crew, someone vouching, tests passed, prison time together. Class, money and postcode shape
  these ties; **race is never an input** (invariant 7). Prejudice appears only through specific NPCs and events.
- A rich kid from Kensington has no ties in Wood Green, so street crews treat him as an outsider, customer or mark.
  His routes: dealing to a middle-class network, the private-school drug scene, fraud, later white-collar crime and
  laundering. Moving into an area lets a newcomer slowly build ties, but it is long and dangerous.
- **Under-18s** can be drawn in through grooming: an older's attention, a debt (a "robbed" package), a phone, an older
  cousin. Written as exploitation, never as a career fair. Exits always exist: youth worker, coach, teacher, faith,
  a family move, sport, music. Youth justice applies (§7). The age rules in the UI come from one place, not three.

## 7. Full local justice (extends `content/justice`)

All era-bounded and sourced. Examples, not an exhaustive list:

- **UK:** youth court, referral orders, appropriate adult, detention and training orders; joint enterprise (and the
  2016 *Jogee* change); knife possession and the two-strikes minimum term; Serious Violence Reduction Orders; stop
  and search eras; county lines prosecuted as modern slavery; spent convictions for youth records.
- **US (New York State and federal):** Family Court and juvenile delinquency, raising the age of criminal
  responsibility (2017–19 phase-in), plea bargaining, Rockefeller drug laws and their reform, RICO, stop-and-frisk
  era and its ruling, three-strikes where relevant.
- **Germany (Berlin):** Jugendstrafrecht and Jugendgerichtshilfe, Jugendarrest, the clan-crime policing era, asset
  confiscation.

## 8. Knife crime, violence and fear

- **Carry or not** is a real decision with costs: stop and search risk, the minimum term for repeat possession, a
  higher chance that a confrontation turns fatal, and that you get stabbed yourself.
- **Off-screen outcomes:** one dry line, then the aftermath — A&E, the police tape, a court date, a funeral, a mural,
  a mother on the local news. Never a blow-by-blow fight (invariant 7).
- **Victims persist:** the injured or dead NPC keeps family, friends and a crew, who remember; karma returns years
  later, weighted by severity (invariant 5).
- **Fear for everyone:** living in a hotspot affects law-abiding players — a friend stabbed, a route you avoid, a
  parent who moves the family out, a school lockdown, a postcode you can't cross.
- More knife content than a minimal pass, across eras: the 2008 and 2017–19 London spikes, policing responses,
  campaigns, bereaved families.

## 9. Drill / rap as a way out (built on the fame path)

- One music system: the existing fame path's music lane and the studio notable career, extended — not a second system.
- **Scene per city and era:** London grime and UK drill (pirate radio → mixtapes → YouTube freestyle series →
  streaming); New York hip-hop and NY drill; Berlin Deutschrap. Each era has its platforms and gatekeepers.
- **Scene ladder:** bedroom recordings → a freestyle series → a viral track → an independent deal → a major deal or
  touring.
- **The street pulls back:** lyrics, old beefs and the crew name follow you; lyrics can be used as evidence; rival
  crews react to tracks; police can stop shows (UK Form 696 era). Success can be a real way out — or drag you back.
- **Crossover with the crew:** crew members feature, ask for money, cause trouble; success can pull them out too.
- **Release studio (cards):** pick theme (real life, the come-up, the beef, the pain), collaborators, video, release
  slot. Result from skill, the scene's current trend, street credibility and luck. No minigame.

## 10. Crime types per city (all three at full depth)

| Type | London | New York | Berlin |
|------|--------|----------|--------|
| Street gangs and turf | postcode crews by era | block / project crews by era | Kiez groups, later clans |
| Drugs and supply | street dealing → county lines | street corners → interstate corridors | street dealing → port imports |
| Organised crime | firms → syndicates (top of ladder) | Five-Families-style families (fictional) | clans and rings (fictional) |
| Fraud and white-collar | cheque fraud → cyber fraud, property laundering | Wall Street-adjacent fraud, laundering | invoice and benefit fraud, laundering |
| Property and acquisitive | burglary, joyriding → keyless car theft, moped phone snatching, shoplifting, fencing | the same by era | the same by era |

Plus **local voice and slang** packs per city and era (grammar packs, dry and grounded, never parody), and
**community and families** events (mothers, youth workers, faith leaders, teachers, victims' families).

## 11. Owner answers (19 Dec 2026)

1. **Map: yes.** The Map's "Turf & heat" layer shows the new turf cells, crew borders, contested cells and police
   operations, month by month (replaces the syndicate-holds-the-roughest-districts rule in `src/ui/map/cityMap.ts`).
2. **Divergence: the owner asked which is better. Chosen: a hybrid.** The city-wide picture (which areas are hotspots,
   which crime is in fashion, policing eras, laws) follows sourced history up to the last sourced year of the packs
   (today 2026), whatever the player does, then the simulation runs it. The player's own crew, the cells it fights over
   and the NPCs it touches diverge from the first serious act. Why: a single life should not rewrite London's history
   because of one burglary, but what the player does to their own streets must matter immediately.
3. **New contracts: yes.** Claude Code adds the pack kinds and schemas (X-CR-01) before any agent builds on them.
4. **Order: the owner asked which is better. Chosen: layers, with a vertical slice first.** Step 1: contracts and the
   engine for all three cities, proven on one era (2010s) in London, New York and Berlin at full depth, so the whole
   loop (economy → crews → belonging → incidents → justice → music exit) is playable early. Step 2: every other era
   for all three cities, at the same depth. Step 3: polish and balance from playtests. Why: all three cities share one
   engine, so building it once and proving it on three cities catches city-specific assumptions early, and the owner
   gets something playable months sooner than "all eras first".

## 12. Tickets

In `docs/agents/BOARD.md` under "Crime redesign". X-CR-01 (contracts) comes first and is Claude Code's; engine
rows are Agent A's, screens Agent B's, research and packs Agent C's. Agent C may research now and write packs once
X-CR-01 is merged.
