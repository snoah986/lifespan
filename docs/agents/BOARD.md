# Ticket board

Status values:
- TODO
- IN PROGRESS(A|B|C)
- REVIEW
- DONE (only when the owner merges)
- BLOCKED(reason)

Work your lane's rows top to bottom. Standing rows can be done at any time. Only the owner adds milestones. An agent
may split its own ticket into new rows directly below it, in the same milestone.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| A-M2-01 | M2 | A | Audit inheritance, heirs, estate, World State, contacts, causality → docs/agents/AUDIT_M2.md | DONE | feat/a-m2-01-audit-inheritance |
| A-M2-02 | M2 | A | Wills as a real life beat; intestacy from the laws pack | DONE | feat/a-m2-02-wills |
| A-M2-03 | M2 | A | Descendants simulated as full NPCs (≥ 1.2 per life) | DONE | feat/a-m2-03-descendants |
| A-M2-04 | M2 | A | World State passes to the heir | DONE | feat/a-m2-04-world-state-to-heir |
| A-M2-05 | M2 | A | Heirlooms with a history | DONE | feat/a-m2-05-heirlooms |
| A-M2-06 | M2 | A | Contacts & Leverage book on the favour/grudge ledger | DONE | feat/a-m2-06-contacts-leverage |
| A-M2-07 | M2 | A | Causality across generations | DONE | feat/a-m2-07-cross-generation-causality |
| A-M2-08 | M2 | A | Sealed ancestor folder in the save | DONE | feat/a-m2-08-sealed-ancestor-folder |
| A-BUG-01 | Standing | A | Evening Courier shows an out-of-date front page | DONE | fix/a-bug-01-courier-front-page |
| A-BUG-02 | Standing | A | Save migration resets inflated snitch risk | DONE | fix/a-bug-02-snitch-risk |
| A-M2-09 | M2 | A | Family debt fixes: a net-negative estate is recorded as family debt while the heir also keeps the mortgaged home and property that caused it (counted twice); debt left after the handover is never paid during the heir's life, only at the next death | DONE | heir.ts, estate.ts, family.ts |
| A-S-01 | Standing | A | Post the list of events that never fire (500 lives) in HANDOFF for C | DONE | claude/pensive-ptolemy-tp1kae (docs/agents/NEVER_FIRING.md) |
| B-S-01 | Standing | B | Sound: SFX, era music, mute and volume | DONE | feat/b-round2 |
| B-S-02 | Standing | B | Saves screen | DONE | feat/b-round2 |
| B-S-03 | Standing | B | Help glossary | DONE | feat/b-round2 |
| B-S-04 | Standing | B | Dead-end sweep | DONE | feat/b-round2 |
| B-S-05 | Standing | B | Tappable street (6–10 places) | DONE | feat/b-round2 |
| B-M2-01 | M2 | B | Screens for each finished A-M2 system: heirlooms in the will editor, Contacts & Leverage book, sealed ancestor folders on the Desk, family record (see HANDOFF.md) | TODO | |
| C-S-01 | Standing | C | Childhood events to 250+, no age band under 100 | DONE | feat/c-c-s-01-childhood-events |
| C-S-02 | Standing | C | Fix or flag never-firing events (after A-S-01) | TODO | |
| C-S-03 | Standing | C | Sourced UK death rates by cause and decade | BLOCKED(proposal) | proposal: new pack kind "mortality" + metric share_of_deaths_per_10000 — see docs/agents/PROPOSALS.md |
| C-M2-01 | M2 | C | Inheritance and intestacy law by era (UK) | DONE | feat/c-c-m2-01-inheritance-law |
| C-M2-02 | M2 | C | Fertility by decade (UK) | BLOCKED(proposal) | feat/c-c-m2-02-proposal |
| C-M2-03 | M2 | C | Will, funeral and heirloom events and text | TODO | |

## Playtest bugs (owner's videos, 19 Dec 2026)

