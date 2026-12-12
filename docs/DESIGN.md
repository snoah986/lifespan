# LIFESPAN — Consolidated Design Specification

**Status:** Living specification; updated as the build lands. The game is built: a full London or New York life plays
from creation to death to the Chronicle. `docs/DECISIONS.md` records owner decisions and wins over this document.
**Replaces:** Master Design Document v2, v5, and the Master Project Context. Where they conflict, this document wins;
where this document and `DECISIONS.md` conflict, `DECISIONS.md` wins.

> **The one-line pitch:** a life simulation with BitLife's simple, event-driven surface and Football Manager's depth
> underneath — a whole human life, then the next generation, in a real London or New York that remembers everything
> your family ever did.

---

## 1. Pillars

1. **Persistent NPC memory.** Everyone your character meets is stored for good, with a full interaction history.
   No NPC is disposable; no significant interaction is neutral.
2. **Karma through people.** Consequences come back via NPCs, slowly and surprisingly — years or decades later, in
   contexts the player could not predict, but which feel inevitable in hindsight.
3. **Legacy.** Death does not reset the world. The next generation inherits the money, debts, name, genes, buildings,
   laws and scars the last one left.
4. **The Chronicle.** The "win condition" is the life story generated at death. It measures narrative weight, not
   morality.
5. **Niche paths.** Politics, military, celebrity and crime each unlock a complete second game that other players
   never see.

### Design principles (non-negotiable)

- Consequences are **slow and surprising**, never immediate and obvious.
- NPCs **persist** forever.
- The simulation is **legible in retrospect** — every outcome can be traced back to a cause.
- **Depth before breadth** — finish a system before starting the next.
- **BitLife-simple to play, FM-deep to master.** Depth is always available, never forced.

---

## 2. Platform & technology

| Item | Decision |
|------|----------|
| Target | Lenovo Legion Go (gen 1, Z1 Extreme), docked to an external display, Windows 11 |
| Display | Responsive layout; tuned for 1920×1080 and 2560×1440, scales to 4K and 2560×1600 |
| Input | Keyboard + mouse first; full gamepad support (incl. Legion Go controllers): focus-snapping everywhere, bumpers switch tabs, cell-by-cell grids, plus a toggleable virtual cursor (right stick + trigger) for dense Desk apps |
| Shell | Electron (main process: file system, database, saves, video export) |
| Language | TypeScript throughout |
| UI | React (dashboard, Desk, documents, Chronicle) |
| 2D rendering | Canvas/WebGL via PixiJS (street view, city map, minigames, procedural art) |
| Data | SQLite via better-sqlite3, one database file per save |
| Video export | Bundled ffmpeg (for the documentary MP4) |
| AI | **None.** No LLMs, no AI TTS, no network required to play |
| Distribution | Windows installer / portable .exe built by GitHub Actions (Electron version pinned, `@electron/rebuild` for native modules). Tagged builds are pushed from the private repo to a public releases-only repo and/or itch.io |

---

## 3. Setting

### 3.1 Cities

- **London** and **New York**, real neighbourhoods drawn as a stylised illustrated map (real names, rough real
  geography: the Thames, the Hudson/East River, major parks and landmarks).
- Each neighbourhood is a simulated entity with stats that change over time: **wealth, crime, housing cost, school
  quality, institutional trust, gang presence, investment/decay, demographics, character** (e.g. "artists moving in").
- Real historical trajectories drive the baseline (e.g. Docklands regeneration, SoHo's gentrification, the Bronx in the
  1970s), and player/family actions push away from it.

### 3.2 Time span

- The player picks the first character's **birth year: 1945–2010**.
- The game runs on through the present and **into a simulated future** with no end date (see 3.4).

### 3.3 Real history: "real until you diverge"

- A historical timeline of events per country (wars, elections, crashes, strikes, laws, tech arrivals, cultural moments)
  fires on schedule.
- **Global events** (moon landing, fall of the Berlin Wall, 9/11, 2008 crash, pandemic) always happen.
- **National and local events** are conditional. If the player's actions make a real event impossible (e.g. the player
  wins the 1979 election), that thread switches to procedural simulation from that point.
