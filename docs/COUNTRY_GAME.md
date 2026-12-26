# Running a country as a game (plan, not built yet)

From the owner's survey answers: the main screen is **a map of your country**; it covers **the country's money, ministers you
pick, big projects and other countries**; war is **a map with fronts**; and **every leader gets it, played differently**.

## The map

Regions of the country you lead (UK, US, Germany), each with its own mood, jobs, crime, soldiers and local boss. A law or a
cut lands harder in some places than others. Unrest starts somewhere and spreads next door.

## What you run

- **Money:** set taxes and split the budget between hospitals, schools, police, the army and building. Short of money, you
  borrow, print it or cut. Real effects, using the systems the laws already reach.
- **Ministers:** real people, from your life or new. Skill, loyalty and secrets decide how well each part runs.
- **Big projects:** railways, dams, a new capital, a bomb, a space programme. Years long, dear, and able to fail.
- **Other countries:** leaders who remember. Trade, alliances, threats, sanctions and spies.

## War

Declared from the map, not from a closed box at the bottom of a page. Armies move between regions; each month you attack,
hold or pull back on each front. Supply, weather and morale decide it. Land is won and lost, your own included.

## The same country, three games

- **Elected:** win votes, keep the party, survive the press, leave when you lose.
- **Dictator:** no votes; plots, crowds, generals, and a bad end if it goes wrong.
- **Ruling king or queen:** the crown, the family and whichever of the two above applies.

## Order

1. The map, regions and the budget. 2. Ministers. 3. Fronts. 4. Other countries. 5. Big projects.
It builds on the laws, ruler events and wars already in the game, and replaces their pages; it does not add a second one.

## It is finished when

- Neglecting something shows on the map before it brings you down, and every fall can be explained.
- Hundreds of simulated reigns of each kind, in each country, with no single way of ruling that always works.

## What is built

All five steps, in one screen that replaces "Your seat" as the first thing a leader sees and takes over the War tab.

- Rules: `src/systems/realm.ts` (regions, money, ministers, projects, other countries, the cards), `src/systems/fronts.ts` (war, front by front, and landings at home), data in `src/data/realm.ts`. The map outlines are Natural Earth, made by `tools/shapes/countryShapes.cjs`.
- Screen: `src/ui/RealmPage.tsx`, inside Politics. Laws keep their own tab; income tax is the same law in both places.
- `src/systems/realm.test.ts` plays 324 reigns (six ways of leading, three kinds of leader, three countries) and fails if neglect pays, if careful leaders do worse, or if any one way always wins. The pretend leaders are in `src/systems/reigns.ts`.
- Costs and population shares are round numbers made up for play. Other leaders are invented.
