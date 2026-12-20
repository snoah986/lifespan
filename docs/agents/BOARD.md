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
| A-M2-01 | M2 | A | Audit inheritance, heirs, estate, World State, contacts, causality → docs/agents/AUDIT_M2.md | TODO | |
| A-M2-02 | M2 | A | Wills as a real life beat; intestacy from the laws pack | TODO | |
| A-M2-03 | M2 | A | Descendants simulated as full NPCs (≥ 1.2 per life) | TODO | |
| A-M2-04 | M2 | A | World State passes to the heir | TODO | |
| A-M2-05 | M2 | A | Heirlooms with a history | TODO | |
| A-M2-06 | M2 | A | Contacts & Leverage book on the favour/grudge ledger | TODO | |
| A-M2-07 | M2 | A | Causality across generations | TODO | |
| A-M2-08 | M2 | A | Sealed ancestor folder in the save | TODO | |
| A-BUG-01 | Standing | A | Evening Courier shows an out-of-date front page | TODO | |
| A-BUG-02 | Standing | A | Save migration resets inflated snitch risk | TODO | |
| A-S-01 | Standing | A | Post the list of events that never fire (500 lives) in HANDOFF for C | TODO | |
| B-S-01 | Standing | B | Sound: SFX, era music, mute and volume | TODO | |
| B-S-02 | Standing | B | Saves screen | TODO | |
| B-S-03 | Standing | B | Help glossary | TODO | |
| B-S-04 | Standing | B | Dead-end sweep | TODO | |
| B-S-05 | Standing | B | Tappable street (6–10 places) | TODO | |
| B-M2-01 | M2 | B | Screens for each finished A-M2 system (split as A delivers) | TODO | |
| C-S-01 | Standing | C | Childhood events to 250+, no age band under 100 | TODO | |
| C-S-02 | Standing | C | Fix or flag never-firing events (after A-S-01) | TODO | |
| C-S-03 | Standing | C | Sourced UK death rates by cause and decade | TODO | |
| C-M2-01 | M2 | C | Inheritance and intestacy law by era (UK) | TODO | |
| C-M2-02 | M2 | C | Fertility by decade (UK) | TODO | |
| C-M2-03 | M2 | C | Will, funeral and heirloom events and text | TODO | |

## Playtest bugs (owner's videos, 19 Dec 2026)

Details and "done when" for every row: `docs/agents/PLAYTEST_BUGS.md`. These come BEFORE your lane's milestone rows.
SERIOUS rows first.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| A-PT-01 | Playtest | A | SERIOUS: football is the career — now done as A-SP-02 (Sports redesign); no separate patch | BLOCKED(X-SP-01) | |
| A-PT-02 | Playtest | A | SERIOUS: one age rule per thing (crime, vices, cars, finance, gigs, leaving age, royalty) | TODO | |
| A-PT-03 | Playtest | A | SERIOUS: youth justice (youth court, named offence, fines that resolve, spent records) | TODO | |
| A-PT-04 | Playtest | A | Calendar and clock: seasonal dates, birthday drift, step size, duplicate "Month used" | TODO | |
| A-PT-05 | Playtest | A | Family and people: sibling age, new baby, moving house, names, duplicates, labels | TODO | |
| A-PT-06 | Playtest | A | Money: youth wages, price rounding rule, typical home, one net-worth function | TODO | |
| A-PT-07 | Playtest | A | Football realism by age band; injuries; labels — done inside A-SP-02 | BLOCKED(X-SP-01) | |
| A-PT-08 | Playtest | A | State that doesn't stick: letters, duplicate log, turning points, mood, choice→outcome, age labels | TODO | |
| A-PT-09 | Playtest | A | Map districts all identical (plumbing; data from C-PT-05) | TODO | |
| A-PT-10 | Playtest | A | Minigame era skin for future decades | TODO | |
| B-PT-01 | Playtest | B | Pages, banner, feed and events render half-finished | TODO | |
| B-PT-02 | Playtest | B | Money display: colours, minus sign, wealth chart | TODO | |
| B-PT-03 | Playtest | B | Rail and navigation: double highlight, takeover dots, text selection, School under Work, clock | TODO | |
| B-PT-04 | Playtest | B | Pop-ups: one opaque transmission, no raw numbers | TODO | |
| B-PT-05 | Playtest | B | Child-appropriate You page and vices panel | TODO | |
| B-PT-06 | Playtest | B | School screen: sticky bar, dropdowns, last matches list | TODO | |
| B-PT-07 | Playtest | B | Start screen and family picker polish | TODO | |
| B-PT-08 | Playtest | B | Factory minigame readability | TODO | |
| B-PT-09 | Playtest | B | Small text and status lines | TODO | |
| C-PT-01 | Playtest | C | Childhood events: no empty year | TODO | |
| C-PT-02 | Playtest | C | Children's football writing; repeated match lines | TODO | |
| C-PT-03 | Playtest | C | Era voice for 2030s+; dates relative to the player | TODO | |
| C-PT-04 | Playtest | C | Text fixes: smells, handle "88", Other lives, GCSE subjects, sentence case | TODO | |
| C-PT-05 | Playtest | C | Sourced data for A-PT-02/03/06/09 | TODO | |
| X-PT-01 | Playtest | X | Electron window: frameless / fullscreen (Claude Code) | TODO | |

