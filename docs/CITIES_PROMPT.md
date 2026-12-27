# Job: more cities, each with its own life and its own real map

You are Codex, working on LIFESPAN. The owner asked for this job (27 Dec 2026): at least seven more UK cities full of detail and
events, each with a real map like London's; then Germany and the US to the same standard; only then more US cities.

Read first: `AGENTS.md`, `docs/DECISIONS.md`, `docs/CONTENT_FIDELITY.md`, `docs/COUNTRY_DEPTH_BENCHMARK.md`, `src/world/map/README.md`,
`src/world/countries.ts`.

## Rules for the whole job

1. Branch `codex/more-cities`, from the latest `claude/pensive-ptolemy-tp1kae`. Never push to `main` or to a `claude/*` branch.
2. **One city at a time.** Finish, test, commit and push it before you open the next. Never leave two half-built.
3. A city that is not finished stays `playable: false`. The game must work after every commit.
4. Real places and real history. Every historical claim needs `sources` and `confidence`. If you cannot source it, leave it out.
   Never invent a district, road, landmark or date. Get coordinates from OpenStreetMap, never from memory.
5. No real living people, no real gangs, parody names for private businesses. Real public bodies are fine.
6. Nothing random outside the seeded streams, no `Math.random`, no network at runtime. Money is never a float.
7. Do not touch `src/minigames/`, `src/ui/city/`, `src/systems/city/`, `src/npc/` or `src/world/map/london/`.
   London must look exactly the same when you are done.
8. Never delete or loosen a test to make it pass.

## The order

| Stage | Cities, in this order |
| --- | --- |
| 1. UK | Manchester, Birmingham, Liverpool, Leeds, Newcastle, Bristol, Cardiff, Glasgow |
| 2. Germany and US | Berlin's map, New York's map, then Hamburg and Munich |
| 3. More US | Chicago, Los Angeles, Philadelphia, Boston, Miami |

Do not start a stage until every city in the one before passes the checklist. Stop and report at the end of each stage.

Berlin and New York already have lives and events: they need the map, and whatever the checklist says is missing.
Glasgow is last in stage 1 because **Scotland has its own courts, schools and property law**. Today the game gives every UK life the
law of England and Wales. Write down what would be wrong for Glasgow and ask the owner before making it playable.
Los Angeles, Chicago and the rest are in other states: the same question for state law. Ask once, for all of them.

## Step 0: make the code ready (do this once, in its own commit)

1. Add the new city ids to `CITIES` / `City` in `src/world/historyTypes.ts`. The owner has approved this contract change. Run
   `npm run schemas` and commit `docs/schemas/`.
2. The compiler will now list every place that needs an entry for the new city. Fill each in properly.
   `byCity(...)` fails when the game runs, not when it compiles, so also search for every `byCity(` and check it by hand.
3. Look for code that means "UK" but says "London" (`homeCityOf`, football clubs, papers, travel, house prices, wages, transport,
   police force names, council names). A life in Leeds must never be told it is in London. Fix it in the registry, not with `if`s.
4. `src/engine/lifeEvents.ts` gives a city's events by `homeCityOf(country)`. With several cities to a country that is wrong: use the
   city the player lives in. Add a test.

## Part A: the life of the city

Work to `content/history/london_1945_2026.json` and `content/events/berlin_life_1.json`. Each city needs:

- [ ] A `CITY_PROFILES` entry, with **12 real districts** sorted into working, middle and upper, and a sourced comment saying why.
- [ ] A coordinate for each in `COORDS` (`src/world/places.ts`).
- [ ] `content/history/<city>_1945_2026.json`: at least **60 sourced events**, four or more in every decade, eight or more categories.
- [ ] `content/events/<city>_life_1.json`: at least **40 events**, tagged `"cities": ["<city>"]`. Every decade from the 1940s to the 2020s
      and every life stage has some. At least 10 come from the city's own history (docks, mills, pits, slum clearance, car plants,
      music, football, floods, strikes, new arrivals), and at least 10 are ordinary days that could only happen there.
- [ ] Each event has two to four choices that lead somewhere different, and at least 15 of them change something later.
- [ ] The way people talk there, lightly: a word or two, never a comic accent.
- [ ] House prices, rents and wages against London, sourced. No city uses London's prices.
- [ ] Local football clubs, papers, hospitals, universities and main employers. Clubs and private firms use parody names.
- [ ] Its leaders since 1945, if the city has an elected mayor.

## Part B: the map

**Check first:** `tools/map/connect.ts` and `tools/map/backdrop.ts` must be on `claude/pensive-ptolemy-tp1kae`. If they are not there yet,
Claude is still finishing London: do Part A for the next cities, then `git fetch` and merge again before you start on maps.

Once, before the first map, in its own commit: the tools and the drawing code have `london` written into them. Make them take a city:
`tools/map/connect.ts`, `backdrop.ts`, `extract-london-road-names.ts`; `src/world/map/sectors.ts`, `chunk.ts` (`ORIGIN`), `londonSigns.ts`,
`londonBackdrop.ts`; `src/render/city3d/map/live.ts`, `standing.ts`, `roadSigns.ts`, `square.ts`, `character.ts`, `landmarks.ts`. Keep one
code path for every city. Take a London screenshot before and after: they must match.

Then for each city:

- [ ] Bake the 12 districts and the main roads between them into `src/world/map/<city>/`. **No more than 12 MB a city.** The whole game is
      downloaded by players, so bake only the districts and the roads that join them.
- [ ] Every district can be driven to from every other, there and back, on real roads. Copy the "is one city" test in
      `src/world/map/sectors.test.ts`.
- [ ] Direction signs, and a rough backdrop for the gaps.
- [ ] At least one real landmark in or beside each district, in `src/world/map/landmarks.ts`: position, height and size from OpenStreetMap,
      year built, year gone, under 9,000 triangles.
- [ ] Each district has its own look in `character.ts` that is true to the place: Leeds red-brick back-to-backs, Bristol's painted
      terraces, Glasgow's sandstone tenements, New York's fire escapes and stoops, Berlin's rendered blocks and courtyards.
- [ ] They drive on the right in Germany and the US. Road signs, lamps, post boxes, police cars and road markings are that country's.
- [ ] Every place in `PLACE_KINDS` has a door you can walk up to in every district.
- [ ] Six screenshots: three streets, two landmarks, one from above. **Look at them.** Fix floating roofs, buildings in roads and landmarks
      facing the wrong way before you call it done.

The map servers are often busy. Wait and ask again; do not run several requests at once. Send no personal details: use the
user agent `street-map-baker/1.0`.

## Before every commit

```
npm run typecheck
npm run validate:content
npx vitest run src/world src/render/city3d src/engine
```

Before the end of each stage, the whole suite: `npm test`.

## Report, after each city

Fill this in exactly, and do not tick anything you have not checked:

```
City:
Commit:
Part A: districts __ / history events __ (fewest in a decade: __) / life events __ (that change something later: __)
Part B: squares __ / size __ MB / landmarks __ / every district reachable: yes or no
Screenshots looked at: yes or no. Things still wrong:
Commands run and their last line:
Anything I could not source and left out:
Questions for the owner:
```
