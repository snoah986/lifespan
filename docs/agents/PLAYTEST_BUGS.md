# Playtest bugs — owner's three play videos (19 Dec 2026)

Source: three screen recordings of one life (Theo Barnes, London, Blackheath, born 2026), reviewed frame by frame.
Video 1 = birth to age 8. Video 2 = ages 14–16 (crime and football). Video 3 = age 16 (leaving school, factory job,
football path, map). Each ticket below is a row in `docs/agents/BOARD.md`. "Done when" is the acceptance test: write
a test that fails before your fix and passes after it (engine), or a component / Playwright check (UI).

Code pointers marked "seen:" were read by Claude Code on 19 Dec; re-open them before you rely on them.

Already fixed, not yet on `main`: the year-picker flicker on the start screen (`src/ui/frame/frame.css`,
`src/ui/frame/eraStarCss.test.ts`, commit `1942bd3` on `claude/pensive-ptolemy-tp1kae`).

---

## Lane A — simulation (src/engine, src/world, src/npc, src/systems, src/paths, src/notable)

### A-PT-01 Football is a career, not a hobby next to a factory job  (SERIOUS — owner's top complaint)
What happened: after "Into the Footballer track" (scout showcase accepted, "First team, rung 3 of 5, wage £8k→£20k")
the next month fired "Job Adverts" and Theo became a machine operative at £974.70/wk. The hero said "Not working"
then "Machine operative", never "Footballer".
Cause (seen):
- `src/notable/engine.ts:208` `activateExistingSystem` wires lawyer, studio, syndicate, service and politician into
  their real systems — **there is no `footballer` case**, so the notable track is a free-floating mini-game: its wage,
  league table (Riverside FC, Northgate United…), "First team" rung and transfer bid touch nothing real.
- `src/systems/career.ts:60` `canLookForWork` only checks `pathOccupied`, and `src/paths/paths.ts:99`
  `pathOccupied` is only prison or the forces. Football never blocks the job market.
- Three football systems disagree: school football (Brixton Colts U16), the ladder in `src/systems/football.ts`
  (Lewisham Athletic, non-league, U17, travel expenses £36.19/wk) and the notable track (first team, £20k).
Fix:
- One source of truth: the notable footballer track drives `src/systems/football.ts` (tier, club, contract, pay)
  the way lawyer drives `s.law`. Its league table, fixtures and wage come from the real club and tier.
- While the player holds a football contract or academy scholarship, football **is** the job: the Work hero shows
  "Footballer · <club>", the job market stops offering full-time jobs and "Job Adverts" does not fire.
- At non-league / semi-pro tiers where pay is expenses only, a **part-time** day job is allowed and shown as a side
  job ("Day job: machine operative, part-time"), and its shifts add to football load and fatigue.
- Board scenarios (matchday, transfer deadline) can be played once per window, not repeatedly on the same day; the
  wage shows its unit ("£20k a year" or "a week"); "Take the move" actually moves club; a club change always has an
  event that explains it.
Done when: tests cover (a) accepting the footballer track sets the football system and blocks `canLookForWork`;
(b) a semi-pro footballer can take only a part-time job; (c) scenarios cannot repeat in one window; (d) taking a
transfer changes `football.club`.

### A-PT-02 One age rule per thing, and minors stop being treated as adults  (SERIOUS)
- Crime: "The trade" (laundering, raids) open at 14; Organized Crime card says "Opens at 16" and "Age 18+"; syndicate
  buys "Over 21s only". Make one table of minimum ages (crime tiers, finance, cars, business, jobs, gigs) in the engine
  and have every screen read it. (The crime redesign replaces youth entry later; for now gate it to its one rule.)
- Vices: a 7-year-old is offered bottle service, the pub, gambling, pills, steroids, rehab. seen: no age check in
  `src/systems/vices.ts` (only cost, ~line 128) and `src/ui/Play.tsx:676`. Gate by age and era in the engine.
- Garage: a 15-year-old bought a £9,441 car on finance. No driving or finance under 17/18 (use the laws pack).
- Quick gigs: unlimited in one day (cash −£2,047 → £4,502 on 12 Aug); "Pick up an extra shift" with no job; "for people
  between jobs" offered to a schoolboy. Limit per period, age-appropriate gigs (paper round, Saturday job) under 16.