## Crime redesign

Plan: `docs/CRIME_REDESIGN.md` (approved; owner answers in §11). Lane X = Claude Code. Rows marked
BLOCKED(X-CR-01) wait for the new contracts to be merged. Vertical slice first: the 2010s in all three cities.
Start these only after your lane's SERIOUS playtest rows are in REVIEW.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-CR-01 | Crime | X | Contracts: area economy, turf cells, crews, era crime profiles, music scenes, justice fields + schemas | TODO | |
| A-CR-02 | Crime | A | Neighbourhood economy sim (deprivation, gentrification) replacing hard-coded sets in `src/world/neighbourhoods.ts` | BLOCKED(X-CR-01) | |
| A-CR-03 | Crime | A | Crews as living NPC groups: form, grow, split, move, beef, rank ladders by era | BLOCKED(X-CR-01) | |
| A-CR-04 | Crime | A | Belonging from roots and ties; one crime age rule; youth grooming with exits | BLOCKED(X-CR-01) | |
| A-CR-05 | Crime | A | Rebuild `crime.ts` / `crimeScale.ts` / `syndicate.ts` / `fraud.ts` on the street layer (street → supply → organised; Kensington route) | BLOCKED(X-CR-01) | |
| A-CR-06 | Crime | A | Knife carrying, incidents, victims who persist, fear for non-offenders | BLOCKED(X-CR-01) | |
| A-CR-07 | Crime | A | Local justice engine: youth court, joint enterprise, knife minimums, RICO, Jugendstrafrecht (pack-driven) | BLOCKED(X-CR-01) | |
| A-CR-08 | Crime | A | Drill / rap exit on the fame path: scene ladder, release studio cards, the street pulls back | BLOCKED(X-CR-01) | |
| C-CR-01 | Crime | C | Sourced area history per city and era: London, New York, Berlin, 1945–2026 (research now; packs after X-CR-01) | TODO | |
| C-CR-02 | Crime | C | Turf cell geography: London postcodes, NYC precinct blocks, Berlin Kieze (research now) | TODO | |
| C-CR-03 | Crime | C | Justice pack extensions, all three countries, sourced (research now) | TODO | |
| C-CR-04 | Crime | C | Era crime profiles and fictional crews per city and era | BLOCKED(X-CR-01) | |
| C-CR-05 | Crime | C | Event cards: street, knife, grooming, community and families, five crime types, three cities | BLOCKED(X-CR-01) | |
| C-CR-06 | Crime | C | Slang and voice grammar packs per city and era; music scene packs | BLOCKED(X-CR-01) | |
| B-CR-01 | Crime | B | Screens: crew, belonging, Map turf layer, court, release studio | BLOCKED(X-CR-01) | |

## Sports redesign