Details and "done when" for every row: `docs/agents/PLAYTEST_BUGS.md`. These come BEFORE your lane's milestone rows.
SERIOUS rows first.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| A-PT-01 | Playtest | A | SERIOUS: football is the career â€” now done as A-SP-02 (Sports redesign); no separate patch | DONE | claude/pensive-ptolemy-tp1kae (done in A-SP-02 rebuild) |
| A-PT-02 | Playtest | A | SERIOUS: one age rule per thing (crime, vices, cars, finance, gigs, leaving age, royalty) | DONE | feat/a-round2 PR #9 |
| A-PT-03 | Playtest | A | SERIOUS: youth justice (youth court, named offence, fines that resolve, spent records) | DONE | feat/a-pt-03 PR #10 |
| A-PT-04 | Playtest | A | Calendar and clock: seasonal dates, birthday drift, step size, duplicate "Month used" | DONE | feat/a-pt-04 PR #11 |
| A-PT-05 | Playtest | A | Family and people: sibling age, new baby, moving house, names, duplicates, labels | DONE | feat/a-pt-05 PR #12 |
| A-PT-06 | Playtest | A | Money: youth wages, price rounding rule, typical home, one net-worth function | DONE | feat/a-pt-06 PR #13 |
| A-PT-07 | Playtest | A | Football realism by age band; injuries; labels â€” done inside A-SP-02 | DONE | claude/pensive-ptolemy-tp1kae (done in A-SP-02 rebuild) |
| A-PT-08 | Playtest | A | State that doesn't stick: letters, duplicate log, turning points, mood, choice→outcome, age labels | DONE | feat/a-pt-08 PR #14 |
| A-PT-09 | Playtest | A | Map districts all identical (plumbing; data from C-PT-05) | DONE | feat/a-pt-09 PR #15 — modelled district baselines until C-PT-05 lands |
| A-PT-10 | Playtest | A | Minigame era skin for future decades | DONE | feat/a-pt-10 PR #16 |
| B-PT-01 | Playtest | B | Pages, banner, feed and events render half-finished | DONE | feat/b-round2 |
| B-PT-02 | Playtest | B | Money display: colours, minus sign, wealth chart | DONE | feat/b-round2 |
| B-PT-03 | Playtest | B | Rail and navigation: double highlight, takeover dots, text selection, School under Work, clock | DONE | feat/b-round2 |
| B-PT-04 | Playtest | B | Pop-ups: one opaque transmission, no raw numbers | DONE | feat/b-round2 |
| B-PT-05 | Playtest | B | Child-appropriate You page and vices panel | DONE | feat/b-round2 |
| B-PT-06 | Playtest | B | School screen: sticky bar, dropdowns, last matches list | DONE | feat/b-round2 |
| B-PT-07 | Playtest | B | Start screen and family picker polish | DONE | feat/b-round2 |
| B-PT-08 | Playtest | B | Factory minigame readability | DONE | feat/b-round2 |
| B-PT-09 | Playtest | B | Small text and status lines | DONE | feat/b-round2 |
| C-PT-01 | Playtest | C | Childhood events: no empty year | DONE | content/c-round2 |
| C-PT-02 | Playtest | C | Children's football writing; repeated match lines | BLOCKED(HANDOFF A) | content/c-round2 |
| C-PT-03 | Playtest | C | Era voice for 2030s+; dates relative to the player | DONE | content/c-round2 |
| C-PT-04 | Playtest | C | Text fixes: smells, handle "88", Other lives, GCSE subjects, sentence case | BLOCKED(HANDOFF A) | content/c-round2 |
| C-PT-05 | Playtest | C | Sourced data for A-PT-02/03/06/09 | DONE | content/c-round2 |
| X-PT-01 | Playtest | X | Electron window: frameless / fullscreen (Claude Code) | TODO | |

## Crime redesign

