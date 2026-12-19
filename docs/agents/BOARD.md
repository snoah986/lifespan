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
| A-M2-02 | M2 | A | Wills as a real life beat; intestacy from the laws pack | REVIEW | feat/a-m2-02-wills |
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
| C-S-03 | Standing | C | Sourced UK death rates by cause and decade | BLOCKED(proposal) | proposal: new pack kind "mortality" + metric share_of_deaths_per_10000 — see docs/agents/PROPOSALS.md |
| C-M2-01 | M2 | C | Inheritance and intestacy law by era (UK) | TODO | |
| C-M2-02 | M2 | C | Fertility by decade (UK) | TODO | |
| C-M2-03 | M2 | C | Will, funeral and heirloom events and text | TODO | |
