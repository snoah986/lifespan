# Business as a game (plan, not built yet)

Asked for by the owner: every kind of business plays differently, you choose who does which job and what stock to use, and
profit visibly goes up or down because of it.

## What is wrong today (`src/world/business.ts`, `operatingFlow`)

- Takings are sites × a number for the trade. **Staff add nothing to them**: a shop with nobody in it earns the same.
- Raising the margin raises takings in a straight line. No customer ever leaves over a price.
- All eight trades share one form; only a multiplier differs. The staff are a number, not people.
- The four franchises (coffee, convenience, gym, parcels) differ only by fee and royalty. There is no fast food.

## The shape of every business

1. **A floor plan of jobs.** Each trade has 3–6 named posts. You fill them with real people (saved NPCs with visible
   skills, a wage and a temper), including friends, family and people you have sacked before. Wrong person, wrong post: it shows.
2. **What goes in.** Two or three choices of stock, supplier or equipment, each with a price, a quality and a risk.
3. **What you charge.** Customers come or go depending on price, quality, the area and a rival nearby.
4. **The month in one line of cause.** "Took £9,400. Lost about £1,100 because the queue was too long: one person on the till."
   Every pound up or down is traced to a choice, a person or something in the world.
5. **Something happens.** One decision card when there is a reason: an inspector, a walk-out, a rival opening opposite.

Takings = the smaller of *customers who want to come* and *customers the staff can serve*, × price. That one rule makes
hiring, stock and price all matter at once.

## What each trade asks of you

| Trade | Posts | The choice that makes it different | How it goes wrong |
|---|---|---|---|
| Fast food franchise | Till, grill, prep, shift manager, cleaner | Approved or cheap meat; menu size against speed; the royalty and the brand's rules | Queues, food poisoning, the brand taking its sign back |
| Café or pub | Kitchen, bar, floor | Regulars or passing trade; opening hours | A chef who leaves with the recipes |
| Shop | Till, floor, buyer | What to stock and how much: too much is wasted, too little is an empty shelf | Dead stock, theft, a supermarket opening |
| Gym | Trainers, desk, cleaner | Memberships sold against room to train | Everybody joins in January and leaves in March |
| Parcels and haulage | Drivers, sorter, dispatcher | Which contracts and routes, how old the vans are | A crash, a lost contract, fuel prices |
| Media | Presenter or editor, producer, sales | What to make, and which advertisers to keep happy | A libel letter, a star who walks |
| Software | Builders, designer, sales | Ship now or fix it; how long the money lasts | Outages, running out of cash |
| Finance | Advisers, compliance, sales | How much risk to take with other people's money | A crash, the regulator |
| Property | Agent, repairs | Which building, who to let to, repair or wait | Empty flats, a tenant's claim |

## Growing

One site is run by hand. A second needs a manager you have picked and trust; their skill and honesty then run it. Chains
are managed through those people, so growing changes the game rather than multiplying it.

## Links to the rest of the life

Wages and the lowest-wage, drink and rent laws; strikes and unions; people from your past asking for work; crime fronts;
injury and food claims through Claims & courts; the newspaper; heirs taking over.

## Order

1. Customers, posts, stock and price in the shared sums, with old saves given sensible staff.
2. Fast food franchise, complete, looked at on screen and played through before copying anything.
3. Café/pub and shop. 4. Gym and parcels. 5. Media, software, finance, property. 6. Managers and chains.

## It is finished when

- In simulated play, good choices beat careless ones in every trade, and no single choice is always best.
- No business can be made to print money, and a careless one can fail.
- Every trade is told apart with its name covered up. Old saves load with their firms intact.