Plan: `docs/CRIME_REDESIGN.md` (approved; owner answers in Â§11). Lane X = Claude Code. Rows marked
BLOCKED(X-CR-01) wait for the new contracts to be merged. Vertical slice first: the 2010s in all three cities.
Start these only after your lane's SERIOUS playtest rows are in REVIEW.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-CR-01 | Crime | X | Contracts: area economy, turf cells, crews, era crime profiles, music scenes, justice fields + schemas | DONE | |
| A-CR-02 | Crime | A | Neighbourhood economy sim (deprivation, gentrification) replacing hard-coded sets in `src/world/neighbourhoods.ts` | DONE | claude/pensive-ptolemy-tp1kae (world/areas.ts) |
| A-CR-03 | Crime | A | Crews as living NPC groups: form, grow, split, move, beef, rank ladders by era | DONE | claude/pensive-ptolemy-tp1kae (world/crews.ts) |
| A-CR-04 | Crime | A | Belonging from roots and ties; one crime age rule; youth grooming with exits | DONE | claude/pensive-ptolemy-tp1kae (crime rebuild) |
| A-CR-05 | Crime | A | Rebuild `crime.ts` / `crimeScale.ts` / `syndicate.ts` / `fraud.ts` on the street layer (street â†’ supply â†’ organised; Kensington route) | DONE | claude/pensive-ptolemy-tp1kae (paths/crime.ts) |
| A-CR-06 | Crime | A | Knife carrying, incidents, victims who persist, fear for non-offenders | DONE | claude/pensive-ptolemy-tp1kae (crime rebuild) |
| A-CR-07 | Crime | A | Local justice engine: youth court, joint enterprise, knife minimums, RICO, Jugendstrafrecht (pack-driven) | DONE | claude/pensive-ptolemy-tp1kae (localJustice.ts) |
| A-CR-08 | Crime | A | Drill / rap exit on the fame path: scene ladder, release studio cards, the street pulls back | DONE | claude/pensive-ptolemy-tp1kae (paths/musicExit.ts, studio.ts) |
| C-CR-01 | Crime | C | Sourced area history per city and era: London, New York, Berlin, 1945â€“2026 (research now; packs after X-CR-01) | DONE | content/c-round2 |
| C-CR-02 | Crime | C | Turf cell geography: London postcodes, NYC precinct blocks, Berlin Kieze (research now) | DONE | content/c-round2 |
| C-CR-03 | Crime | C | Justice pack extensions, all three countries, sourced (research now) | DONE | content/c-round2 |
| C-CR-04 | Crime | C | Era crime profiles and fictional crews per city and era | TODO | |
| C-CR-05 | Crime | C | Event cards: street, knife, grooming, community and families, five crime types, three cities | TODO | |
| C-CR-06 | Crime | C | Slang and voice grammar packs per city and era; music scene packs | TODO | |
| B-CR-01 | Crime | B | Screens: crew, belonging, Map turf layer, court, release studio | TODO | |

## Sports redesign

Plan: `docs/SPORTS_REDESIGN.md` (owner survey 19 Dec 2026). One sport engine and one Sport screen for every sport;
football first. Replaces the football playtest patches A-PT-01 and A-PT-07. Rows marked BLOCKED(X-SP-01) wait for
Claude Code's contracts. Social app and fame overlay wait for the fame rework survey.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-SP-01 | Sports | X | Contracts: sport skills, sport pack schema (skills, age curve, fixtures, transfer rules, key moments), swipe minigame archetype, sport event stream | DONE | |
| A-SP-02 | Sports | A | One sport engine; football as first config; merge football.ts, footballCareer.ts and the notable track; fixes A-PT-01 and A-PT-07 | REVIEW | codex/sports-all: shared non-football engine and boxing, rugby union, basketball, athletics, handball packs; football files untouched |
| A-SP-03 | Sports | A | Main-or-side rule from income share; turning-point event; switch back; job market and Work hero follow it | REVIEW | codex/sports-all: sport income switches main/side, updates Career and Job Market; career transition notice |
| A-SP-04 | Sports | A | Skills, age curves, hidden potential, scout estimates; season-plan + club-led training with load and injury | REVIEW | codex/sports-all: words-based skills, hidden potential, noisy scout estimate, monthly form/load/injury and sport age curves |
| A-SP-05 | Sports | A | Transfers full flow: rumour → bid → negotiation → agent and terms → medical → signing; agent NPC; push / block; loans, free agency | DONE | Football: scout visit, add-ons and sell-on, unveiling, new deal, strike, leaks, agents who act. Rugby, handball, basketball, boxing: src/systems/sportMoves.ts |
| A-SP-06 | Sports | A | Management career, anyone any time: squad, tactics, transfers, board, fans; players remember | REVIEW | codex/sports-all: coach/manager routes, squad, tactics, recruitment, monthly results and board/fan pressure; squad transfers remain simple |
| A-SP-07 | Sports | A | After the game: coaching, punditry, business, fall from grace as their own routes | REVIEW | codex/sports-all: coach, manager, pundit, sport-business, comeback and sacking routes |
| B-SP-01 | Sports | B | Sport screen, matchday-programme look, player view (Me, Club, Training, Contract, Media, Life, Pathway); replaces FootballPanel / FootballWorkspace / Pitch & Locker Room | TODO | |
| B-SP-02 | Sports | B | Swipe key-moment minigame module (mouse, touch, gamepad), football setups, chained moments, skippable | TODO | |
| B-SP-03 | Sports | B | Swipe setups for rugby, basketball, handball; athletics timing; boxing openings | TODO | |
| B-SP-04 | Sports | B | Transfer flow screens; manager view (squad, tactics, board) | TODO | |
| C-SP-01 | Sports | C | Sport packs: skills, age curves and competition structure by era for every sport and country (sourced; research now) | DONE | content/c-round2 |
| C-SP-02 | Sports | C | Invented clubs and crests per tier and city; very specific skill words per sport | TODO | |
| C-SP-03 | Sports | C | Key-moment, transfer, agent, dressing-room, life-around-the-game and manager event text per sport | TODO | |

