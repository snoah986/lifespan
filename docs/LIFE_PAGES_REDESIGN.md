# Life pages redesign — Notable careers, You pages, Lifestyle

Status: **approved plan, not built**. Owner survey, 19 Dec 2026 (after video 4: age 19, March 2045).

## 1. Owner decisions

| Topic | Decision |
|---|---|
| Notable careers grid (`NotableCareerStudio`, Work → Career) | **Removed.** Replaced by **doors that open from life**. Each big career is its own full screen (like the new Sport screen), entered through something that happened: a scout watched you play, a teacher put you up for a debating trial, a cousin offered you a role, a recruiter came to the sixth form. A small **Doors** list under Work shows only what is open to you *now*, who opened it and why, and when it closes. Nothing you can never reach is shown; no Readiness/Load bars; no "Train" button. |
| You section | Four pages, kept light ("not too much"): **Profile**, **Life story**, **Lifestyle**, **Health and mind**. |
| Lifestyle tabs | **Split by meaning.** Stash & Wash (laundering) and Exile → crime path screen. VIP parties → fame / nightlife. Bases → **Moving abroad** (real emigration and long holidays: visas, tax, family left behind, extradition only matters if you are wanted). Status → style and possessions (fame plan's inventory). |
| Life story | **Chapters**: life split into chapters (childhood, school, first job, the football years…), each with a short written summary from the writing engine. Today's big empty charts are removed. |

## 2. Existing pieces and their fate

| Piece | Fate |
|---|---|
| `src/ui/NotableCareerStudio.tsx`, `notable.css`, Notable cards in `CareerPanel.tsx`, `Openings.tsx`, `PathsPanel.tsx` | Replaced by the Doors list + each career's own screen. Delete once no tab points at them (`tabs.ts`, `tabs.test.ts`). |
| `src/notable/engine.ts` (readiness, load, `activateExistingSystem`) | Engine keeps working; it becomes the **door source**: a door is an offer event with an owner NPC, a reason and an expiry. Readiness becomes hidden fit (never shown as a bar). Football door hands off to the Sport engine (A-SP-02); crime door to the crime ladder; music door to the drill/fame path. |
| Lifestyle page (Status / Stash & Wash / VIP Parties / Travel / Bases / Exile) | Split as §1. Chips Clout / Leverage / Hidden / Access tier removed from Lifestyle (Clout lives in fame, Leverage and Hidden money in crime). |
| Profile ("What you are made of", Objectives, Rival watch, Body/vices/paranoia, What's coming, The story sold) | Profile keeps: portrait, attribute words, reputation, people who matter, objectives (written as wishes, not stat goals). Body/vices/paranoia moves to Health and mind. "What's coming" stays as a short line. "The story, sold" moves to fame/press. Rival watch moves to Profile → people. |
| Life story (career/heat chart, wellbeing, 60-entry log, wealth chart, fame chart) | Becomes chapters. The log stays behind a "Full log" link. |

## 3. Rules

- **Age-gated everywhere.** A child never sees laundering, exile, nights out, vices or adult doors. One age rule (A-PT-02).
- **Words, not numbers** for health, stress, paranoia, addiction ("run down", "wound tight", "drinking most nights").
- Hidden traits never shown (AGENTS.md §2.6); door fit is hidden.
- Chapters are generated offline from the life log by the writing engine; anti-repetition applies.
- Every door has: who opened it (a persistent NPC), why, what it costs, when it closes. Declined doors can come back later, rarer.

## 4. Contracts

One small addition, done by Claude Code (X-LP-01): a **door** record (career id, opener NPC id, reason event id,
opened/expires date, hidden fit) and a **chapter** record (age range, title, summary template refs, key event ids)
in the sim state contract, plus schemas. Everything else uses existing contracts.

## 5. Build order

1. X-LP-01 contracts. 2. A-LP-01 door engine (notable engine → doors) and A-LP-02 chapters. 3. B-LP-01 Doors list
and removal of the grid; B-LP-02 Profile; B-LP-03 Health and mind; B-LP-04 Life story; B-LP-05 Lifestyle split
(laundering/exile to crime screen, parties to fame, Moving abroad). 4. C-LP-01 door and chapter text.
