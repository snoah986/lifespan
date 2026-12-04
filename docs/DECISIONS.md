# LIFESPAN — Decisions Log

Every design decision made, in order, with the reason. Newest decisions go at the bottom.
When this file and an older design document disagree, **this file wins**.

Sources consolidated: Master Design Document v2 (Legacy & the Desktop), Master Design Document v5
(Visual Answer, Niche Paths, Documentary Engine), Master Project Context v1.0.

---

## Session 1 — Foundation Q&A (2026-12-03)

| # | Topic | Decision | Notes / reason |
|---|-------|----------|----------------|
| 0 | Platform | **PC only — Lenovo Legion Go (gen 1), docked, Windows.** | The iOS / Swift / Swift Playgrounds plan in the Master Context is dropped entirely. Only its design pillars, principles and layered build order are kept. |
| 1 | Tech stack | **Electron + React**, SQLite, 2D canvas (e.g. PixiJS) for street view & minigames. | Matches v5 and the existing React code. UI-heavy systems (desk OS, documents, Chronicle) are natural in web tech. |
| 2 | Who builds | **Claude builds it in the repo**; owner plays builds on the Legion Go and gives feedback. | |
| 3 | Countries | **UK + USA.** | |
| 4 | Cities | **Real cities.** | |
| 5 | Which cities | **London + New York.** | |
| 6 | Start year | **Player picks the start (birth) year.** | |
| 7 | Start-year range | **1945 – 2010.** | Post-war onwards. Earliest visual/price/event content needed: late 1940s. |
| 8 | After 2026 | **The simulation continues into a procedurally generated future, driven by the save's own laws, economy and politics.** | Two dynasties reaching 2040 can live in very different worlds. |
| 9 | Time flow | **Pace changes by life stage.** | Childhood moves fast (yearly), adulthood finer (weeks), old age speeds up again. |
| 10 | Length of a life | **Player controls it** (via minigame intensity + fast-forward). | Roughly 2 hours to 20+ hours per life depending on choices. |
| 11 | AI | **No AI at all — but text must be as dynamic as possible.** | No Ollama, no LLMs, no AI TTS. All writing is procedural: deep template grammars fed by real simulation data. |
| 12 | Art | **Procedural code-drawn art.** | Bold flat graphic-novel style, thick outlines, era palettes; buildings, cars, people assembled from parts. |
| 13 | City map | **Real neighbourhoods, stylised.** | Real neighbourhood names and rough geography (rivers, parks, landmarks), drawn as an illustrated map. Each neighbourhood has evolving stats. |
| 14 | Character creation | **Mix: choose basics, then pick from rolled babies.** | Player sets year, city, optional sex and class/neighbourhood → game rolls 3–5 babies matching → pick one → name them (or keep the parents' choice). |
| 15 | Era social history | **Model it honestly.** | Era-accurate discrimination and law (race, sex, sexuality, class) shown through specific events and NPCs, not flat penalties. Eases with time and can be shifted by player actions in the save's world. |
| 16 | Violence depiction | **Some depiction.** | Brief, non-graphic text descriptions of acts; combat minigames allowed for military/gang conflict. Never gratuitous. |
| 17 | Real history | **Real until you diverge.** | Real events and leaders happen unless the player's actions make them impossible. Global events (moon landing, 9/11) always happen; national politics bends when the player changes it. |
| 18 | Controls | **Keyboard + mouse first, full controller support.** | |
| 19 | Main screen | **FM-style dashboard with a street-view window.** | |
| 20 | Childhood | **Watched, then gradually playable.** | 0–5 watched as moments with small choices; 6–12 school + simple choices; 13–17 full choices incl. risky ones. |
| 21 | Memory Cards | **Purely an emotional album.** | Illustrated keepsakes of key moments. No stat effects. Feed the Chronicle and documentary. |
| 22 | Nemesis system | **Grudge layer + two-way favour economy.** | Every NPC keeps a favour/grudge ledger. Allies' debts can be called in. Badly wronged NPCs become active enemies who scheme, grow and return; Perception helps spot their plans. Sits on top of the karma/reappearance engine. |
| 23 | Pre-computer life | **Era-specific "Desk".** | One consistent interface slot that evolves: letters, newspaper job ads, bank passbook, landline + address book → typewriter → home computer → internet. |
| 24 | Brands | **Parody look-alikes.** | Original names evoking real brands (no real trademarks). Public institutions (NHS, UCAS, IRS, etc.) stay real. |
| 25 | Skipping minigames | **Auto-resolve with a penalty.** | Any minigame can be simulated from stats, capped below a good player's result. |
| 26 | Saving | **Ironman by default; optional Free mode.** | Free mode (manual saves/reloads) chosen at world creation; its Chronicle is marked as such. |
| 27 | Documentary narration | **Captions + music, no voice.** | Title cards, subtitles, clippings, maps, stat cards over a procedural score. |
| 28 | Audio | **Freesound SFX + procedural music.** | CC-licensed ambience/effects with a credits file; era- and mood-reactive music generated in code. |
| 29 | First playable build | **One full life, thin but complete — London.** | Creation → childhood → school → a few jobs (one real minigame) → relationships with NPC memory + karma → death → Chronicle. Street view + dashboard working. |
| 30 | Distribution | **Downloadable Windows .exe via GitHub Releases** (built by GitHub Actions). | No dev tools needed on the Legion Go. |
| 31 | Stat visibility | **Only the "right" stats visible; the rest hidden.** | Claude decides. Rule: things a person would know about themselves are visible; deep traits (paranoia, manipulation, addiction vulnerability, dark triad, etc.) are hidden and only revealed in the Chronicle. |
| 32 | Romance / sex | **Suggestive.** | Brief non-explicit romantic descriptions. |
| 33 | v5 "Ideas to bounce" (Rival, Mentor, Addiction arc, Health scare, Generational trauma, Late bloomer, Moment of Grace, Newspaper Archive) | **All rejected.** | Not built as dedicated systems. v2's genetic/psychological inheritance stays; no dedicated "Cycle Broken" system unless revisited. |
| 34 | Niche paths | **All four are must-haves:** Politics (incl. dictator & war), Military + intelligence, Celebrity/fame, Crime (gang + serial killer). | |
| 35 | First niche path | **Politics** first, after the core game works. | Also drives the "save shapes the future" world simulation. |
| 36 | Moving | **Emigrate London ↔ New York + abstract travel.** | Era-accurate visas/difficulty. Families can span both cities. Other countries are travel/war/diplomacy destinations, not playable cities. |
| 37 | Chronicle format | **Wikipedia-style page.** | In-world encyclopedia article with obituary, letters, case files etc. as linked pages. |
| 38 | Audience | **Free public release.** | Everything must be licence-clean. |
| 39 | Display | **Unknown — tune for 1080p–1440p, scale to anything** (incl. 4K and the Go's 2560×1600 screen). | |
| 40 | Tone | **Literary, grounded, dry wit.** | Serious and humane, understated British / New York humour. Never silly. |
| 41 | Player agency | **Event-led.** | BitLife-style stream of events with choices; a small proactive action set (street locations, Desk, activity menus). |
| 42 | Dashboard style | **Football Manager style, but easier to use and responsive.** | FM depth, fewer nested menus, everything 1–2 clicks away, instant animated feedback, explanatory tooltips. |
| 43 | Source code | **Keep the repo private.** | Only builds are public. |
| 44 | Desk apps | **All of them:** spreadsheet + trading terminal, hacking interface, government portal, dark web + evidence seizure (plus email, browser, files, messaging). | **Guiding reminder from the owner: "it's a simulation game based on BitLife aiming to be as in-depth as FM."** |
| 45 | Next step | **Write the spec; owner reviews before any code is written.** | |

---

## Session 2 — Review follow-up (2026-12-03)

Triggered by an external review of the spec. Technical recommendations were adopted directly (T1–T7);
design questions and ideas were put to the owner (46–53).

| # | Topic | Decision | Notes / reason |
|---|-------|----------|----------------|
| 46 | Taking over an adult descendant | **Fully simulated from birth.** | Children in the household get a real school record, friends, grudges and hidden traumas, shaped by the player's parenting. Handover shows a short "their life so far" recap. |
| 47 | Fast-forward interrupts | **All categories stop it:** danger & crises, people & karma, money & markets, history & milestones (plus any decision needing a choice). | Each category gets its own on/off toggle in Settings; all default on. |
| 48 | Combining niche paths | **Free chaining; history follows you.** | e.g. officer → PM, gang → rap celebrity → politician. Past paths carry baggage (war record helps a campaign; criminal past is a latent scandal). |
| 49 | Minigame coverage | **~12–15 archetypes reskinned per job/era, plus bespoke minigames for headline careers** (doctor, lawyer, hacker, musician, athlete, etc.). | |
| 50 | Gamepad on dense screens | **Hybrid:** focus-snapping everywhere + toggleable virtual cursor for dense Desk apps; cell-by-cell grid navigation. | |
| 51 | Writing format | **Human-readable YAML content packs** in `content/`, validated on load with clear errors. | Owner can add/rewrite events and grammars without touching code. |
| 52 | Review ideas | **Accepted all four:** Contacts & Leverage book, Causality web in the Chronicle, Named heirlooms, Divergence front pages. | |
| 53 | Era broadcasts | **Accepted:** radio / news ticker on the Desk, era-styled, covering real history and the player's notoriety. | Text/visual + procedural jingles + SFX; no voice. |
| T1 | Money | Integer minor units (64-bit / BigInt-safe); era currency formatter incl. pre-decimal £sd before 15 Feb 1971. | No float drift; survives long compound inflation. |
| T2 | Randomness | Independent seeded RNG streams per subsystem (world, karma, health, minigame, text…). | Cosmetic randomness can never shift gameplay rolls. |
| T3 | NPC scaling | Dead NPCs frozen read-only; distant NPCs tick yearly; household/workplace/neighbourhood/active Nemeses & allies tick weekly. | Targets 10,000+ NPCs per dynasty. |
| T4 | Native modules | Pin the exact Electron version; run `@electron/rebuild` in the Windows CI build. | Prevents NODE_MODULE_VERSION crashes on the Legion Go. |
| T5 | Public builds | CI pushes tagged builds from the private repo to a separate public releases-only repo and/or itch.io. | Resolves the private-repo Releases issue. |
| T6 | Balancing | Headless "observer mode" CLI in Milestone 1: simulate 1,000+ lives, output distributions (lifespan, wage-to-rent by decade, reappearance/Nemesis rates). | |
| T7 | Milestone 1 scope | Locked to one London neighbourhood archetype, 4–5 starter careers, ~150 core events. | Get a playable .exe quickly to feel the pacing. |
| T8 | Language | TypeScript throughout (engine, UI, Electron main). | Type safety matters for a large deterministic engine; decided by Claude. |

---

## Session 3 — Multi-AI workflow (2026-12-03)

| # | Topic | Decision | Notes / reason |
|---|-------|----------|----------------|
| 54 | AI roles | **Three assistants, separate jobs:** Claude Code (architecture, contracts, engine, persistence, build, reviews), Freebuff (isolated modules: minigames, UI panels, Desk apps, audio), Gemini Custom Gem (bulk content and historical data). | Rules in `AGENTS.md`, prompts in `docs/AI_WORKFLOW.md`. Approved by owner. |
| 55 | Content format | **Content packs in `content/`, `.yaml` or `.json`** (one loader reads both). One text syntax: `{{data.path}}`, `[a|b]`, `<rule>`, `{{uk:x|us:y}}`. | Refines #51 so Gemini (JSON) and the owner (YAML) share one format. |
| 56 | Historical data | **Every historical figure carries a `source`;** the validator rejects unsourced figures. | Guards against invented wages/prices/dates. |
| 57 | Contracts first | **Milestone 1 starts with `src/contracts/` + content validator** before any work is handed to Freebuff or Gemini. | Prevents interface drift between agents. |
| 58 | Branching | **One branch per agent** (`claude/*`, `freebuff/<module>`, `content/<topic>`); owner merges. `DECISIONS.md` is append-only, owner-approved rows only. | |
| 59 | Placeholder syntax | **Everything dynamic in `{{...}}`:** data `{{player.firstName}}`, filters `{{npc.firstName:possessive}}`, alternatives `{{a|b}}`, region `{{uk:x|us:y}}`, rules `{{@rule}}`. | Supersedes the `[a|b]` / `<rule>` syntax in #55. Owner-approved. |
| 60 | Branch names | **`main`** (integration: engine/DB/CI, owner merges) · **`claude/*`** (Claude Code) · **`feat/<module>`** (Freebuff) · **`content/<topic>`** (Gemini). | Supersedes `freebuff/*` in #58. CI runs on all of them. Owner-approved. |
| 61 | Contract locations | Contracts live beside their systems: `src/minigames/types.ts`, `src/engine/eventTypes.ts`, `src/writing/types.ts`, `src/world/historyTypes.ts` (+ `conditionTypes.ts`, `attributes.ts`, `rng.ts`). Zod is the single source of truth; JSON Schemas generated into `docs/schemas/`. | Replaces the planned `src/contracts/` folder. Owner-approved. |
| 62 | Legacy prototype | Attributes harvested into `src/engine/attributes.ts`, world events into `content/history/legacy_world_events.yaml` (sources added; the corrupted Soviet-collapse text rewritten). Old JS files removed. | |
| 63 | Engine money unit | **GBP stored as bigint 1/4800ths of a pound** (farthing 5, old ½d 10, old 1d 20, new ½p 24, new 1p 48, 1s 240, £1 4800); **USD as bigint cents.** Display rounds to the smallest coin in circulation (farthing to 1960, old ½d to Jul 1969, 1d to Decimal Day, new ½p to 1984, then 1p) using banker's rounding, which reproduces the official Decimal Day conversion table. | Owner-approved; 1/4800 chosen over 1/2400 so 1945–60 farthings are exact. Implemented in `src/engine/money.ts`. |
| 64 | Upper-tier path contract | **Paths are real systems in `src/paths/`** (state per path: rank 0–5, standing, heat, busy spells, records). Content moves them with a new **`path` effect** in `src/engine/eventTypes.ts` (`path`, `join`, `track`, `leave`, `standing`, `heat`, `reputation`, `conviction`, `flag`); the old `life_path` effect still loads and is mapped onto it. Conditions read **`player.paths.<path>.<field>`**. Path milestones add World State anchors to `brokenAnchors`: `crime_syndicate_<city>`, `public_icon_<country>`, `military_senior_command_<region>`, `intel_chief_<region>`, `intel_operation_<year>`. | Owner-approved in conversation (Dec 2026) for the contract change in `d7d98bf` (`fd88df0`). JSON Schemas regenerated; usage documented in `content/README.md`. |
| 65 | Minigame session bridge | **`src/engine/sessions.ts` turns shifts and path actions into minigame sessions.** `PATH_SESSIONS` maps 14 path actions to archetypes in preference order plus skin, attributes and duration. Difficulty is `0.2 + rank×0.12 + heat/250`. The UI launches the first archetype whose module folder has a `game.ts` (stubs and unregistered archetypes count as missing) and otherwise auto-resolves through the contract's capped `autoResolveScore`. The `PathPerformance` from a session scales odds, yields, heat, mastery and injuries/exposure (from `incidents`). Every session is kept in **`state.sessions`** (capped at 400) and shown in the Career view, the Chronicle and Desk letters. **`openPathSession`** is transient and cleared on load. The requested `crisis_control` archetype is not in `MINIGAME_ARCHETYPES`, so it is not mapped until the contract (Freebuff's lane) adds it. | Part of the owner-requested overnight build, Milestone 1 (Dec 2026). No contract file changed; save state gains two optional fields. |
| 66 | crisis_control mapping | Now that Freebuff's `50bc987` adds **`crisis_control`** to `MINIGAME_ARCHETYPES`, it is the **first-choice archetype** for the high-stakes path actions (`crime_operation`, `fame_comeback`, `military_deploy`, `intel_assignment`). Its `breach` and `exposure_overflow` incidents add heat, the same as being spotted. Supersedes the last sentence of #65. | Part of the owner-requested overnight build, Milestone 1 (Dec 2026). |
| 67 | World State anchor reactivity | **Every anchor break goes through `breakAnchor` (`src/engine/anchors.ts`)**, whether it comes from a `break_anchor` or `political_office` effect or a path milestone. The break is recorded in `state.anchorLog` (day, domain, source, city, note), re-syncs laws, prints a headline (`state.headlines`, capped at 200) with a Desk paper, and sets off a domain reaction. Crime brings a 3-year crackdown in that city (crime heat cools at half speed) and +300bp unrest. Politics adds +200bp unrest. Intelligence adds +5 service heat. A public icon makes endorsements pay ×1.25. A conditional timeline event whose anchor is broken is recorded as a **counterfactual headline** when its date passes. New read-only data paths: **`world.anchors.<id>`, `world.anchorYears.<id>`, `world.divergence`, `world.diverged.<domain>`, `world.unrest`, `world.crackdown`**. Events reading an anchor are **4× as likely for 2 years** after it breaks. A World tab and a Chronicle section show all of this. Reactive pack: `content/events/world_1.json`. | Part of the owner-requested overnight build, Milestone 2 (Dec 2026). The `DATA_ROOTS` contract is unchanged (`world` already existed); the save gains three optional fields, defaulted on load. |
| 68 | Interactive school life | **`src/engine/schooling.ts` makes education playable.** There are four stages, named for the country: Primary/Elementary, Secondary/Middle and High school, Sixth form or College / High school senior years, University/College. Each stage has its own actions, with a budget of **3 activities per school term** (once each). Choosing subjects, a track or a degree is free, and the degree can't be changed after a year. The record lives in **`player.schooling`** (optional; created on first action or qualification): grades, conduct, social standing, subject focus, track (`academic` `applied` `vocational` `apprenticeship`), major (9 courses, grade-gated), dissertation, internships, sports levels (Kickabout → Scouted, capped by stage), clubs, a discipline record (detentions, suspensions, truancies, expulsions), qualifications and honours (UK classes / US Latin honours). Conduct recovers 6 a term towards 70; reaching 0 means expulsion, which moves you to a new school below leaving age and ends education after it. **Grades shift the existing exam rolls by ±3** (`schoolingBonus`, 0 at the default 50) in `src/systems/education.ts`; that one-line hook is the only change outside the lane. A School tab, the Chronicle and the observer show it; the observer's school persona acts in half of all lives. | Owner-requested sliced build, Slice 1 (Dec 2026). No contract file changed; the save gains one optional field. |
| 69 | Education → career and path pipelines | **`src/engine/pipelines.ts` links the school record to work and paths.** `CareerDef` gains optional **`opens`** (majors, tracks, subject focus, clubs, sports level). A job with `opens` is open only through at least one matching route; the others are unchanged. Eleven new pipeline careers (`src/data/careers.ts`): lawyer, doctor, engineer, analyst, programmer, journalist, producer, athlete, coach, electrician, mechanic. **Starting level 1** comes from a First/2:1 (summa/magna) on degree jobs, 2+ internships, an apprenticeship for trades, or being scouted (sport level 5) for athletes. Adverts show education-opened jobs first, with the reason. Path entry odds get **up to +0.15** from education: crime (playground dealing, expulsion, truancy), fame (sport at academy level, school stage, a media degree), military (a degree, sport, a trade), intelligence (languages, law/politics, a good degree). Entry actions name these in their hints. Stage changes bring a sports scholarship on the way into university, a club scout's letter for a sporting leaver, and a forces recruiter's letter for anyone leaving at 16–18 without A-levels. Career tab: "Doors your education opened". | Owner-requested sliced build, Slice 2 (Dec 2026). `careerDoor` is wired into `src/systems/career.ts` (eligibility, adverts, start level); that is the only change outside the lane. No contract file changed. |
| 70 | Deep crime | **`src/paths/crime.ts` adds playable depth to the crime path.** (1) **11 operation types**, gated by rank, skills, crew roles and contacts: shoplifting, fencing, street dealing, burglary, car theft, fraud (an online scam from 1995), armed robbery, heist, protection racket (a year of weekly income), smuggling, syndicate. Each has its own odds, take, heat and danger, builds expertise, and is a session in `PATH_SESSIONS` (crisis_control, route_optimiser, negotiation, evidence_builder…, with fallback). (2) **Crew**: real NPCs (driver, muscle, lookout, fixer, hacker) with loyalty; go solo (×1.3 take, harder big jobs) or move crews (old crew bear a grudge). (3) **Bribed contacts** for 2 years: police (arrest chance ×0.5, heat cools ×1.5), court (sentences ×0.75), customs (smuggling). (4) **Front businesses** (up to 3): +0.05 laundering keep each, small clean income, raid risk when hot. (5) **Arrest is two cards**: a lawyer (duty/public defender, a good brief at 4 weeks' average earnings, a top silk at 15: +0.12 acquittal each, −10% sentence), then the plea (plead / fight / **give a name** ×0.4 sentence, an enemy and an `informer` flag / lean on a witness). Crew with loyalty under 35 make statements and the charge rises. (6) **Prison**: keep your head down (good behaviour can bring release forward), yard faction (protection and standing, worse behaviour), classes, one appeal, a parole board halfway through sentences of 6+ months. (7) A `criminal_record` closes vetted jobs (lawyer, doctor, teacher, nurse, analyst). `ActionDef`/`PathActionView` gain `group`, `free` (no monthly move) and `inPrison`. The `path_trial` card id and its old choices still resolve. | Owner-requested sliced build, Slice 3 (Dec 2026). Save: optional PathState fields only. |
| 71 | Deep fame | **`src/paths/fame.ts` gives fame five lanes**: Music, Acting and film, Sport (needs a sporting record or fitness 14+), Online creator (from 1995; the platform name follows the year), Author and TV personality. Choosing a lane is free; changing it costs 20 standing. Each lane has 3 rank-gated moves, each a minigame session with fallback: single/album/world tour; auditions/film/TV series; big match/season/transfer; post/go live/brand collab; book/talk show/presenting. Releases are **works** with a 0–100 quality (skill, session score, luck, mastery); 75+ is a hit. Works pay **royalties that halve every 2 years**, even after leaving the path. **Contracts** (series, season, presenting, sponsorship) pay weekly for a year. An **agent** (an NPC) takes 15% and makes deals ×1.3. Press: **publicist** (scandal risk ×0.5 for a year), interviews, going private, **feuds** with a rival NPC. Monthly **cards with choices**: paparazzi (smile, confront, back door) and sponsorship offers (sign, reject, or haggle with an agent). Once a year, **awards** for last year's best work if quality ≥ 70 (attend or skip). The original fame actions remain. | Owner-requested sliced build, Slice 4 (Dec 2026). The owner's request was cut off after "manage PR/pap…"; PR, paparazzi, rivals and awards were inferred from it. Save: optional PathState fields only. |

---

## Open questions (to resolve during review)

- ~~Legacy code in `src/`~~ — resolved by #62.
- ~~Canonical money unit~~ — resolved by #63.
- ~~Private repo + public release~~ — resolved by T5.
- The documentary MP4 export needs ffmpeg bundled with the app (LGPL build) — confirm acceptable size (~80 MB).