## Fame, phone and shops

Plan: `docs/FAME_REDESIGN.md` (owner survey 19 Dec 2026). Fame becomes a layer every part of life feeds; a real
phone page with era apps; a social app that is a game in itself; shops, online shopping and inventory. Rows marked
BLOCKED(X-FM-01) wait for Claude Code's contracts.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-FM-01 | Fame | X | Contracts: fame layer, device and platform packs, social model, item and shop packs, press model + schemas | DONE | |
| A-FM-02 | Fame | A | Fame layer engine: reach by area, audiences, love / heat, decay; event â†’ fame mapping; move fame path onto it | DONE | fameLayer.ts |
| A-FM-03 | Fame | A | Phones: ownership routes, era devices, ageing and lag, theft / hack / search risks, contracts and bills | DONE | phoneCases.ts; B-FM-01 screen details remain with UI lane |
| A-FM-04 | Fame | A | Social engine: posts, comments (NPCs + crowd), DMs, followers, algorithm, trends, collabs, beefs, money, consequences | DONE | socialLife.ts |
| A-FM-05 | Fame | A | Shops by era and neighbourhood, online shopping, inventory with effects and wear, status and style | DONE | goods.ts |
| A-FM-06 | Fame | A | Press engine: outlets by era, headlines from events, interviews, scandal lifecycle, PR team | PARTIAL | planted rumours and phone leaks feed press; named source behind phone intrusion remains |
| A-FM-07 | Fame | A | Fame effects: perks, privacy, people change, pressure on the mind; lanes into careers (acting, author / TV) | REVIEW | codex/acting-author-scouting: acting and author project stages, publisher/agent offers, royalties and main-career income |
| B-FM-01 | Fame | B | Phone page: real phone screen per era, home, lock screen, notifications, lag and cracks; messages app | PARTIAL | left: lock screen, notifications, cracks |
| B-FM-02 | Fame | B | Social app screens (feed, profile, post composer, comments, DMs, analytics) for each era's platform | PARTIAL | left: analytics |
| B-FM-03 | Fame | B | Shop and inventory screens; Public life becomes the fame view | DONE |  |
| B-FM-04 | Fame | B | Fame overlay: frame by tier, live reactions, heat mood, off switch | PARTIAL | headline strip done; left: frame by tier, live reactions |
| B-FM-05 | Fame | B | Chronicle legacy page | PARTIAL | a section, not a page yet |
| C-FM-01 | Fame | C | Sourced histories: phones, platforms (launch / fade years, features), press by era, item prices by era (research now) | DONE | content/c-round2 |
| C-FM-02 | Fame | C | Parody names: apps, phone brands, shops, papers, outlets | DONE | content/fame |
| C-FM-03 | Fame | C | Grammars: captions, comments by voice, DMs, headlines, interviews, obituaries; event text | PARTIAL | left: obituaries, more comment variety |

## Life pages (Notable careers, You pages, Lifestyle) â€” see docs/LIFE_PAGES_REDESIGN.md