- "On-the-job power plays" shown with no job; shop assistant advert to a school pupil.
- Leaving age: "Leaving Age" fired on his 16th birthday (8 Feb), before GCSEs, saying "your results are good enough".
  It must come after exams in summer of Year 11, and from 2015 in England offer education or training to 18
  (raising of the participation age — read the date from the laws/education packs, don't hard-code).
- "Royalty · Age 0+" in the careers grid for a commoner: hide tracks you can never enter.
Done when: one test per gate (vices at 7, car at 15, gigs repeat, leaving-age date, crime tier at 14).
Fixed in #9 — test: `src/engine/ageGates.test.ts` (6 tests; age table `src/engine/ageRules.ts`).

### A-PT-03 Youth justice  (SERIOUS)
A 15-year-old was arrested (with 0 dirty money and 0% raid risk), tried in a Magistrates' Court, fined £2,331.76 with
a suspended sentence by email from the CPS; the crime was never named; the duty-solicitor choice looked auto-picked.
Fix: name the offence; arrests follow from real heat; under-18s go to youth court with an appropriate adult and
youth disposals (referral order, youth rehabilitation order, detention and training order by era); fines for minors
fall on parents or are small; the fine has a due date that actually resolves (paid, missed → consequence); "vetted
professions closed" must follow spent-conviction rules for youth records. Use `content/justice/` — if a rule is
missing, write a HANDOFF to Agent C for a sourced entry.
Done when: tests: 15-year-old charged → youth court path; fine due date resolves; youth record spends on schedule.
Fixed in PR #10 — test: `src/paths/youthJustice.test.ts` (5 tests).

### A-PT-04 Calendar and clock
- Seasonal events ignore the date (Christmas Eve on 6 February). Gate seasonal events to their real dates.
- Events bunch on the birthday, and the birthday drifts a day a year (8 → 7 → 6 → 4 → 2 Feb); later the monthly step
  drifts too (15 Dec → 14 Jan → … → 8 Feb). Find the leap-year / step arithmetic and fix it.
- Step size jumps: a year per tap in childhood, a month at 15, and one tap went 10 Mar 2042 → 9 May 2043 (14 months).
  Make the step predictable and say what it is.
- "Month used. Next move 12 January 2041" printed twice.
Done when: a 20-year run test shows the birthday on the same date every year and no step over the stated length.
Fixed in PR #11 — test: `src/engine/calendarClock.test.ts` (4 tests).

### A-PT-05 Family and people
- A 17-year-old sibling (Charlie) acts like a small child at 24 ("shaking every parcel under the tree").
- "Something Has Been Brought Home" (new baby) fires with no baby, naming Charlie.
- Moving house changes nothing (still Blackheath; affluent family moves "in a borrowed van").
- Name generator mixes cultures: father "Paul Begum" (Begum is a South Asian women's title), "Freddie Khan" with
  grandparents "Neil Walker" and "Elaine Khan".
- Duplicates: Muhammad twice on the school page (friend and "from school"); two Henrys and two Archies; "School friends
  10" with 8 shown, "School friends 0" vs "Friends: a few".
- Relation labels change (Katie "Mother" then "Parent"); the sibling never appears under "Your people"; a friend who
  held his hand to the gate for eleven weeks is "Neutral".
- Amy appears from nowhere and her outcome jumps "four years" ahead.
Done when: tests for sibling age gating of events, the new-baby event creating an NPC, a move changing neighbourhood,
surname coherence within a family, no duplicate people on one screen.
Fixed in PR #12 — test: `src/engine/familyPeople.test.ts` (4 tests).
Fixed in PR #14 — test: `src/systems/stateSticks.test.ts` (engine helpers carried by A-PT-05: `dedupePeople`, `relationLabel`, `friendStanding` in `src/systems/people.ts`, one people test).

### A-PT-06 Money, wages and prices
- Implausible wages: shop assistant £708.08/wk and machine operative £974.70/wk at 16 (≈ 4× an apprentice). Youth and
  apprentice rates by era from the economics pack.
- Odd pence on big figures (£841,653.67, £9,395.28, "Hire coach 1 · £6,001.86"): round display of large prices to
  sensible units (A gives B a display rule, B applies it).
- "Typical home" changes every month (£846,793.78 → £850,237.95): update yearly or smooth it.
- "Need £2,986.57 more" doesn't match the price minus cash.
- Net worth differs by page (£3,974.70 vs £3,030.60 on Business — car left out). One function for net worth.
Done when: tests for youth wage < adult wage, one net-worth function used everywhere.
Fixed in PR #13 — test: `src/systems/moneyWages.test.ts` (4 tests).
Fixed in PR #14 — test: `src/systems/stateSticks.test.ts` (engine helpers carried by A-PT-06: `householdNetWorth` in `src/systems/estate.ts`, `shortfall` in `src/engine/money.ts`, covered by the helper test).

### A-PT-07 Football realism (until A-PT-01 unifies it)
- Kids football written as the pro game: "not picked" at under-6, scout bar at 5, rating 5.7 at 7.
- Stats: "416 games · 26 goals" by 15, "District/county (15 seasons)" at 15, a rating of 10.0.
- "Out: a tight hamstring (3 wk)" then plays the next cup tie.
- "Footballer · Age 16+" while already playing U16; "Football / MMA academy" as one label.
Done when: tests: games per season capped by age band; injured players miss fixtures.

### A-PT-08 State that doesn't stick
- Letters marked read become unread after the clock advances; the badge stays at 2.
- "A record follows you" logged twice (Milestone and Knock-on). "0 turning points" despite an arrest and conviction.
- Mood "thriving / happy" with stress "in crisis" and health falling with no visible cause: check the mood formula.
- "The Pile-on": the outcome (arguing for three hours) may not match the choice (cursor on "Delete and log off").
  Verify choice → outcome mapping with a test.
- Age labels: "Infancy" at 4; first steps at 2; "Fetch things and be useful" at 1.
Done when: tests for each.
Fixed in PR #14 — test: `src/systems/stateSticks.test.ts` (7 tests: turning points, letter read state, unread count/mark read helpers, once-per-day headline, mood and age words, The Pile-on choice-to-outcome mapping, people/standing/net worth/shortfall helpers); engine helpers added in `src/engine/desk.ts`, `src/engine/stateWords.ts`, `src/systems/people.ts`, `src/systems/estate.ts`, `src/engine/money.ts`. UI-side items handed to B in HANDOFF.md.

### A-PT-09 Map districts all identical
Blackheath, Battersea, Barnes and Kensington all show rent £149.74/wk, transport good, streets quiet, housing hard to
get. Kensington at £149.74/wk in 2042 is far too cheap. seen: `src/world/neighbourhoods.ts` profiles come from a few
hard-coded sets. Feed real per-district values (C supplies sourced data). This overlaps X-CR-02 — do the display
plumbing here; the deprivation model arrives with the crime redesign.
Fixed in #15 — test: `src/world/districts.test.ts` (2 tests: named London districts distinct with rent order; unnamed London and New York districts distinct).


### A-PT-10 Minigame era skin
The factory shift says "2010s–20s" in 2042. seen: `src/systems/career.ts` `workInput` builds the skin from the decade;
fall back to the latest skin for future decades and label it by the real year.

---

## Lane B — screens (src/ui, src/render, src/minigames, src/audio)
Fixed in #16 — test: `src/minigames/factory_conveyor/eraLabel.test.ts` (3 tests: latest skin fallback, future real-decade labels, past labels unchanged).


### B-PT-01 Pages and events render half-finished
- Pages fade in blank or dim first (Feed, Money & Home, Work/School, You, Business); Public life and "Later in life"
  were fully blank on first click.
- The street banner shows black, then pops in.
- Feed headers "Today · 2 things" / "April to July 2041 · 3 things" with no cards until later.
- Events cross-fade over the old page, so both are readable at once (Matchday, Leaving Age, Pile-on).
Done when: a Playwright check at 1920×1080 screenshots each page 100 ms after navigation and finds content, not blank.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/frame/renderImmediacy.test.ts:18

### B-PT-02 Money display
Negative money green in the rail and side panel, red in heroes; "Estate now £−2.0k" (sign in the wrong place); the
Life story wealth chart line runs off the bottom (axis £271 / £−954 while "Peak estate £140"; later a vertical
spike). Use formatMoney everywhere and apply A's large-figure rounding rule.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/moneyDisplay.test.ts:32

### B-PT-03 Rail and navigation
Two rail items highlighted at once; path takeover folds the rail to unlabelled dots; the whole rail can be
text-selected (blue) — add `user-select: none` as done for the year picker; "Later in life" looks like a text input;
"School" sits under "Work" (move it, or rename the group); the clock says "Something needs you" with a no-entry cursor
and doesn't say where to go.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/frame/railNav.test.tsx:15

### B-PT-04 Pop-ups and transmissions
"The case against you" shown twice: a see-through "PRIORITY TRANSMISSION · DANGER" pop-up (page text bleeds through
its options) and then the full-screen event. One presentation, opaque panel, explain or drop the "PLAYED" tag.
Scout showcase and football board show raw numbers ("Projected 85 · pass 62 · fast track 74 · elite 88",
"(Score 88.)") — show words, keep numbers in a tooltip if at all.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/popups.test.tsx:15

### B-PT-05 Child-appropriate screens
You page for a child shows a wealth chart "£1 … £1", "Convictions 0", a tabloid "The story, sold" panel, money boxes
"0p" from birth, a baby's "Looks: below average", vices with raw numbers (Health 90, Stress 29, risk 6%). Hide adult
panels by life stage (read the stage from the engine, don't compute it in the UI).

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/childScreens.test.tsx:21

### B-PT-06 School screen
The sticky "Study Hub / Life & Money / Next Step" bar floats over content when scrolling and doesn't look clickable;
club and sport selectors are plain browser dropdowns; "Last matches" mixes match lines with stray summary lines
("4 games · best 10.0").

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/schoolScreen.test.tsx:14

### B-PT-07 Start screen and family picker
Clicking "Present" selects its text; stars and lights show through the option chips; FAMILY / CHILD labels almost
invisible; "Find them" button shifts sideways; a fully black screen before the babies appear; "Affluent" + "Upper"
gives "Upper Family" on every card; the four babies have the same face; card text at different heights; windows show
through see-through cards.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/frame/startScreen.test.tsx:20

### B-PT-08 Factory minigame (machine operative)
Black screen before it loads; score shown as 0.73 (use a percentage or grade); tiny low-contrast labels (score,
combo, best, energy, focus); item codes CEL / MOD / SEN / BOA with no key; faulty items hard to tell apart until the
gate; "PERFECT" / "NOTHING IN THE GATE" drawn twice (centre and on the belt); "Shift over" stats unreadable; the
"Machine operative · Hold Esc" bar drawn twice. Keep to `src/minigames/<name>/` and the `MinigameModule` contract.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/minigames/factory_conveyor/readability.test.ts:16

### B-PT-09 Small text and status lines
"1 routine matchday played on the way" shows on unrelated event cards and the feed header; title case vs sentence
case ("Something Has Been Brought Home"); Map labels "Upper district" / "Working district" unexplained; coworker
relationship words near-invisible.

Fixed in https://github.com/snoah986/lifespan/pull/new/feat/b-round2 — test: src/ui/smallText.test.ts:11

---

## Lane C — content (content/)

### C-PT-01 Childhood is thin
Ages 2–4 have almost no events; most years have one. Raise childhood coverage (see C-S-01) so no year is empty.
Fixed in PR #8 — test: `src/content/childhoodCoverage.test.ts:27` (42 new early-years cards in `content/events/early_years_4.json`).

### C-PT-02 Football writing for children and repetition
Under-6 football written like the pro game (scouts, "Derby v Ealing Villa", away fans "singing about you all week").
Repeated lines: "Cold morning, half-time oranges, parents shouting" (×3, once in June), "Someone with a notebook is on
the touchline", "One up with fifteen to go". Age-banded match text and more variants; no "Derby v" naming.
Moved to HANDOFF For A: the lines are hard-coded in `src/systems/football.ts:405-415` (and `src/systems/footballCareer.test.ts:66` pins "Derby v"); C lane cannot edit `src/`.

### C-PT-03 Era voice
2030s–2040s scenes written in 1950s voice (torch under the eiderdown, wet macintoshes, a flask on the coach,
"a Black Maria" in 2041). The 3:47 am card mentions "a conversation from 2014" for someone born in 2026 — templates must use dates relative to the player. Add era conditions or future-era variants.
Fixed content parts in PR #8 — test: `src/content/playtestTextFixes.test.ts:38` (removed macintoshes/eiderdown/flask from ungated cards; 3:47 am now relative). "Black Maria" in `src/paths/crime.ts:1433` is in HANDOFF For A.

### C-PT-04 Text fixes
- First-day-at-school card has two smell sentences in one scene (paint/cabbage, then boiled milk/coffee/street food
  outdoors); "boiled milk" reused from the birth card. (Engine-side anti-repetition is A's; fix the template here.)
- Replace the handle "Patriot_Eagle_88" (88 is a neo-Nazi code) with a neutral parody handle.
- Armed Forces letter says "Career tab: Other lives" — no such tab; point to the real place.
- GCSE "Choose subjects: Maths" — a real GCSE set, not one subject.
- Title case vs sentence case across event titles: sentence case.
Content fixes (two smell sentences, "Patriot_Eagle_88", sentence-case event titles) fixed in PR #8 — test: `src/content/playtestTextFixes.test.ts:27`. Engine-side items (GCSE options label `src/engine/schooling.ts:449`; Armed Forces letter `src/engine/pipelines.ts:156`) are in HANDOFF For A.

### C-PT-05 Sourced data A and B need
Per-district London / New York / Berlin rents and characteristics by era (for A-PT-09), youth and apprentice wage
rates by era (A-PT-06), youth justice disposals by era for the UK, US and Germany (A-PT-03), and the raising of
the participation age (A-PT-02). Researcher + verifier pass, `sources` and `confidence` on every figure.
Fixed in PR #8 — test: `src/content/sourcedData.test.ts:12`; data and sources in `docs/agents/SOURCES_c_pt_05.md`.

---

## Lane X — Claude Code (owner-only folders)

### X-PT-01 Electron window
The game shows the Windows title bar and isn't fullscreen. `electron/` is outside the agents' folders; Claude Code
makes the window frameless / fullscreen with a way out (F11 / Esc), after the owner OKs it.
