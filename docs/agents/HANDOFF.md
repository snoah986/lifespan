# Handoffs
## main is red
## For A
## For B

### 2026-12-19 — A-PT-02 age table — use it in the screens (by A-PT-02, PR pending)
One age table now lives in `src/engine/ageRules.ts`: `AGE_RULES`, `minimumAge(sim, rule)`, `ageRuleReason(sim, rule)` (text `Opens at N.` or undefined), `meetsAgeRule(sim, rule)`. Rules: crime 14, crimeCrew 16, crimeOrganised 18, crimeSyndicate 21, vices 18, car (UK 17 / US 16 / DE 18), carFinance 18, finance 18, business 18, jobs (15 before 1973, 16 after), gig 16, youthGig 13, leavingSchool 16.
- Vices panel (`src/ui/Play.tsx:676` area): show or grey the vice buttons from `ageRuleReason(sim, 'vices')`; `useVice` already refuses under 18.
- Garage: buy reasons from `ageRuleReason(sim, 'car')` (driving) and `minimumAge(sim, 'carFinance')` for finance; `buyVehicle` refuses under 17 in the UK and refuses finance under 18.
- Quick gigs (`src/ui/CareerPanel.tsx:247-263`): use `quickGigsFor(game.sim)` from `src/systems/careerOverview.ts` for the list (paper round and Saturday job under 16; labouring and bike deliveries from 16; the extra shift is gone from the market). `takeQuickGig` allows one cash-in-hand day a week and refuses a jobless extra shift.
- On-the-job power plays (`src/ui/CareerPanel.tsx:110`): show the group only when `game.state.player.job` exists; `careerPowerMove` already refuses with no job.
- Job market: `jobMarket()` vacancies now include an `Education` requirement when `state.player.education.stage !== 'finished'`, and `closedReason` says `Finish your education first.`; show that reason instead of adverts to a pupil.
- Notable careers grid: hide a track when `game.notableEntryBlocked(id)` or `notableAgeBlock(sim, id)` returns a reason the player can never clear. Royalty for a commoner returns `This track belongs to a royal birth or marriage.`; syndicate now reads `Opens at 18.` from the table (was 16).
- Leaving Age card now fires after the summer exams (end of August after Year 11), not on the birthday.

## For C

### 2026-12-19 — A-PT-02 needs a sourced participation-age law (by A-PT-02, PR pending)
Need: a laws-pack entry for England tagged `raising_participation_age` (raising of the participation age: education or training to 18), with sources and confidence. `src/systems/education.ts raisingParticipationAge(sim)` reads active law tags from `content/laws`; no date is hard-coded in code. Until it lands, the leaving card keeps the lower leaving age.
Note on C-PT-01 (`content/c-round2`, commit af69713): the 42 new weight-1 events dropped the romance beat deck share to 4.88%, below the 5% guard in `src/systems/romance.test.ts` (npm test fails). C-S-01 hit the same guard and raised `romance_first_meeting` weight in `content/events/adult_1.json` (19 to 21); do the same before opening the PR.
### 2026-12-19 — A-PT-03 needs sourced youth justice entries (by A-PT-03, PR #10)
Need in `content/justice/uk_justice_system.json`, `us_justice_system.json`, `de_justice_system.json`:
1. Youth court / appropriate adult rule per era and country (when under-18s stop going to adult court, and what the court is called).
2. Youth disposals by era and seriousness: a light disposal (UK referral order), a supervision disposal (UK youth rehabilitation order), and a custody disposal (UK detention and training order; US juvenile detention; DE youth custody / Jugendstrafe) with the years each opens or closes, sourced.
3. A record-spending rule for youth convictions: a `record_spending` or `rehabilitation` rule whose id contains `youth` (e.g. `uk_youth_record_spending`) with `recordSpentAfterMonths` and its source. `src/systems/youthJustice.ts` reads the shortest active rule with `youth` in its id; with none present it falls back to 12 months (ASSUMED, in QUESTIONS.md).
Until these land, engine text uses `byRegion` wording in `src/systems/youthJustice.ts` (Youth Court / Family Court / Jugendgericht; referral order / youth rehabilitation order / detention and training order plus US/DE wording) and a fixed 12-month youth spending period. No historical dates are hard-coded in code.