| ID | Area | Lane | Task | Status | Notes |
|----|------|------|------|--------|-------|
| X-LP-01 | Life pages | X | Contracts: door record, chapter record + schemas | DONE | |
| A-LP-01 | Life pages | A | Door engine: notable engine becomes door source (opener NPC, reason, expiry, hidden fit); hand-offs to sport, crime, music | DONE | claude/pensive-ptolemy-tp1kae (careerDoors.ts: a named person puts you up for a job) |
| A-LP-02 | Life pages | A | Chapters: split life log into chapters with key events; Moving abroad engine (visas, tax, family left behind) | DONE | claude/pensive-ptolemy-tp1kae (chapters.ts; emigration.ts (moving abroad)) |
| B-LP-01 | Life pages | B | Doors list under Work; delete Notable careers grid and its tabs | DONE | claude/pensive-ptolemy-tp1kae (with A-LP-01) |
| B-LP-02 | Life pages | B | Profile: portrait, attribute words, reputation, people who matter, objectives as wishes, rivals | DONE | feat/b-round2 |
| B-LP-03 | Life pages | B | Health and mind page: body, mind, vices, addiction, doctors, therapy, fitness — all in words | DONE | feat/b-round2 |
| B-LP-04 | Life pages | B | Life story as chapters; full log behind a link; remove big charts | DONE | claude/pensive-ptolemy-tp1kae (LifeStoryPage) |
| B-LP-05 | Life pages | B | Lifestyle split: laundering + exile to crime screen, parties to fame, Moving abroad, style and possessions; age-gated | DONE | feat/b-round2 |
| C-LP-01 | Life pages | C | Grammars: door offers per career and era, chapter titles and summaries, health words | DONE | content/c-round2 |

## World systems (Law, Military, Spy, War, Politics, Economy, Business) — see docs/WORLD_SYSTEMS.md