Plan: `docs/SPORTS_REDESIGN.md` (owner survey 19 Dec 2026). One sport engine and one Sport screen for every sport;
football first. Replaces the football playtest patches A-PT-01 and A-PT-07. Rows marked BLOCKED(X-SP-01) wait for
Claude Code's contracts. Social app and fame overlay wait for the fame rework survey.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-SP-01 | Sports | X | Contracts: sport skills, sport pack schema (skills, age curve, fixtures, transfer rules, key moments), swipe minigame archetype, sport event stream | TODO | |
| A-SP-02 | Sports | A | One sport engine; football as first config; merge football.ts, footballCareer.ts and the notable track; fixes A-PT-01 and A-PT-07 | BLOCKED(X-SP-01) | |
| A-SP-03 | Sports | A | Main-or-side rule from income share; turning-point event; switch back; job market and Work hero follow it | BLOCKED(X-SP-01) | |
| A-SP-04 | Sports | A | Skills, age curves, hidden potential, scout estimates; season-plan + club-led training with load and injury | BLOCKED(X-SP-01) | |
| A-SP-05 | Sports | A | Transfers full flow: rumour → bid → negotiation → agent and terms → medical → signing; agent NPC; push / block; loans, free agency | BLOCKED(X-SP-01) | |
| A-SP-06 | Sports | A | Management career, anyone any time: squad, tactics, transfers, board, fans; players remember | BLOCKED(X-SP-01) | |
| A-SP-07 | Sports | A | After the game: coaching, punditry, business, fall from grace as their own routes | BLOCKED(X-SP-01) | |
| B-SP-01 | Sports | B | Sport screen, matchday-programme look, player view (Me, Club, Training, Contract, Media, Life, Pathway); replaces FootballPanel / FootballWorkspace / Pitch & Locker Room | BLOCKED(X-SP-01) | |
| B-SP-02 | Sports | B | Swipe key-moment minigame module (mouse, touch, gamepad), football setups, chained moments, skippable | BLOCKED(X-SP-01) | |
| B-SP-03 | Sports | B | Swipe setups for rugby, basketball, handball; athletics timing; boxing openings | BLOCKED(X-SP-01) | |
| B-SP-04 | Sports | B | Transfer flow screens; manager view (squad, tactics, board) | BLOCKED(X-SP-01) | |
| C-SP-01 | Sports | C | Sport packs: skills, age curves and competition structure by era for every sport and country (sourced; research now) | TODO | |
| C-SP-02 | Sports | C | Invented clubs and crests per tier and city; very specific skill words per sport | BLOCKED(X-SP-01) | |
| C-SP-03 | Sports | C | Key-moment, transfer, agent, dressing-room, life-around-the-game and manager event text per sport | BLOCKED(X-SP-01) | |

## Fame, phone and shops

Plan: `docs/FAME_REDESIGN.md` (owner survey 19 Dec 2026). Fame becomes a layer every part of life feeds; a real
phone page with era apps; a social app that is a game in itself; shops, online shopping and inventory. Rows marked
BLOCKED(X-FM-01) wait for Claude Code's contracts.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-FM-01 | Fame | X | Contracts: fame layer, device and platform packs, social model, item and shop packs, press model + schemas | TODO | |
| A-FM-02 | Fame | A | Fame layer engine: reach by area, audiences, love / heat, decay; event → fame mapping; move fame path onto it | BLOCKED(X-FM-01) | |
| A-FM-03 | Fame | A | Phones: ownership routes, era devices, ageing and lag, theft / hack / search risks, contracts and bills | BLOCKED(X-FM-01) | |
| A-FM-04 | Fame | A | Social engine: posts, comments (NPCs + crowd), DMs, followers, algorithm, trends, collabs, beefs, money, consequences | BLOCKED(X-FM-01) | |
| A-FM-05 | Fame | A | Shops by era and neighbourhood, online shopping, inventory with effects and wear, status and style | BLOCKED(X-FM-01) | |
| A-FM-06 | Fame | A | Press engine: outlets by era, headlines from events, interviews, scandal lifecycle, PR team | BLOCKED(X-FM-01) | |
| A-FM-07 | Fame | A | Fame effects: perks, privacy, people change, pressure on the mind; lanes into careers (acting, author / TV) | BLOCKED(X-FM-01) | |
| B-FM-01 | Fame | B | Phone page: real phone screen per era, home, lock screen, notifications, lag and cracks; messages app | BLOCKED(X-FM-01) | |
| B-FM-02 | Fame | B | Social app screens (feed, profile, post composer, comments, DMs, analytics) for each era's platform | BLOCKED(X-FM-01) | |
| B-FM-03 | Fame | B | Shop and inventory screens; Public life becomes the fame view | BLOCKED(X-FM-01) | |
| B-FM-04 | Fame | B | Fame overlay: frame by tier, live reactions, heat mood, off switch | BLOCKED(X-FM-01) | |
| B-FM-05 | Fame | B | Chronicle legacy page | BLOCKED(X-FM-01) | |
| C-FM-01 | Fame | C | Sourced histories: phones, platforms (launch / fade years, features), press by era, item prices by era (research now) | TODO | |
| C-FM-02 | Fame | C | Parody names: apps, phone brands, shops, papers, outlets | BLOCKED(X-FM-01) | |
| C-FM-03 | Fame | C | Grammars: captions, comments by voice, DMs, headlines, interviews, obituaries; event text | BLOCKED(X-FM-01) | |

## Life pages (Notable careers, You pages, Lifestyle) — see docs/LIFE_PAGES_REDESIGN.md

