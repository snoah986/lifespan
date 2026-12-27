# Walk-around first: the plan

**Status: step 1 built, steps 2 to 6 not.** From the owner's survey answers, 27 December 2026.

## What the owner chose

| Question | Answer |
|---|---|
| What you see first | The main screen, for every life: "u start on the bitlife screen cause babies can't have a phone". You step outside from it (from age five), and once you own a mobile it opens the same pages on the street |
| How time passes | Live a day, then skip: a week, a month, or to the next big thing |
| How events reach you | In the world: people walk up, call or text, police pull up. A small choice box over the street, no full page |
| First places to walk into | Home; work; shops and the car showroom; police, court and hospital |

## Which menu opens where

Each thing opens what it would in real life. Nothing is lost: every page the game has today stays, behind a device or a place.

| Use | Opens | Before it existed |
|---|---|---|
| Phone | People, messages, dating, news, health, "do anything", skip time | House phone, letters, the newspaper; phone boxes outside |
| Computer (home, work, library) | Business, investing, studying, job search, politics | Paper files on a desk |
| Cash machine | Balance and cash | The bank counter |
| Bed | Skip a day, a week or a month | The same |
| A door | What happens there: shop, clinic, court, workplace | The same |

No mobile, no phone on the street: a child, a teenager without one, or anybody before mobiles goes home to the main screen instead. An old
mobile opens contacts and nothing else; apps come with a smartphone (`src/systems/city/pocket.ts`).

## Rules it must keep

- The simulation stays as it is. A walk-around day plays a `SceneBrief` and hands back a `SceneResult`, as scenes do now.
- Skipping uses the same sums as playing, so neither is easier.
- Anyone can still play from the menus alone. That matters for slower machines and for the places with no 3D streets.
- One street renderer, `mountCity`. Rooms are added to it, not built beside it.

## Order

1. **Phone on the street (built).** P, or up on the D-pad, takes it out. It opens the pages that exist now and skips time. The street waits
   behind a page or a question, and "Back outside" puts you where you were standing. No new rooms.
2. **Events on the street.** The choice box over the scene; people walking up; calls and texts.
3. **Home.** Your real rooms and furniture, your family, the bed, the computer.
4. **Work.** The journey, the workplace, and the job game starting there.
5. **Shops and the showroom**, then the cash machine and bank.
6. **Police station, court and hospital.** Meets `CONNECTED_INCIDENTS.md`.

## What is hard

- Rooms do not exist in 3D yet. Each kind of place needs building once and dressing for its decade.
- Only London has real streets. Other cities use the made-up street.
- The frame rate on a Legion Go has never been measured. Step 1 should be tried there before step 3 begins.