| ID | Area | Lane | Task | Status | Notes |
|----|------|------|------|--------|-------|
| X-WS-01 | World | X | Contracts: shared action flow + Inbox, incidents and court cases, city × sector economy; resolver; Politics war powers migrated | DONE | `22ebee8` |
| X-WS-02 | World | X | World history pack contracts (`src/contracts/worldPacks.ts`): war_anchors, military_ranks, court_ladders, election_rules, sanctions_regimes, spy_settings, sector_seeds; loader + schemas | DONE | `bbb29e7` |
| A-WS-01 | World | A | Story-card choices and monthly ticks call resolveAction (route `resolveContentChoice` and `tickPaths` through the flow). Done when: a test shows a card choice and a monthly change each create an ActionRecord | DONE | feat/a-ws-01 · PR #19 |
| A-WS-02 | Politics | A | Migrate every remaining politics function (campaigns, bills, defence orders, coups, martial law, purges) to action handlers. Done when: politics tests pass and every one leaves an ActionRecord | DONE | merged by X |
| A-WS-03 | Law | A | Incidents → cases: crime arrests, fraud, corruption emit incidents; investigation turns reported incidents into CourtCases. Done when: a modelled mugging becomes a case with real evidence | DONE | feat/a-ws-03 · PR #20 |
| A-WS-04 | Law | A | Law ladder rebuild: prosecution and defence work, case offers from the incident pool, accused-lawyer choice (defend self / hire). Done when: a lawyer prosecutes one case and defends the next; an accused lawyer gets both options | DONE | feat/a-ws-04 · PR #21 |
| A-WS-05 | Law | A | Judges rule: bench rulings within country/era law, appeals, reputation. Done when: a judge's ruling changes the defendant's record and can be appealed | DONE | feat/a-ws-05 · PR #22 |
| A-WS-06 | Military | A | Military game: Army, Navy, Air Force, Intelligence; country/era ranks and service rules; postings; promotion boards; command. Done when: a recruit can rise to command in a headless life | DONE | feat/a-ws-06 · PR #23 |
| A-WS-07 | Spy | A | Spy game: mission generator from wars, history and tension; assets as NPCs; lawful/unlawful methods; exposure → incidents and diplomatic fallout. Done when: a Cold War mission resolves through the flow and can create an espionage incident | DONE | feat/a-ws-07 · PR #24 |
| A-WS-08 | War | A | War campaign: theatre regions, goals, monthly turns, supply/morale/weariness, peace deals; Politics decides entry/alliances/budget; commanders plan. Replace WAR_TARGETS. Done when: a war can end in a peace deal before total defeat | DONE | PR #26 (merged by X) |
| A-WS-09 | War | A | Historical war anchors that can be prevented or changed; new wars from tension in a changed timeline; unlawful choices → incidents, international cases, sanctions | DONE | merged by X |
| A-WS-10 | Politics | A | Own party (incl. fascist), elections or coup, authoritarian rule with visible pressures and random risk of overthrow | DONE | merged by X |
| A-WS-11 | Economy | A | City × sector economy: seed from content/economics, monthly tick, apply shocks from actions; feed the neighbourhood economy (`systems/economy.ts` is the single owner of seeding and the tick; business shocks are applied by `world/cityEconomy.ts` only) | DONE | merged by X |
| A-WS-12 | World | A | Read the world packs once C fills them: `warHistory.ts` anchors from `content.warAnchors`, `politicsParty.ts` franchise/terms from `content.electionRules`, military ranks and courts from `military_ranks`/`court_ladders`; keep the built-in tables as fallback. Remove names from `RUNTIME_GRAMMAR_ROOTS` as handlers call C-WS-03 rules | BLOCKED(C-WS-04..06) | |
| A-WS-13 | Politics | A | Player-facing action for the yearly overthrow check (`authoritarian_check`) so the ruler's pressures panel can offer "face the risk" (B handoff) | DONE | |
| B-WS-01 | World | B | Inbox screen: action results (by system, importance, links to people/places/cases/wars) plus letters as one kind; unread badge from unreadActionInboxCount | DONE | feat/b-ws-01 PR #18 |
| B-WS-02 | Law | B | Law screens: case file, courtroom, bench ruling, defend-yourself choice | DONE | feat/b-ws-02 PR #25 · bench follow-up PR #30 |
| B-WS-03 | Military | B | Military screens: branch, rank, posting, unit, command | REVIEW | feat/b-ws-03 PR #31 |
| B-WS-04 | Spy | B | Spy screens: mission board, briefing, debrief, assets | REVIEW | feat/b-ws-04 PR #33 |
| B-WS-05 | War | B | War screen: simple theatre map, goals, monthly plan, peace talks (read `src/systems/war.ts`) | REVIEW | feat/b-ws-05 PR #34 |
| B-WS-06 | Politics | B | Party founding, coup road, ruler's pressures panel (read `src/systems/politicsParty.ts`) | REVIEW | feat/b-ws-06 PR #35 |
| C-WS-01 | World | C | Sourced research: wars 1945→2026 (goals, endings), UK/US/DE ranks and service rules by era, court ranks, election rules, intelligence history, sanctions (research now) | DONE | content/c-ws-01 |
| C-WS-02 | World | C | Parody names: parties, firms, operations, units; grammars for case files, rulings, briefings, war reports, peace terms, speeches, Inbox results | DONE | content/c-ws-02 |
| C-WS-03 | World | C | Match world grammar rules to the A-WS-05/06/07 handlers: military lines, appeal rulings, spy mission/debrief/incident lines, Inbox bodies; handoff map for Agent A | DONE | content/c-ws-03 |
| C-WS-04 | War | C | `war_anchors` packs from C-WS-01 research: wars 1945→2026 the UK/US/DE took part in, sides, goals, regions, endings | TODO | |
| C-WS-05 | World | C | `military_ranks` (UK/US/DE, all branches, conscription rules) and `court_ladders` (courts, judge and lawyer titles) | TODO | |
| C-WS-06 | World | C | `election_rules`, `sanctions_regimes`, `spy_settings` packs; spy triggers point at war/sanctions ids | TODO | |
| C-WS-07 | Economy | C | `sector_seeds` for London, New York, Berlin by decade, with unemployment | TODO | |
| CX-WS-01 | Business | Codex | Commit and push the business-location slice on codex/business-redesign | DONE | owner's PC |
| CX-WS-02 | Business | Codex | Business on the action flow and economy contract; deal cards with notable NPCs | DONE | `49079e8`, merged by X |
| CX-NAV-01 | UI | Codex | Grouped left menu, Career four tabs, Crown split, Shop/Phone/Social pages. X ported social onto the fame contract's `SocialState` | DONE | `0760130`, merged by X |
| CX-NAV-02 | UI | Codex | Shop/Phone/Social catalogues are hard-coded in `src/systems/phoneSocialShop.ts`; read `devices`, `platforms`, `items`, `shops` packs (contracts/fame.ts) when they exist, keeping the tables as fallback. Inventory should use `InventoryItem` | TODO | |

## Business redesign — `docs/BUSINESS_REDESIGN.md`