### 2026-12-19 — A-PT-04 clock: show the step length and drop the doubled line (by A-PT-04, PR #11)
- Clock / Next button: `stepInfo(game.sim)` from `src/engine/game.ts` returns `{ days, label }` for the next tap, e.g. `1 month` or `1 week`. Show the label on the button or tooltip; the engine now caps a step at the next birthday, so a step can be shorter than its label near a birthday (the date is exact).
- Duplicate "Month used. Next move <date>": it appears both in `crimeBrief(sim).nextStep` (`src/paths/crimeBrief.ts:85`) and again in `src/ui/CrimePanel.tsx:64`. Show the line in one place only (keep the panel line, or drop the brief's `nextStep` when the panel shows it).
- Seasonal cards now only fire in their month/date window (December for Christmas, late Dec/early Jan for New Year, November for Bonfire night, October for Halloween, February for Valentine). If an event is seasonal but its id/title has none of those words, add the word to the id/title or ask A to widen `inSeasonalWindow` in `src/engine/events.ts`.

### 2026-12-19 — A-PT-05 people: one list per screen and one label per relative (by A-PT-05, PR #12)
- Duplicate people on one screen: the same person (or two with the same name) appears twice, e.g. "Muhammad" once as friend and once "from school", and "School friends 10" with 8 shown. Group people by NPC id, not by name, and show each id once; make the count use the same list as the display (B, `src/ui/`).
- Relation labels: Katie shows "Mother" then "Parent"; pick one label function (from `npc.relation` + `npc.sex`) and use it everywhere; show siblings under "Your people".
- A friend who walked the player to the gate for eleven weeks shows "Neutral": use `npc.relationship` thresholds, not the `bond` alone.
- Amy appearing from nowhere and her outcome jumping four years ahead: check `src/ui/` date/age labels (engine `ageOf` is correct on current data).
- Engine fixes landed: sibling role casting only uses siblings within 5 years of the player's age (older siblings are not cast as small children; a missing sibling is created at a peer age); `new_arrival_in_the_next_room` now creates a real age-0 sibling NPC; `cardboard_boxes_on_moving_day` moves the household to another street of the same class in the same city and increments housing moves; all parents, siblings and grandparents share the player's surname; given names fit South Asian / Hispanic / Vietnamese surnames from the name tables.

### 2026-12-19 — A-PT-06 money: display rule, one net worth, shortfall text (by A-PT-06, PR #13)
- Price display: call `roundForDisplay(money, day)` from `src/engine/money.ts` before `formatMoney` for prices and large figures (nearest £1 for £100–£999, nearest £10 for £1,000–£9,999, nearest £100 for £10,000+; small sums unchanged). Apply to Desk "Typical home", garage prices, "Hire coach", Business figures, estate figures.
- One net worth: Desk uses `netWorth(player)` (includes cash, savings, index fund, pension, home equity, car equity). `src/ui/BusinessPanel.tsx:109` adds cash + stocks + bets + businesses by hand and leaves out home and car; `src/ui/shell/Shell.tsx` also computes its own. Use `netWorth(player)` plus business/portfolio values (see `src/systems/estate.ts` `portfolioNetWorth(sim)`) through one helper so every page shows the same number.
- "No · need £X more" (`src/ui/Desk.tsx:66,124,127,128`): compute `sub(target, s.player.money)` using the same target the action checks (deposit for mortgage, price for cash), then pass through `roundForDisplay` + `formatMoney`; do not add or drop fees in one place only.
- Wages: `weeklyWage(sim)` and job-market advertised pay now apply `youthWageMultiplier(playerAge(sim))` (under 18: 0.6 of adult; 18–20: 0.8; 21+: 1.0). Show this on the job advert so the lower number is explained.

### 2026-12-19 — A-PT-06 needs sourced youth wage rates in the economics pack (by A-PT-06, PR #13)
Need in `content/economics/` (C): a sourced youth/apprentice rate series by era for the UK, US and Germany (e.g. a `youth_wage_rates` pack or fields on the earnings packs) with the age bands and their share of the adult rate. `src/engine/sim.ts` `youthWageMultiplier` currently uses ASSUMED 0.6 (under 18) and 0.8 (18–20); when the pack lands, read the bands from it and keep the multiplier as fallback. Also asked in QUESTIONS.md.

### 2026-12-19 — A-PT-08 state that sticks: remaining UI items (by A-PT-08, PR #14)
Engine fixed: `careerReceipts.turningPoints` now includes arrests, trials, justice record entries, crime and fine events, so an arrest/conviction is no longer "0 turning points"; a read letter keeps `read: true` across a clock step and a save/load (test in `src/systems/stateSticks.test.ts`).
For B (`src/ui/`):
- Letter read flag: Desk marks `item.read` on the live state object; make read/unread go through one helper and make the Desk badge count (`Desk.tsx:19-21`) and the header badge use the same unread list. A marked-read letter must not flip back after `advance`.
- Duplicate "A record follows you" in the feed (one from the Milestone entry and one from the Knocking-on entry): de-duplicate the feed by `(eventId, day, title)` in `feedModel.ts` (the engine `ripples` note fires once per conviction; the log copy comes from the milestone side).
- Mood vs stress: `src/ui/frame/words.ts` labels happiness "thriving" at 85+ and stress "in crisis" separately. Show one mood word from both (e.g. thriving only when happiness >= 85 and stress < 40; "in crisis" when stress >= 80), or ask A to add an engine `moodWord(happiness, stress)`.
- Age labels: "Infancy" at 4, "first steps" at 2, "Fetch things and be useful" at 1 come from UI copy; align them with `stageForAge` (early childhood 0–5, childhood 6–12, adolescence 13–17).
- "The Pile-on" (`daily_d_pile_on` in `content/events/daily_pulse_2020s.json`): verify the choice label shown matches the outcome text; the content pairing is C's lane, send C the mismatch if the content itself is off.

### 2026-12-19 — Engine side of A-PT-08 completed; partial-row engine helpers (PR #14)
- Letters: use `markInboxRead(sim, read, id?)` and `unreadMailCount(sim)` from `src/engine/desk.ts` for Desk toggles and every badge. `log()` now writes one entry per headline per day, so "A record follows you" cannot appear twice.
- Mood/age words: use `moodWord(player)` and `ageWord(age)` from `src/engine/stateWords.ts`. `moodWord` never returns thriving when stress is 80+; `ageWord(4)` is Child, `ageWord(2)` is Toddler, `ageWord(1)` is Baby. B replaces the local word tables with these.
- A-PT-05 helpers: `dedupePeople`, `relationLabel`, `friendStanding` in `src/systems/people.ts`; use them for the People list and friend rows.
- A-PT-06 helpers: `householdNetWorth(sim)` in `src/systems/estate.ts` (one total including the portfolio) and `shortfall(target, money)` in `src/engine/money.ts`; use them for the Money page and Business shortfall text.
- A-PT-09: `neighbourhoodProfile` now gives each named district its own rent, transport, opportunity, crime and housing-access values (`src/world/neighbourhoods.ts`); the map UI should show those values instead of one shared description. Sourced district data still comes from C-PT-05.
- A-PT-10: `eraLabel` in `src/minigames/factory_conveyor/skins.ts` shows the real decade for 2030 and later (2042 → 2040s) while keeping the newest scanner skin; `eraPalette(year)` gives the fallback palette.
- For C: the early-years choice label "Fetch things and be useful" still appears at age 1 in content; move it to age 2+ or change the wording. Check "The Pile-on" choice/outcome copy in `daily_d_pulse_2020s.json` as well (engine mapping now tested).

### 2026-12-19 — A-PT-09 / A-PT-10 observer and PR links
- A-PT-09 PR #15 (`feat/a-pt-09`, base `feat/a-pt-08`); A-PT-10 PR #16 (`feat/a-pt-10`, base `feat/a-pt-09`).
- Observer after the A-PT-09 district profiles: `npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo` exit 0; mean lifespan 72.8, median 75, 49.0% ever married, 0.27 descendants, 4.5% wills; 675/892 events fired, 0.00 unresolved placeholders.
- A-PT-08 engine completion and partial-row helpers are in PR #14 (`feat/a-pt-08`).

### 2026-12-19 — A-PT-05/A-PT-06 helper fixed lines; A-PT-09 data status
- PLAYTEST_BUGS now records the A-PT-05 helper (`src/systems/people.ts`) and A-PT-06 helpers (`householdNetWorth`, `shortfall`) carried in PR #14 under their own rows.
- A-PT-09 (PR #15) uses modelled district baselines in `src/world/neighbourhoods.ts` until C-PT-05 lands. For C: the sourced district pack should replace these values for London and New York (rent, transport, opportunity, crime exposure, housing access); the engine hook is `DISTRICT_CHARACTER` / `districtExtra` in `src/world/neighbourhoods.ts`.

### 2026-12-20 — A-M2-01 audit (PR pending)
- `docs/agents/AUDIT_M2.md` lists existing inheritance, heir, estate, World State, contact and causality code with file:line, gaps for A-M2-02..08, and the observer baseline. Start A-M2-02 from section 1 and `src/systems/estate.ts:156`.
- For C: intestacy law by era (C-M2-01) is needed for A-M2-02; current engine fallback is living children only, split equally.

## For the owner
