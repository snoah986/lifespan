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
| A-PT-01 | Playtest | A | SERIOUS: football is the career; wire the notable track into football.ts; block full-time jobs | TODO | |
| A-PT-02 | Playtest | A | SERIOUS: one age rule per thing (crime, vices, cars, finance, gigs, leaving age, royalty) | TODO | |
| A-PT-03 | Playtest | A | SERIOUS: youth justice (youth court, named offence, fines that resolve, spent records) | TODO | |
| A-PT-04 | Playtest | A | Calendar and clock: seasonal dates, birthday drift, step size, duplicate "Month used" | TODO | |
| A-PT-05 | Playtest | A | Family and people: sibling age, new baby, moving house, names, duplicates, labels | TODO | |
| A-PT-06 | Playtest | A | Money: youth wages, price rounding rule, typical home, one net-worth function | TODO | |
| A-PT-07 | Playtest | A | Football realism by age band; injuries; labels | TODO | |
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