- Real leaders appear in news and events until displaced.
- Every divergence triggers a **Divergence front page**: a full-screen parody broadsheet or tabloid recording the date
  and cause of the timeline split. Front pages are archived and appear in the Chronicle.

### 3.4 The simulated future

After 2026 (or after a divergence), the world is driven by the save's own state: laws on the books, tax and spending,
institutional quality, economy, political balance and tech progression. Elections, recessions, booms, scandals and laws
are generated from that state. Tech advances slowly and plausibly.

### 3.5 Era social history

Discrimination and law are modelled honestly and era-accurately: race, sex, sexuality, class, religion, immigration
status. Shown through **specific events and NPCs** (a landlord's sign, a refused promotion, a police stop, a law that
makes your relationship illegal), not flat stat penalties. Attitudes ease along the real historical curve, and the
player's own actions (activism, solidarity, politics) can shift them in their save's world.

---

## 4. The core loop

### 4.1 Time flow by life stage

| Stage | Ages | Time step | Player role |
|-------|------|-----------|-------------|
| Early childhood | 0–5 | ~1 year | Watch upbringing as moments; very small choices |
| Childhood | 6–12 | ~1 term / season | School minigames, simple choices |
| Adolescence | 13–17 | ~1 month | Full choices, including risky ones |
| Adulthood | 18–~65 | 1 week (skippable to month / year) | Full play |
| Old age | ~65+ | ~1 season → 1 year | Slower life, legacy decisions, will |

"Continue" advances to the next step and **auto-stops** for events, decisions, mail and minigames. Fast-forward options
skip ahead and auto-resolve anything not urgent, but are **interrupted** by:

- **Danger & crises:** health crisis, arrest, a Nemesis scheme landing, a death in the family, disaster or war affecting you
- **People & karma:** an NPC reappearance, a favour being called in, a relationship about to break down
- **Money & markets:** limit/stop orders filled, overdraft or bankruptcy warnings, a market crash, an inheritance
- **History & milestones:** a major historical event, a timeline divergence, a birthday milestone, a new Memory Card

Each category can be switched off in Settings (all on by default). This, plus minigame intensity, gives the **player-controlled length**
(roughly 2 to 20+ hours per life).

### 4.2 Event-led play

The primary experience is a **stream of events with choices** (BitLife-style), presented as illustrated cards over the
dashboard. Sources of events:

- The life engine (age, stage, school, job, health, family, money)
- The historical timeline / future simulation
- The NPC reappearance engine (karma) and Nemesis schemes
- Neighbourhood state (crime, gentrification, gang recruitment)
- Niche-path systems once unlocked

A small proactive action set sits alongside events: clicking places on the street, using the Desk, and short activity
menus (relationships, job, money, health, leisure, crime).

### 4.3 Minigames

Jobs map onto **~12–15 minigame archetypes**, each polished deeply and then reskinned and retuned per industry and era
(e.g. "order juggling" is a 1950s café, a 1980s kitchen or a 2020s delivery dispatcher). Archetypes include conveyor
rhythm, placement puzzle, route optimiser, surveillance monitor, order juggling, evidence builder, node/logic puzzle,
source verification, negotiation/social, resource management and training circuit.

**Headline careers get bespoke minigames:** doctor (diagnostic puzzle), lawyer (argument builder), hacker/programmer,
musician (composition, saved and replayable), athlete (training + match events), plus others as they prove worth it.

- **Intensity:** Minimal (monthly) / Standard (weekly) / Intense (daily, bonus to a unique stat).
- **Auto-resolve:** any minigame can be simulated from the character's stats, with results capped below a good player's.

---

## 5. Characters

### 5.1 Creating the first character

1. Choose **city**, **birth year** (1945–2010), optionally **sex** and **neighbourhood / social class**.
2. The game rolls **3–5 babies** born that year matching the choices — each with real parents (NPCs with jobs, history
   and personalities), a home, a street, genetics and a starting temperament.
3. Pick one. Keep the name their parents gave them, or rename them.