Owner approved the plan on 19 Dec 2026. Systems work is isolated on `codex/business-redesign`; keep Freebuff UI work in its own worktree and use the handoff for state APIs.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-BZ-01 | Contracts | X | Business state, deal, and save-migration contract audit<br>**Done when:** Required internal state shapes and legacy migration are documented and tested in a proposal; frozen-contract changes, if any, have owner approval before implementation. | TODO | |
| A-BZ-01 | M1 | Codex | Local shop vertical slice and monthly cash loop<br>**Done when:** A player can start a neighbourhood shop, see cash in/out, run monthly ticks, take a clear action, save/load it, and complete a headless full-life test without a crash. | DONE | codex/business-redesign |
| B-BZ-01 | M1 | B | Simple Business and Deals screens<br>**Done when:** The page shows the approved summary, uses one action picker with previews, hides advanced controls, and moves Stocks/My Bag to Money; keyboard, mouse, and gamepad work with 1920×1080 screenshots. | TODO | |
| C-BZ-01 | M1 | C | Sourced business conditions for London and New York<br>**Done when:** Any new dated business cost, licensing, rent, or sector availability is sourced, independently verified, and uses an existing validated pack kind; otherwise the ticket records that no new figures are needed. | TODO | |
| A-BZ-02 | M2 | Codex | Type-specific business flows and safe save migration<br>**Done when:** Franchise, start-up, property business, and large-company paths use the canonical business ledger or a tested adapter, with legacy saves preserved and no duplicate monthly ticks. | DONE | claude/pensive-ptolemy-tp1kae (merged from codex/business-redesign and corrected; test suite not run) |
| B-BZ-02 | M2 | B | Type-specific business workspaces<br>**Done when:** Each type has a distinct, plain-language flow with clear back/navigation paths and scale-appropriate controls; screenshots and focus checks pass. | TODO | |
| A-BZ-03 | M3 | Codex | Neighbourhood choice and rare scale ladder<br>**Done when:** Map location changes business conditions, growth requires staged evidence and resources, and tests prove both local failure and sustained route to global scale. | DONE | claude/pensive-ptolemy-tp1kae (merged from codex/business-redesign and corrected; test suite not run) |
| C-BZ-02 | M3 | C | Business and notable-deal event content<br>**Done when:** Any new event content validates, has reachable conditions and sourced facts where applicable, and covers a notable partnership, delivery setback, rival move, and growth opportunity. | TODO | |
| A-BZ-04 | M4 | Codex | Notable endorsements and business contracts<br>**Done when:** A compatible notable person can sign a deal with persisted cost, duration, terms, outcomes, and save/load behavior; fit and risk affect results and are covered by deterministic tests. | DONE | claude/pensive-ptolemy-tp1kae (merged from codex/business-redesign and corrected; test suite not run) |
| B-BZ-03 | M4 | B | Notable deal offer and outcome screens<br>**Done when:** Players can compare fit, cost, likely reach, duration, and the main risk in plain language, then play or auto-resolve the optional negotiation. | TODO | |
| A-BZ-05 | M5 | Codex | Ownership, family handover, and cross-system business effects<br>**Done when:** Sale, management, inheritance, divorce, fame/sport/politics effects, and optional crime-front risk update the same ownership and Chronicle records, with tests. | DONE | claude/pensive-ptolemy-tp1kae (merged from codex/business-redesign and corrected; test suite not run) |
| B-BZ-04 | M5 | B | Business handover and live notices<br>**Done when:** Players can sell, hand over, or appoint management and see clear Desk/Chronicle feedback without dead ends or duplicate finance views. | TODO | |
| C-BZ-03 | M5 | C | Sourced sector and notable-deal catalog content<br>**Done when:** Any content-backed products, sectors, or contract templates validate and pass the independent source-verification checklist. | TODO | |

## Playtest video bugs (owner's video, 20 Dec 2026) — see docs/PLAYTEST_VIDEO_BUGS.md (numbers are items there)

