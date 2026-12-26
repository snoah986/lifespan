# Codex: ten more countries, each as deep as the UK

You are working on LIFESPAN (github.com/snoah986/lifespan). The owner is asleep and cannot answer questions, so make
sensible choices, write them down, and keep going. Stop any other work you had open (city job figures included).

## Start
1. `git fetch origin`, then make branch `codex/countries` from the newest `origin/claude/pensive-ptolemy-tp1kae`.
2. Read, in this order: `AGENTS.md`, `docs/COUNTRY_DEPTH_BENCHMARK.md`, `docs/CONTENT_FIDELITY.md`, `docs/countries/de.md`
   (the finished example), `docs/WORLD_SYSTEMS.md`, `src/world/countries.ts`.

## The job
Add ten playable countries, one main city each. You choose them. A good default is the list in section 5 of the benchmark:
France, Japan, China, Canada, Australia, Italy, Spain, Brazil, India, and one more (Nigeria would add a continent we lack).

**The bar is the UK, not Germany and not "good enough".** Whatever the UK has, each new country has, in its own real form.
Do ONE country completely, commit it, and only then start the next. Three finished countries are worth more than ten thin
ones. A country that is not finished stays `playable: false`, so the player can never pick it.

## First, once: make the code ready for many countries
- The owner has approved adding country, city, currency, region and jurisdiction codes to the contract files for this job.
  Add only those codes and the fields they strictly need. Run `npm run schemas` and commit `docs/schemas/`.
- Search the code for every `Record<Country`, `Record<City`, `Record<Region`, `byCountry`, `byCity`, `byRegion`, `DE:` and
  `berlin:`. About 90 files name Germany or Berlin. The compiler lists many of the gaps, but not `Partial` records or
  lookups with a fallback: find those by hand. A fallback that quietly shows British content in Tokyo is a bug.
- `src/world/countries.test.ts` allows at most 32 direct country checks. Lower that number if you can; never raise it.
- `Currency` in `src/engine/money.ts` needs every new currency, with its past money changes (old francs to new, lira and
  peseta to the euro, Brazil's several) and currencies with no small coins, such as the yen. Money stays whole numbers.

## What every country needs. Tick all of it in `docs/countries/<code>.md`
1. **History:** 88 or more dated events from 1945 to 2026 for the city, at least 6 a decade, 8 or more kinds, all with sources,
   `confidence` and `divergence`.
2. **Leaders:** every national leader since 1945 with no gaps, the head of state if separate, and the city's leaders.
3. **Laws:** as many as the UK has, or more: work, divorce, abortion, sexuality, race, drugs, guns, inheritance, housing,
   military service. Real start and end dates.
4. **Money:** yearly prices and wages 1945 to 2026, house prices and rents (11 or more points), exchange rate, and the
   central bank interest rate at every big change (`bank_rate`, in basis points).
5. **Government:** offices you can stand for, from local to national leader, real parties for each era, election rules,
   and what a one-party state or military rule means in the years the country had one. No free elections where there were none.
6. **Law and order:** courts, sentences, death penalty and when it ended, records, court ladder, lawyers' titles, police.
7. **School and university:** real stages, exams, fees and grants by year, and what each exam is worth.
8. **Work:** job titles, a job market entry for every career in `src/data/careers.ts`, parents' jobs by class, sex and era.
9. **Home:** 30 real neighbourhoods by class, area figures, streets, home types, landlord and mortgage rules, benefits,
   health care and what it costs.
10. **Crime:** areas, eras, gangs' territory and music scenes, as London has. Every gang name is invented.
11. **Armed forces and spies:** ranks, who had to serve and when, wars the country was really in, spy service setting.
12. **Sport:** football leagues, clubs under our naming rules, cups and wages by era, and the country's own top sports.
13. **People:** first names by sex and birth decade, surnames that match the real mix, correct name order, portraits that fit.
14. **Media and fame:** newspapers, television, media rules by era. Brands and shows are parody names.
15. **Moving:** rules for moving in and out, by era, to and from every playable country.
16. **Look and minigames:** street view, skyline, map, courtroom, police, uniforms, money and vehicles for the city.
17. **Words:** its own variant in `src/world/countries.ts`. The game is in English, with local names for schools, courts,
    offices and money. Check every shared event for NHS, GCSE, council flat, pub, 401k and the like, and give a local version.
18. **Its own life:** 40 or more everyday events that could only happen there.

## Rules that never bend
- Every historical fact has a real source you opened, with a title and address, and an honest `confidence`. If you cannot
  find a figure, use `low` and say it is modelled. Never invent a source. List your weakest facts in the country file.
- No `Math.random`, no `Date.now` for play, no floats for money, no AI or internet while the game runs.
- No React, DOM or Electron in `src/engine`, `world`, `npc`, `systems`, `paths`, `writing` or `content`.
- Real leaders appear only as recorded history. No invented scenes or words for real living people.
- Dictatorship, racism, caste, colonial rule and war are treated honestly through events and people. Never a joke, never a
  flat penalty. No stereotypes: write people, not a tourist's idea of them.
- Old saves must load. Existing UK, US and German lives must play out exactly as before: never change their random draws.
- Do not edit `docs/DECISIONS.md`. Do not touch `main`. Do not add packages. Never skip or weaken a test to get it green.
- Claude is working on these at the same time, so change them only to add your country's entry, and keep it small:
  `src/world/business.ts`, `src/ui/Business*`, `src/data/careers.ts`, `src/systems/housing.ts`, `finance.ts`, `lettings.ts`,
  `homeMarket.ts`, `footballPay.ts`, `src/paths/politics.ts`, `src/ui/PoliticsPanel.tsx`.

## Prove each country before you commit it
1. `npm run typecheck`, `npm run validate:content`, `npm run schemas` (no changes left over) and `npm test` all pass.
2. Add a test that counts the new country's content beside the UK's, row by row, and fails if any row is lower.
3. Run 60 whole lives there: 20 born in 1945, 20 in 1975, 20 in 2005. No crash, no blank text, no `undefined`, and no
   British, American or German word where a local one belongs. Search the text of those lives for them.
4. Run the game and look at these pages in that country: new life, Home, Work & school, Politics, Crime, Football, Money,
   Map. Take one picture of each into `docs/countries/<code>/`.
5. Set `playable: true`, tick `docs/countries/<code>.md`, commit as `Add <country>`, and push `codex/countries`.
   If the push is refused, carry on with commits here, and say so in the report.

## When you stop
Report, in plain words: which countries are finished, with a table of each against the UK; what is `low` confidence; the
exact test results; what you did not do; whether the push worked and the last commit id.
