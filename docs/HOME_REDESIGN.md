# Home redesign (plan)

Status: **round 1 (owner survey, 22 Dec 2026) is built**: listings with addresses and catches, the side-on cutaway with
slot furniture, lettings, auctions, lodgers, neighbours and works. **Round 2 (owner survey, 27 Dec 2026) below is not
built.** Page: Money & home → Home.

## Round 1

## Owner decisions

| Topic | Decision |
|-------|----------|
| Top of the page | **Your home's rooms, which you can furnish.** |
| Homes to choose from | **More homes, in different locations**: to buy and live in, and to buy or mortgage and rent out. "More fun and inclusive to play." |
| Moving | **Pick from listings**: real places with an address, area, price and a catch, to rent or buy, including homes you already own. |
| Homes you let | **A tab on Home**: where you live, and what you let. |
| Home life | Tenants as people · who lives with you · repairs and doing it up · neighbours and area · **"more ways"** (owner wants further ideas: propose them when building). |

## Faults seen in the owner's screenshot (age 21, December 2041)

- Six flats owned while renting a seventh, with no way to live in one of your own.
- All six are called "One-bed flat", with no address.
- "Repossessions · Evictions 0 · 0" shown to somebody who has never missed a payment.
- Prices disagree: a home costs £832,423.64, while each let flat carries a £112.63 weekly mortgage and £21,543 equity.
- The Buy button is greyed out; its reason sits away from it.

## Round 2: a life-sim home (owner survey, 27 Dec 2026)

The owner wants the home to work like a life sim (free placement, building, needs, watching the household live there),
with what you may do set by **renting vs owning, the country and the year**.

| # | Topic | Decision |
|---|-------|----------|
| 1 | What "life sim" means | **All of:** place furniture freely · build and change rooms · needs that things meet · see your character live there. **And** it depends on renting or owning and on the country. |
| 2 | View | **Isometric, angled**: one floor at a time, walls cut down. |
| 3 | Renters | **Ask the landlord.** Your own furniture always moves. Paint, shelves or a new kitchen need the landlord's yes (an NPC who remembers); doing it anyway risks the deposit, a row or eviction. |
| 4 | Owners | **Real rules by era and country**, from sourced packs: small jobs free; extensions, lofts and supporting walls need permission that can be refused or take months; flats need the freeholder's or co-op board's yes. |
| 5 | Needs | **Both layers.** Standing levels from the home (sleep, food, hygiene, warmth, privacy, fun, room to breathe) feed health, stress and happiness every step; plus a played day where needs drain by the hour. |
| 6 | Control | **You only.** Everyone else keeps a day-to-day rota that game events change. Fully simulated, **but the game must not slow down** (rotas resolved in bulk off-screen; hour-by-hour only while a day is watched). |
| 7 | When a day is played | **Your choice + big days**: any time from Home, and offered on moving in, Christmas, a new baby, a party, a row, illness. Skipping works it out. |
| 8 | Art | **3D (three.js), fixed isometric camera** turning in 90° steps, zoom; the same people models as the street (`src/render/city3d`), so the front door joins the two. Furniture is low-poly made in code, with era looks. |
| 9 | Floor plans | **Mix:** generated from real building types by city and era with per-listing variation, simple fixed plans where that fits, and **if you are rich, buy land and build your own**. |
| 10 | Buy mode | **Big era catalogue** (several hundred items, sold only in their years, second-hand to luxury) · **colours and materials** (plus paper, paint, floors, tiles per room) · **second-hand and inherited** (junk shops, ads, clearances, hand-me-downs, heirlooms with memories; antiques can gain value). *DIY skill: not chosen.* |
| 11 | Build mode | **All of:** walls, doors, windows · extensions, lofts, basements, conservatories · garden and outside · kitchens and bathrooms piece by piece. |
| 12 | How work happens | **Builders as projects**: moving and painting are instant; bigger work gets quotes from NPC builders (honest or cowboys), takes weeks or months, can overrun, and you live with the mess. |
| 13 | Living home | **All of:** things break and wear · mess and cleaning · bills from what is installed and used · locks, alarms, break-ins, fire and flood risk. |
| 14 | Household | **All of:** tastes and rows (hidden traits drive taste) · children's own rooms · guests and visits · pets. |
| 15 | First stage | **3D house + free furniture**, with standing needs at the same time so placement matters. Then build mode, then the played day. |
| 16 | By country | **Everything:** what comes with a home (e.g. German flats without kitchens) · building styles and sizes · shops and catalogues · tenant and owner law. Every fact sourced (`docs/CONTENT_FIDELITY.md`). |

### Stages

1. **3D house and buy mode.** Floor plans from building types; isometric three.js view; free placement on a grid
   with rotation and gamepad support; colours, paper and floors; standing needs replace the single comfort score;
   catalogue grows by era; second-hand and inherited goods.
2. **Build mode.** Walls, doors, windows, kitchens and bathrooms; extensions and lofts; garden; builders as NPC
   projects; landlord permission for renters; planning, co-op and permit rules by country and era; buy land and
   build.
3. **The living home.** Wear and breakdowns per item, mess and cleaning, bills from what is installed, security and
   break-ins, household tastes, children's rooms, pets.
4. **The played day.** Household rotas simulated in bulk; a watched day with hourly needs, offered on big days.

The money side built in round 1 (listings, mortgages, lettings, auctions) stays and is reused: a listing's dwelling
gets a floor plan, and work done in build mode feeds its value.
