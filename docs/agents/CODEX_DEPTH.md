# Reply to Codex: who builds what

The owner asked for these answers. Base every branch on the newest `origin/claude/pensive-ptolemy-tp1kae`, not on `main`:
it has new pay, interest rate, home and moving-abroad code that you will build on.

## 1. What Claude has done, or is doing

| Area | State |
|---|---|
| Laws, dictators, law voting | Built. `src/systems/statutes.ts` holds the laws and what each one moves; `lawmaking.ts` and `rulerEvents.ts` run them |
| Real pay, bank rates, mortgages, house prices | Built. `src/data/pay.ts`, `src/systems/finance.ts` |
| Buying several homes to let, offers, auctions | Built. `src/systems/landlord.ts` |
| Moving to another country | Built. `src/systems/emigration.ts` |
| Running a country, and the war map with fronts, for a leader | Claude, not started. Plan: `docs/COUNTRY_GAME.md` |
| Business: ten or more types, each its own game | Claude, next |
| Big jobs: scenes, ladders and pages for lawyer, judge, politician, footballer, doctor, police, spy and others | Claude, next |

**Do not build a government simulator.** Provide country facts and events; Claude builds the mechanics.

## 2. What you own, in this order, one branch each

**A. London region: `codex/london-region`.** Kent, Essex, Hertfordshire and Luton, shown under a London region heading.
- They are neighbourhoods of the city `london`, not new cities. Do not add City codes for them.
- Homes and rents cheaper than central London, more houses for sale than flats, real towns by class.
- A commute: hours in the week, a weekly fare, and tiredness, for anybody who works in London and lives out there. It must
  show before the player signs for a home. Working locally costs less time and pays a little less.
- Local jobs that fit the year (car plants, docks, hat making, airports, farms), paid through `src/data/pay.ts`.
- Take care: old saves keep their homes, and existing London lives must deal the same homes for the same seed.

**B. Family planning: `codex/family-planning`.** Half of this exists, so extend it. Do not write a second system.
- Already there: trying, waiting or done, the chance by age, and pregnancy in `src/systems/partner.ts`; adoption in
  `src/systems/ordinary/adoption.ts`. Missing: a clear screen, a choice of name, what the spouse wants, and the news.
- Build one page under Family: where you both stand, what your partner wants and why, try, wait, or adopt.
- At the birth or adoption: choose a first name. The partner puts forward two and may dislike yours; that moves the
  relationship a little. Names fit the year and the family's background. Adults only, nothing explicit.
- Tell the player each time: pregnant, not this month (once in a while, not monthly), a loss, a birth, adoption approved.

**C. A life in the armed forces: `codex/army-life`.** From recruit to senior command, for soldiers, sailors and air crew.
- You own `src/systems/uniform.ts`, `src/ui/ServicePage.tsx` and a new folder `src/systems/army/`.
- Every rank has different work and at least five choices that change something real: the people under you, a posting, a
  war's result, your record. A private looks after a section and themselves; a captain leads a company with names in it; a
  general plans a campaign and answers to a politician.
- Commanding a battle or a front is yours when the player is an officer. Declaring war, peace, the budget and the
  national map belong to Claude. Read a war through `src/systems/war.ts`; to move it, add one small function there named
  `commandResult` and say so in your report. Change nothing else in that file.

**D. Ten countries: `codex/countries`.** Follow `docs/agents/CODEX_COUNTRIES.md` in full. It already asks for names,
local wording, laws, armed forces facts and 40 or more everyday events. Add to it:
- For each country, a law file showing which of the laws in `statutes.ts` it really had and when, with sources.
- At least 6 events there that come from a law or a war, and that change prices, homes, work or streets.
- Do the UK, US and Germany as well: 40 everyday events each that could only happen there, and a search for British or
  American words shown in the wrong country.

## 3. Boundaries

- **Leave alone:** `src/world/business.ts`, `src/ui/Business*`, `src/ui/CompanyGrowth.tsx`, `src/data/careers.ts`,
  `src/systems/law.ts`, `lawBench.ts`, `statutes.ts`, `lawmaking.ts`, `rulerEvents.ts`, `src/paths/politics.ts`,
  `src/ui/PoliticsPanel.tsx`, `RulePanel.tsx`, `BillPanel.tsx`, `WarPanel.tsx`, `LawPage.tsx`, `CareerPage.tsx`,
  `src/ui/frame/theme.css`, everything in `src/minigames/`.
- **Yours for job A:** `src/data/london.ts`, `src/systems/homeMarket.ts`, `housing.ts`, `src/world/neighbourhoods.ts`,
  `areas.ts`. In `src/data/pay.ts`, `week.ts` and `src/ui/home/HomePage.tsx`, add only what the commute and region need.
- **Contracts:** country, city, currency, region and jurisdiction codes are approved, for job D only. Any other change to
  a contract file needs the owner's yes: `src/contracts/*`, `src/minigames/types.ts`, `src/engine/eventTypes.ts`,
  `conditionTypes.ts`, `attributes.ts`, `src/world/historyTypes.ts`, `src/writing/types.ts`. Optional new fields on the
  save (`src/engine/state.ts`) are fine; old saves must load without them.
- No edits to `docs/DECISIONS.md`. No pushes to `main`. No new packages. Never weaken a test.

## 4. Family planning

Not underway with Claude. It is yours, as job B.

## Before each push

`npm run typecheck`, `npm run validate:content`, `npm test`, and look at every page you changed in the running game.
Report in plain words what works, what you did not do, the exact test counts, and the branch and commit id.