| ID | Area | Lane | Task | Status | Notes |
|----|------|------|------|--------|-------|
| CX-PV-01 | Business | Codex | Losses come out of company cash → debt → owner; valuation follows profit; Max Profit never a loss (items 1–3) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| CX-PV-02 | Business | Codex | Borrowing in sensible amounts, one debt figure everywhere, no cash-out of borrowed money; every business button gives feedback (9, 10) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| CX-PV-03 | Business | Codex | Inbox business notes as sentences, not `quarter:Name:` keys (32) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| CX-PV-04 | Phone/Social | Codex | One follower count; reply queue; post limit per week; era-correct device list (21, 29, 36, 37) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| A-PV-01 | Property | A | Flat prices and rents from the same city figures as the typical home (4–6% yield); enforce 4.5× income; one purchase per month (4, 5) | DONE | claude/pensive-ptolemy-tp1kae (homeMarket.ts, property.ts) |
| A-PV-02 | Careers | A | Time budget or exclusivity across notable careers; Career page counts notable careers as work (15, 16) | DONE | claude/pensive-ptolemy-tp1kae (week.ts (limited week)) |
| A-PV-03 | Justice | A | Record blocks vetting; spent record no longer cuts job odds; no conviction without evidence or plea (17–19) | DONE | jobMarket.ts:135 |
| A-PV-04 | Engine | A | Action limits per day/week for operations, posts and purchases; costly choices disabled when you can't pay (6, 20, 21) | DONE | claude/pensive-ptolemy-tp1kae (pace.ts; costly choices closed in events.ts) |
| A-PV-05 | Stats | A | Clamp dirty money ≥ 0, heat radar ≥ 0, clout ≤ 100, compliance ≥ 0; stress/mood/health consistent; economy confidence vs inflation (11–13, 26, 39) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| A-PV-06 | Paths | A | Councillors vote motions not private member's bills; fame rung follows charts; crime rank implies crew; no duplicate knock-on effects (23–25, 35) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| B-PV-01 | UI | B | Bill board shows the real vote; one net worth everywhere incl. property and stakes; Accounts shows portfolio; Feed count matches (7, 8, 22, 38) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| B-PV-02 | UI | B | Headline under the player's name only when relevant; "A year on" says it stops at decisions (33, 40) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| C-PV-01 | Content | C | Gate "The pile-on" on a social account and "The crack is spreading" on a smartphone; remove "Musketry" after 1900; fix "Untitled Labs" headline; currency signs in text (14, 27, 28, 30, 34) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| A-PV-07 | Paths/Justice | A | Mugging is robbery; no injured crew without a crew; real reason text on disabled actions; officer training time; notable-career state ticks monthly; explain every cash change (44, 45, 47, 49–51) | PARTIAL | officer school now takes 44 weeks; the incident contract still files a mugging under violence (needs owner OK); bug 50 not reproduced |
| B-PV-03 | UI | B | Partner in Your people; one people count; year summary matches Feed; Feed backdrop on return; officer board in words; "−£4k" format (41–43, 46, 48, 55) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| C-PV-02 | Content | C | Four-day week hits the business and needs one; small-favour loan repaid or reworded; money-stated costs when no income (53, 54, 56) | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| C-PV-03 | Content | C | "Just a nudge!" (letting agent emails a PDF) fired in 1967; gate it to the email era | DONE | checked bug by bug in docs/PLAYTEST_VIDEO_BUGS.md |
| CX-PV-05 | Business | Codex | Founder Console startup appears under Business and in net worth (52) | DONE | Business page only; the header and Accounts net worth are B-PV-01 |


- 2026-12-22: page review done; "Service & intelligence" is one page on the paid career (systems/uniform.ts); the second forces career and the Spy page are gone.

## Page rebuilds and clean-up (owner asked, Dec 2026)

All on `claude/pensive-ptolemy-tp1kae`. Typechecked and looked at in the browser. The owner asked for no more test runs part-way through, so rows marked * have not been through the full test suite.

| Page | Status |
|------|--------|
| Work & school menu, Home, Dating, Fame and Social, Politics, The Crown, World newspaper, Law and Your case | DONE |
| Life story, Service, Career, Health, School, Your circle, Partner and Children, Football, Money and Inbox | DONE |
| War*, Label and studio*, Crime*, Prison*, Moving abroad*, jump box*, Profile*, Help*, Map people and labels* | DONE |
| Lifestyle | REMOVED: parts moved to Shop, Crime and Public life |
| Business | done (A-BZ-01 to A-BZ-05, merged) |

## Minigames merged (22 Dec 2026)

`precision_timing`, `diagnostic_puzzle`, `surveillance_monitor`, `placement_puzzle`, `source_verification` and `resource_management` are merged on `claude/pensive-ptolemy-tp1kae`, with scoring retuned to a person's pace and exhibits dated to the session's year. Their test files have not been re-run since the retune.

- Used by jobs: electrician (precision), doctor and mechanic (diagnostic), journalist (source), nurse (resource).
- Not used by any job yet: `surveillance_monitor` and `placement_puzzle`.