Later characters come from the **Inheritance screen** (section 10). Children in the player's household are
**simulated in full from birth** — school record, friendships, grudges, hidden traumas — shaped by how they were
parented, so a 28-year-old heir arrives with a real, already-tangled life (introduced by a short "their life so far"
recap).

### 5.2 Attributes (1–20 scale)

**Visible** (things a person reasonably knows about themselves):

- Cognitive: intelligence, memory, creativity, analytical, language aptitude, maths aptitude
- Social: charisma, empathy, assertiveness, humour, networking, public speaking
- Psychological: ambition, resilience, courage, adaptability, stress tolerance
- Physical: fitness, strength, stamina, appearance, coordination
- Skills and job stats earned through play (e.g. Flow Mastery, Attention to Detail, Perception, Programming Elegance)

**Hidden** (only ever revealed in the Chronicle):

- wisdom, manipulation, trustworthiness, social awareness, emotional stability, impulse control, integrity,
  forgiveness, paranoia, health constitution
- addiction vulnerability, criminal tendency, mental-health fragility, loyalty threshold, dark triad potential
- genetic risks (cardiovascular, cancer, etc.)

Childhood values of visible stats show as **ranges that narrow** as the character grows and discovers themselves.

### 5.3 Life stats

Health, happiness, stress, wealth/net worth, reputation (local, professional, family-name), plus path-specific meters
when unlocked.

---

## 6. NPCs, karma and Nemesis

### 6.1 NPC model

Every NPC has an identity, personality, career, family, home neighbourhood, life stats and their own simulated life
(they age, work, marry, move, die). Simulation is tiered — **none is ever deleted**:

| Tier | Who | Ticks |
|------|-----|-------|
| Active | Household, workplace, close friends, neighbourhood, active Nemeses and allies | Every player step |
| Background | Everyone else alive the family has met | Yearly |
| Frozen | The dead | Read-only rows (still referenced by memory log, Chronicle, legacy) |

Target: 10,000+ NPCs per dynasty without slowdown.

### 6.2 Memory log

Every significant interaction is stored: NPC id, player age/date, interaction type, life domain (professional, social,
romantic, financial, criminal, family), emotional valence, severity weight, and who else witnessed it.

### 6.3 Reappearance engine

On a schedule, it scans the memory log and picks NPCs whose history plus the player's current circumstances make a
plausible reappearance. Weighted by severity, time elapsed (high severity → longer delays are more likely) and domain
alignment. Consequences inside a few in-game weeks are disallowed.

### 6.4 Consequence resolver

Turns a reappearance into an outcome — positive, negative or complex — based on the whole relationship history, with
enough variance that identical histories don't always give identical results.

### 6.5 Nemesis & favour economy

- Every NPC holds a **favour/grudge ledger** with the player (and with the family name).
- **Favours** can be called in: a reference, a loan, an alibi, a vote, a job.
- **Grudges** past a threshold create an **active Nemesis**: the NPC forms goals against the player, grows in power over
  years, schemes, and returns repeatedly. Nemeses can pass to their children.
- High **Perception** gives hints about hidden schemes.

### 6.6 Contacts & Leverage book

An address book on the Desk that evolves with the era (leather notebook → Rolodex → contacts app/CRM) listing every NPC
the character knows. FM-style filtering and sorting by favour owed, grudge level, career/influence, neighbourhood,
relationship and active rumours. Direct actions: *Get in touch*, *Ask for an introduction*, *Call in a favour*,
*Make amends*, *Dig for dirt*. This turns karma from a passive surprise into an optional strategic layer — the
reappearance engine still delivers the surprises.

### 6.7 Gossip

Notable acts spread through the NPC network and change how strangers treat the character. This feeds street mythology
and celebrity reputation.

---

## 7. Screens

### 7.1 The dashboard (main screen)

Football Manager-style information density, made **easier and more responsive**:

- **Top bar:** date, age, life stage, money, health/happiness/stress, Continue button.
- **Street window:** a large live panel showing the character's street (7.2).
- **Inbox / event feed:** events, mail and decisions.
- **Side navigation:** Me, Relationships, Education/Career, Money, Home, Health, Legacy, plus path tabs when unlocked.
- Everything 1–2 clicks away, animated feedback on every change, and "why?" tooltips that trace causes
  (e.g. "Council tax +3% — budget shortfall from infrastructure fund misappropriation, 1978–84 (your grandfather)").