| ID | Area | Lane | Task | Status | Notes |
|----|------|------|------|--------|-------|
| X-LP-01 | Life pages | X | Contracts: door record, chapter record + schemas | TODO | |
| A-LP-01 | Life pages | A | Door engine: notable engine becomes door source (opener NPC, reason, expiry, hidden fit); hand-offs to sport, crime, music | BLOCKED(X-LP-01) | |
| A-LP-02 | Life pages | A | Chapters: split life log into chapters with key events; Moving abroad engine (visas, tax, family left behind) | BLOCKED(X-LP-01) | |
| B-LP-01 | Life pages | B | Doors list under Work; delete Notable careers grid and its tabs | BLOCKED(X-LP-01) | |
| B-LP-02 | Life pages | B | Profile: portrait, attribute words, reputation, people who matter, objectives as wishes, rivals | TODO | |
| B-LP-03 | Life pages | B | Health and mind page: body, mind, vices, addiction, doctors, therapy, fitness — all in words | TODO | |
| B-LP-04 | Life pages | B | Life story as chapters; full log behind a link; remove big charts | BLOCKED(X-LP-01) | |
| B-LP-05 | Life pages | B | Lifestyle split: laundering + exile to crime screen, parties to fame, Moving abroad, style and possessions; age-gated | TODO | |

## Business redesign — `docs/BUSINESS_REDESIGN.md`

Owner approved the plan on 19 Dec 2026. Systems work is isolated on `codex/business-redesign`; keep Freebuff UI work in its own worktree and use the handoff for state APIs.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|----|-----------|------|-------|--------|-------------|
| X-BZ-01 | Contracts | X | Business state, deal, and save-migration contract audit<br>**Done when:** Required internal state shapes and legacy migration are documented and tested in a proposal; frozen-contract changes, if any, have owner approval before implementation. | TODO | |
| A-BZ-01 | M1 | A | Local shop vertical slice and monthly cash loop<br>**Done when:** A player can start a neighbourhood shop, see cash in/out, run monthly ticks, take a clear action, save/load it, and complete a headless full-life test without a crash. | REVIEW | codex/business-redesign |
| B-BZ-01 | M1 | B | Simple Business and Deals screens<br>**Done when:** The page shows the approved summary, uses one action picker with previews, hides advanced controls, and moves Stocks/My Bag to Money; keyboard, mouse, and gamepad work with 1920×1080 screenshots. | TODO | |
| C-BZ-01 | M1 | C | Sourced business conditions for London and New York<br>**Done when:** Any new dated business cost, licensing, rent, or sector availability is sourced, independently verified, and uses an existing validated pack kind; otherwise the ticket records that no new figures are needed. | TODO | |
| A-BZ-02 | M2 | A | Type-specific business flows and safe save migration<br>**Done when:** Franchise, start-up, property business, and large-company paths use the canonical business ledger or a tested adapter, with legacy saves preserved and no duplicate monthly ticks. | TODO | |
| B-BZ-02 | M2 | B | Type-specific business workspaces<br>**Done when:** Each type has a distinct, plain-language flow with clear back/navigation paths and scale-appropriate controls; screenshots and focus checks pass. | TODO | |
| A-BZ-03 | M3 | A | Neighbourhood choice and rare scale ladder<br>**Done when:** Map location changes business conditions, growth requires staged evidence and resources, and tests prove both local failure and sustained route to global scale. | TODO | |
| C-BZ-02 | M3 | C | Business and notable-deal event content<br>**Done when:** Any new event content validates, has reachable conditions and sourced facts where applicable, and covers a notable partnership, delivery setback, rival move, and growth opportunity. | TODO | |
| A-BZ-04 | M4 | A | Notable endorsements and business contracts<br>**Done when:** A compatible notable person can sign a deal with persisted cost, duration, terms, outcomes, and save/load behavior; fit and risk affect results and are covered by deterministic tests. | TODO | |
| B-BZ-03 | M4 | B | Notable deal offer and outcome screens<br>**Done when:** Players can compare fit, cost, likely reach, duration, and the main risk in plain language, then play or auto-resolve the optional negotiation. | TODO | |
| A-BZ-05 | M5 | A | Ownership, family handover, and cross-system business effects<br>**Done when:** Sale, management, inheritance, divorce, fame/sport/politics effects, and optional crime-front risk update the same ownership and Chronicle records, with tests. | TODO | |
| B-BZ-04 | M5 | B | Business handover and live notices<br>**Done when:** Players can sell, hand over, or appoint management and see clear Desk/Chronicle feedback without dead ends or duplicate finance views. | TODO | |
| C-BZ-03 | M5 | C | Sourced sector and notable-deal catalog content<br>**Done when:** Any content-backed products, sectors, or contract templates validate and pass the independent source-verification checklist. | TODO | |
| C-LP-01 | Life pages | C | Grammars: door offers per career and era, chapter titles and summaries, health words | TODO | |
