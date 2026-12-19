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
## For the owner