- UI typography and accents shift subtly by decade; the layout never moves.

### 7.2 The street view

A side-scrolling 2D parallax scene of the character's street: home, neighbours, local shop, school, bus stop, park.
Era-accurate cars, shopfronts, fashion and palette. Seasons and weather. The home's condition reflects wealth and
upkeep; neighbours' behaviour reflects relationships (curtains closed vs waving). World events show on the street
(empty during a pandemic, new cars in a boom). Locations are clickable.

**Zoom levels:** Room (home interior with family photos and the Desk) → Street (default) → Neighbourhood (district
health visible: decay, investment, gang territory) → City (the full stylised London/NY map with the family's history
over the generations highlighted — the Legacy Map).

### 7.3 The Desk

One consistent interface that evolves with the era:

| Era | The Desk |
|-----|----------|
| 1945–70s | Kitchen-table desk: letters, newspaper with job ads, bank passbook, landline + address book |
| 1970s–80s | Typewriter, early home computer if affordable (green/amber DOS-style) |
| Early 90s | Windows-3.1-style GUI, dial-up, BBS, early email |
| Late 90s | 95/98-style; real web, email, file-sharing, early online trading |
| 2000s | XP-style; broadband, instant messaging, online banking, social media from ~2004 |
| 2010s–20s | Modern OS; smartphone notifications, social media, cloud, video calls, crypto |
| Future | Extrapolated from the save's tech progression |

All brands are **parody look-alikes** (no real trademarks); public institutions (NHS, UCAS, IRS, HMRC…) are real.

