# Fame, phone, social and shopping redesign (plan)

Status: **APPROVED PLAN from the owner survey (19 Dec 2026), not built.** Tickets in `docs/agents/BOARD.md`, section
"Fame, phone and shops". Builds on `docs/SPORTS_REDESIGN.md` (sport event stream) and `docs/CRIME_REDESIGN.md`
(drill / rap exit). Everything offline: all posts, comments, headlines and DMs come from the writing engine and real
game events. No AI, no network. Parody names for every app, phone brand, shop and paper.

## 1. Owner decisions

| Topic | Decision |
|-------|----------|
| What fame is | **A layer on everything**, not a path you join. Anyone can become known through anything: sport, music, politics, crime, a viral moment, a scandal, a court case, a lottery win. One fame system every part of life feeds and that changes everything else. |
| Measure | **Reach by area** (street → local → city → national → worldwide); **separate audiences** (football fans, the music scene, tabloid readers, your online following, the industry, the streets — each with its own opinion); **love vs heat** (kept); **fades unless fed** (one-hit fame fades fast, a long career leaves a legacy). |
| Era | **Media of the day**: 1950s–80s papers, radio, TV, tabloids; 2000s blogs and early social; 2010s+ full social apps; then future platforms. Gatekeepers, scandal speed and privacy change by era. |
| Overlay | A **fame frame** that grows with fame (camera flashes at the edges, a tabloid ticker, notification badges, a velvet-rope border at the top); **live reactions** after big moments (comments, headlines, follower counts ticking); **shows heat** (red flashes, paparazzi, angry headlines in a scandal); **can be turned off**. |
| Apps | **Every platform by era**: parody versions of the Myspace-, Facebook-, Twitter-, Instagram- and TikTok-era apps and future ones, each arriving and fading with history. Photo app first in build order, same engine for all. |
| Actions | Post from your life (the game writes the post and photo card; you pick the tone: humble, flex, cryptic, grateful); reply, delete (screenshots last forever), comments off, go dark; DMs (fans, brands, old friends, exes, scammers, rivals → events, romance, trouble); verification and brand deals. |
| Social is a game | **Growth strategy** (niche, posting rhythm, a simulated algorithm that rewards consistency, trends and timing; analytics: reach, saves, follower curve; shadowban risk); **collabs and beefs** with NPC accounts; **making money** by era (brand deals, affiliate codes, subscriptions / fan clubs, merch drops, live gifts — real income that can rival a job); **your own trends** that NPCs copy. |
| Comments | **People you know** in their own voice, remembering history; a **generated crowd** (fans, haters, bots, pundits, journalists) reacting to the actual facts; **pile-ons and trends** (old posts resurface); **real consequences** (brands drop you, a club fines you, a manager benches you, a partner reads the DMs, police take an interest). |
| Phone | **Its own page in the left menu once you own (or are given) a phone that can reach the internet**, shown as **a real phone screen**: era-correct home screen, icons, notifications, lock screen (a flip phone shows texts and a snake-style game; a smartphone has apps). Apps: social, messages, shop, bank, maps, music. Not BitLife-like: its own flow. |
| Phones | **Era devices** (brick → flip → keyboard phone → smartphone → future; parody brands; what a device can do decides which apps work). **Ageing and lag** (battery fades, apps slow, cracked-screen overlay, new apps drop old models — a nudge to upgrade). **Getting one** (buy, contract with a monthly bill and credit check, second-hand, a gift from parents at an age set by class and era, stolen, lost or broken). **Phone as risk** (snatched — moped theft in London — hacked, searched by police, read by a partner, confiscated at school, tracked). |
| Shops | **High-street shops by era** (parody electronics, clothes, jewellers, cars, furniture, markets; prices and stock by era and neighbourhood; they open and close as the area changes — links to the crime plan's neighbourhood economy). **Online shopping** from the internet era (delivery times, scams, returns, buy-now-pay-later debt). **Inventory that matters** (effects on status, comfort, safety and theft risk; items age, wear, can be sold or pawned, inherited as heirlooms — M2). **Status and style** (clothes, watches, cars, jewellery change how NPCs see you, give posts their look, and draw the wrong attention in some areas). |
| Fame's effects | **Perks** (free things, doors opening, bigger fees); **loss of privacy** (paparazzi, recognised locally, family dragged in, an ex sells a story, stalkers — by era); **people change** (old friends drift or want money, new "friends", family envy, trust harder); **pressure on the mind** (stress, mood, vices, impostor syndrome, isolation, the comedown). |
| Lanes | Today's five lanes **become real careers**: music (with the drill / rap scene plan), acting, author / TV, sport (the sports redesign); the online creator becomes the social app. Fame is the layer all of them feed. |
| Press | **Era papers and TV** (parody tabloids, broadsheets, local papers, TV; headlines from your actual events; links to the Evening Courier front page); **interviews as key moments** (press, chat-show couch, podcasts; tone moves love and heat); **scandal lifecycle** (break, peak, response — apologise, deny, lawyer up, ride it out — fade, resurface years later); **PR team** (publicist, crisis manager, lawyers; UK superinjunction era). |
| Legacy | A **legacy page** in the Chronicle: an obituary in your era's press voice, your most famous posts and headlines, how many still remember you, and the effect on descendants (a famous surname opens doors and casts shadows). |

## 2. What exists today

| Piece | File | Fate |
|-------|------|------|
| Fame path: five lanes, works, royalties, contracts, agent, PR, paparazzi, awards, tiers, love vs heat | `src/paths/fame.ts`, `fameBeats.ts`, `powerCards.ts` | Split: the fame **layer** (reach, audiences, love / heat, decay, effects) becomes its own module everyone feeds; lanes move into career modules. Keep what works (royalties, agent, awards). |
| Public life page | `src/ui/PublicLifePanel.tsx` | Becomes the fame view (reach map, audiences, press, scandals) and links to the phone. |
| Desk apps, correspondence | `src/ui/Desk.tsx`, letters | Pre-phone eras keep letters and the Desk; the phone page takes over messages once you own one. |
| Evening Courier | newspaper front page | The press engine's front page. |
| Lifestyle, possessions, garage | `src/ui/LifestylePanel.tsx`, garage in Money & Home | Folded into inventory and shops. |

## 3. Contracts needed (Claude Code, X lane)

- **Fame layer**: reach per area, opinion per audience, love / heat, decay; an event → fame mapping every system uses.
- **Device and app packs**: devices by era (capabilities, ageing), platforms by era (features, monetisation, launch
  and fade years) — sourced history for dates, parody names.
- **Social model**: account, posts, comments, DMs, followers, algorithm state, trends; the comment and caption grammars.
- **Item and shop packs**: item kinds, prices by era (sourced), effects, wear; shop kinds by era and neighbourhood.
- **Press model**: outlets by era and region, headline grammars, scandal lifecycle states.

## 4. Build order

1. X-FM-01 contracts and schemas.
2. Fame layer engine (reach, audiences, love / heat, decay) + the event → fame mapping; existing fame path moved onto it.
3. Phone ownership, devices, ageing; phone page shell (era home screens) + messages.
4. Social engine and the first app (photo era), comments from NPCs and the crowd, consequences.
5. The other platforms by era on the same engine; growth strategy, collabs, beefs, money, trends.
6. Shops, online shopping, inventory, status and style.
7. Press engine, interviews, scandal lifecycle, PR team.
8. Fame overlay (frame, live reactions, heat mood, off switch).
9. Lanes into careers (acting, author / TV; music with the crime plan's drill / rap work; sport via the sports plan).
10. Chronicle legacy page.

## 5. Second survey (owner, 22 Dec 2026): the Fame page

| Topic | Decision |
|-------|----------|
| Before anyone knows you | **A small quiet page**: one line on who knows you and a few ways people get noticed. No zero counters, brand image or beefs. |
| Once known | **A newspaper front page** at the top: the latest real headlines in the media of the day. |
| Tabs | **Press and scandals · Fans and critics · Deals and money.** (The price of fame is felt through events, not a tab.) |
| Order | **After football**, which supplies the first headlines and fans. |
| Social | **Fame links to the social page**, and the social page opens on **a choice of apps** (parody names, whatever exists that year), each with its own following. The player can **apply to be verified** on each. (Owner request, 22 Dec 2026.) |