**Apps:** Email/Letters · Browser (jobs, news, property, social media) · Files (auto-updating CV, records, photos,
player-written diary) · Messaging (ghosting decays relationships) · Spreadsheet (live budget, business accounts,
scenario modelling) · Trading terminal (candlesticks, market/limit/stop orders, news feed; crypto from 2011) ·
Government portal (tax filing minigame, visas, company registration, FOI) · Hacking interface (TIS-100-style
logic puzzles, trace/detection; also algorithmic trading) · Dark web + encrypted messaging (criminal paths) ·
**Evidence seizure** (timed minigame to delete files before police take the machine) · **Legacy archive** (sealed
folder of an ancestor's files, letters, photos and diary).

**Broadcasts:** a radio / news ticker on the Desk that changes with era and city (BBC-style pips and shipping
forecast in 1950s London, pirate radio in the 1980s, cable-news chyrons in 2000s New York), reporting real history,
the simulated future and the player's own notoriety. Text/visual with procedural jingles and SFX; no voice.

Depth is always optional: a player can just open and close the letters; an FM-type player can live in the spreadsheet.

---

## 8. Core life systems

Built in this order inside the core game (all flowing through events, the dashboard and the Desk):

1. **Family & upbringing** — parents' choices, home life, siblings, early moments.
2. **Education** — era/country-accurate school systems (11-plus, grammar/comprehensive, GCSE/A-level, US high school,
   SATs, university/college), school minigames, friendships that become future NPCs.
3. **Careers** — job search through newspaper/browser, CV, interviews, promotion, office politics with NPC bosses,
   unions, redundancy, minigames per job.
4. **Finance** — real historical wages, prices and inflation; banking, debt, mortgages, property market, stocks,
   pensions, tax; later trading and crypto.
5. **Relationships** — friends, dating, marriage, affairs, divorce, children, parenting (shapes descendants), with
   romance shown **suggestively but never explicitly**.
6. **Health** — illness, injury, mental health, addiction risk (from hidden stats), era-accurate healthcare
   (NHS vs US insurance), ageing and death.
7. **Housing & neighbourhood** — renting, buying, moving, gentrification, home condition.
8. **Crime (base layer)** — petty crime, police, courts, prison, criminal record; the gateway to the crime path.
9. **Emigration & travel** — London ↔ New York with era-accurate visas; other countries as travel/war/diplomacy events.

---

## 9. Niche paths (build order)

All four are must-haves. Each is a complete second game that only unlocks for characters who reach it. **Paths chain freely** within one life
(officer → PM; gang → rap celebrity → politician), and each carries its baggage forward: a war record helps a
campaign; a criminal past is a scandal waiting for a tabloid journalist or a Nemesis.

1. **Politics** *(first)* — councillor → MP/Congress → minister → PM/President. Policy sliders with modelled outcomes,
   budget, coalition maths, demographic approval, elections, international relations. **Authoritarian slide** as a
   five-step process (emergency powers → media → judiciary → elections → undeniable) with repression mechanics if
   completed. **War**: readiness from past spending, a turn-based strategic map game, occupation, war crimes and
   tribunals. Laws persist into the future simulation and later generations.
2. **Military & intelligence** — enlisted vs officer tracks, deployments to real or player-caused wars, tactical squad
   minigame with named NPC soldiers, hierarchy politics, PTSD with era-accurate treatment, veteran status,
   intelligence-service grey operations.
3. **Celebrity & fame** — fame split into mainstream appeal, critical respect, cult following, notoriety and longevity;
   tabloid journalists as NPCs with angles; brand deals; entourage NPCs with their own interests; public relationships;
   cancel events (post-2010s).
4. **Crime** — gang membership (offered when circumstances fit, never forced), territory, street reputation, the
   **mythology engine** (stories spread through gossip), conversion of street fame to music, posthumous fan mythology
   (murals, vigils on the map). Organised crime hierarchy. The **serial killer path**: emerges only from hidden
   psychological profile, trauma and repeated adolescent choices, never announced; dual-life management; a parallel
   investigation the player can watch; the procedural true-crime documentary at the end.

Violence: **some depiction** — brief, non-graphic text descriptions; combat minigames for military and gang conflict.

---

## 10. Legacy & generations

### 10.1 World State (persists across generations)

- **Physical:** buildings founded/funded/destroyed, businesses, property, infrastructure, memorials and murals.
- **Political/institutional:** laws, corruption index, police aggression, public service quality, political dynasties
  and enemies.
- **Financial:** estates distributed by the player's **will**, inherited debts, trust funds growing at historical
  returns, inherited businesses with existing staff and reputation.
- **Social/reputational:** the family name's standing, partial inheritance of contacts and grudges, scandals that follow
  the name.
- **Genetic/psychological:** probability-weighted inheritance of health risks, aptitudes and psychological patterns.

### 10.2 Death → Inheritance → Next character

1. Death event → end-of-life reflection.
2. **Chronicle** (section 11).
3. **Inheritance screen**: everything passed on and everything not ("Estate value at death: zero").
4. Choose the next character from descendants (children or nearest relatives), each with a personality shaped by
   genetics, upbringing quality and a random modifier. If the line has died out, start an unrelated character in the
   same city who inherits the world but not the assets.
5. The ancestor's files appear as a sealed folder on the new character's Desk.

### 10.3 Named heirlooms

Persistent physical objects a character can acquire or make (a 1952 watch, an unregistered revolver, a black-cab badge,
a master tape, a wedding ring). They sit visibly in the Room view or on the Desk, keep a **provenance record** of every
owner and what happened with them, can be pawned, sold, stolen, lost or fought over in wills, and appear in the
Chronicle.

### 10.4 Legacy Map

The City zoom with a historical overlay: family tree, properties and institutions across generations, a timeline of
family and world events, and the **Legacy Score** (influence, not goodness).

---

## 11. Death: the Chronicle

### 11.1 Format: an in-world encyclopedia page

The Chronicle is a **Wikipedia-style article** about the character (in-world, parody-branded), with:

- Infobox (portrait, born/died, occupation, known for, spouse(s), children, net worth)
- Sections generated from the life: Early life · Education · Career · Personal life · Later life · Death · Legacy —
  plus path-specific sections (Political career, Military service, Criminal activity, Controversies, War crimes…)
- **Linked pages:** the obituary, private letters from NPCs, the Memory Card album, newspaper clippings, and
  path-specific documents (police case file, fan forum, victim impact statements, interview transcripts)
- Links to relatives' pages, so the family across generations becomes a small wiki.

**Causality web:** major milestones in the article (e.g. "Bankrupt, 1994", "Killed by a former associate") are
clickable and show the 4–6-step chain of people, interactions and choices that led back to an earlier, often minor
decision. Built directly from the memory log and consequence resolver records, so it is always true.

**Chronicle Score** measures narrative weight (fullness of the life), not morality.

### 11.2 Obituary variants

Respected professional (broadsheet), politician (legacy assessment; a dictator's comes from a foreign paper),
criminal celebrity (official and street records side by side), ordinary life (short obituary, long letters section),
serial killer (a public record failing to reconcile two people).

### 11.3 Memory Cards

An **emotional album only** — illustrated keepsakes of key moments (image, date, short text). No gameplay effects.
They feed the Chronicle and documentary.

### 11.4 Documentary

Optional after the Chronicle: a 3–8 minute MP4 built from **captions and title cards, era-styled newspaper clippings,
recorded street/city footage, NPC interview cards with subtitles, statistics cards and a procedural score — no voice**.
The final shot is always the character's street in the following generation.

---

## 12. Procedural writing (no AI)

Events and grammars live in **content packs** under `content/` — `.yaml` (hand-edited) or `.json` (Gemini output),
validated on load with clear error messages, so the owner can add or rewrite writing without touching code.
One syntax, everything dynamic in double braces: `{{npc.fullName}}` (data), `{{npc.firstName:possessive}}` (filters),
`{{walk|wander}}` (alternatives), `{{uk:pavement|us:sidewalk}}` (region), `{{@rule_name}}` (grammar rule).
Full guide: `content/README.md`. Historical figures must carry a `source`.

All text — events, letters, emails, news articles, obituaries, Chronicle sections, NPC dialogue, forum posts,
interview transcripts — is produced by a **procedural writing engine**:

- Large **template grammars** (Tracery-style, but typed and data-aware) with many variants per sentence slot.
- Fed by **real simulation facts**: names, dates, places, relationships, memory-log entries, stats, era.
- **Era/region voice**: British vs American English, period vocabulary and typography.
- **Anti-repetition**: tracks recently used phrasings per save.
- **House voice: literary, grounded, dry wit.** Serious and humane, understated humour where life is absurd, never silly.

---

## 13. Art & audio

- **Art:** procedural code-drawn — bold flat graphic-novel style, thick outlines, era palettes. Buildings, vehicles,
  people, interiors and portraits are assembled from parameterised parts, so they vary endlessly and change with era,
  wealth, season and condition.
- **Sound:** Creative Commons ambience and effects from Freesound (credits file in the build).
- **Music:** procedurally generated, reacting to era, life stage and mood.

---

## 14. Saving

- **Ironman (default):** a single autosaving timeline, no reloads.
- **Free mode:** chosen at world creation; manual saves and reloads; its Chronicles are marked "Free mode".

---

## 15. Content standards

- Mature game. Violence: brief non-graphic depiction. Romance: suggestive, never explicit.
- Era discrimination modelled honestly and never mocked.
- Dark paths show consequences and victims; the game never editorialises, but it never glamorises either.
- Real people appear only as public figures in historical events, never as playable characters or in invented scandals.

---

## 16. Architecture

```
lifespan/
  AGENTS.md             rules for every AI assistant (CLAUDE.md points here)
  docs/                 DESIGN.md, DECISIONS.md, AI_WORKFLOW.md, source design docs
  electron/             main process: window, saves, SQLite, ffmpeg export
  src/
    content/            content-pack loader + cross-pack validation
    engine/             time loop, life stages, event scheduler, consequence resolver
    world/              cities, neighbourhoods, history timeline, future sim, legacy World State
    npc/                NPC model, memory log, reappearance engine, Nemesis/favours, gossip
    systems/            education, career, finance, relationships, health, housing, crime, migration
    paths/              politics, military, celebrity, crime (each self-contained)
    writing/            procedural text engine + grammars per domain/era/region
    data/               historical events, prices/wages, school systems, jobs, neighbourhoods
    ui/                 React dashboard, cards, panels, the Desk and its apps, Chronicle wiki
    render/             PixiJS street view, zooms, city map, procedural art
    minigames/          one self-contained module per minigame
    audio/              SFX player, procedural music
  content/              content packs (.yaml / .json): events, grammars, timeline, wages/prices, vocab
  tools/                content validator, JSON Schema export, headless observer CLI
  assets/               fonts, Freesound SFX (+ CREDITS)
```

Engine code is **pure and deterministic** (no UI dependencies), so it can be tested headlessly and run a whole life in
seconds for balancing.

- **Seeded RNG streams per subsystem** (world, karma, health, NPC life, minigame auto-resolve, text…), so cosmetic
  randomness or opening a panel never shifts a gameplay roll.
- **Money** is stored as 64-bit integer minor units (BigInt-safe) and displayed by an era currency formatter,
  including pre-decimal £sd before 15 February 1971 and dollars in New York.
- **Observer mode:** a headless CLI simulates 1,000+ lives in batch and reports distributions (lifespans, wage-to-rent
  ratio by decade, reappearance and Nemesis rates, death causes) to catch balance bugs before playtesting.

---

## 17. Build plan

### Milestone 1 — First playable: one full life in London (thin but complete)

Scope lock: **one London neighbourhood archetype, 4–5 starter careers, ~150 core events.**

Status (✅ done · ◐ started, thin · ☐ not started):

- ✅ Step 0: shared contracts, content loader + `npm run validate:content`, generated JSON Schemas, CI checks
- ✅ Money (exact £sd/decimal/USD) and calendar; economy lookups (wages, prices — placeholder data until Gemini G1)
- ✅ Character creation (choose year/sex/class → pick from four rolled babies)
- ✅ Life-stage time loop with Continue / month / year fast-forward and auto-stops (interrupt categories)
- ✅ Event engine, NPC model, memory log, reappearance engine, favour/grudge ledger, nemesis
- ✅ Basic education (UK, incl. eleven-plus and ROSLA), six careers, retirement, simple finance, era-aware mortality
- ✅ Death → Chronicle page + obituary (hidden traits revealed only here)
- ✅ Procedural writing engine v1 + YAML/JSON content packs
- ✅ Headless observer CLI (`npm run observe`)
- ✅ Electron + React shell, gamepad/keyboard navigation, Ironman autosave (JSON files — see note)
- ✅ GitHub Actions Windows build → portable .exe artifact
- ◐ Event library: ~22 starter events (target ~150) — Gemini
- ◐ London history: 12 world events — Gemini
- ✅ One real minigame: **factory conveyor** (Freebuff, `src/minigames/factory_conveyor/`) — playable from "Work a shift" as a factory worker; three era looks; stat-based auto-resolve capped at 0.7
- ☐ Dashboard street view (PixiJS, one neighbourhood type, era changes, seasons)
- ☐ A basic era Desk (letters → email)

Note on saves: Milestone 1 stores each life as one JSON file in the app-data folder (written atomically). SQLite
(better-sqlite3) is deferred until saves need querying (multi-generation worlds, Milestone 2) — pending owner OK.

### Milestone 2 — Generations
Inheritance, will, fully simulated descendants, World State, Legacy Map, sealed ancestor folder, heirlooms,
Contacts & Leverage book, Chronicle causality web.

### Milestone 3 — Depth of core systems
Full education (UK + US), careers + more minigames, full finance (property, stocks, spreadsheet, trading terminal),
relationships and parenting, health, housing, the neighbourhood and city zooms.

### Milestone 4 — New York + emigration

### Milestone 5 — Politics path (+ future simulation driven by laws/economy, divergence front pages)

### Milestone 6 — Military & intelligence · Milestone 7 — Celebrity · Milestone 8 — Crime (gang + serial killer)

### Milestone 9 — Documentary engine, remaining Desk apps (government portal, hacking, dark web, seizure), polish

---

## 18. Legacy prototype

Harvested and removed (DECISIONS.md #62): attributes → `src/engine/attributes.ts`; world events →
`content/history/legacy_world_events.yaml`.
