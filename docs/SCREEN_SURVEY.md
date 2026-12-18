# LIFESPAN — per-screen survey (owner answers)

Companion to `docs/UI_DESIGN.md` (frame, look, clock, creation). This file records how each
screen *works*, decided question by question. Where the two disagree, UI_DESIGN.md wins
unless an answer here says otherwise.

## Housing

Today: one generic home at the city price; move = pick a street name; rent/mortgage/
remortgage/sell; arrears → eviction/repossession → council flat; buy-to-let portfolio
in the same panel.

1. **Finding a home: listings + map.** A letting/estate agent board in Housing shows
   individual listings (type, beds, street, price, condition/quirks), each with its own
   profile page; listings refresh over time and price by era + neighbourhood. Each has
   "show on map"; Map mode's where-to-live layer opens the listings for any area.
2. **Ways of living (all four added):** living with parents (default start; board, house
   rules, arguments; can move back after a breakup or job loss); flatmates / house share
   (rent a room; flatmates are real people with profiles who can befriend, date, fall out,
   skip rent); homeless / sofa-surfing (below council: friend's sofa, hostel, street; harsh
   health/job effects, with a way back); living with a partner (move in, split costs,
   names on lease/deeds, home split on breakup/divorce).
3. **Home profile page:** condition & upkeep (damp, boiler, breakdowns; pay, chase the
   landlord or let it rot; affects health/happiness) and improvements & resale for owners
   (extensions, kitchen, loft; raise value; builder events). Not chosen: neighbours/street
   panel, home history.
4. **Home vs portfolio: separate pages**, with the option to turn the property portfolio
   into its own dedicated **Path** (landlord / property developer takeover).

## Paths — cross-cutting (from Housing Q4)

- Every path offers **start your own business inside that path** (e.g. a property
  company, a football agency, a law firm), with a **dedicated business page**.
- Businesses **hire real employees**: generated people with profiles (portraits, traits,
  pay, performance, loyalty) who can quit, be fired, be poached or become relationships —
  not a staff-count slider.
5. **Bills: auto-pay + budget page + per-bill choices.** Rent, council tax, energy and
   water pay automatically; a budget page lets you cut back (heating, food, phone, etc.).
   When a bill can't be covered or arrives as a letter, the player chooses: **pay, delay,
   take a loan, or go to a loan shark** — plus further options (see Q6).
   Note: no loans / loan-shark system exists in the code yet (only a passing mention in
   `src/systems/youth.ts`).
6. **More ways to cover a bill:** bank overdraft, credit card, payday lenders (each with
   its own interest, limits and credit-score effect — the legal rungs before a loan shark)
   and asking family/friends (strains the relationship; they may call it in at a bad time).
   Not chosen: pawning, benefits/hardship (council housing benefit already exists).
   **Owner principle: money and debt must actually matter** — not "just a number" like
   BitLife. (See Money section.)
7. **Loan shark is a real person** with a profile: weekly-compounding interest, threats,
   violence, being made to do favours (can pull you into the crime path), and danger to
   family. Not chosen as offered: credit score gating, collector/bailiff/CCJ ladder,
   generic stress spread — owner wants other, more tangible ways (Q8).
8. **Making money felt (chosen):**
   - **Payday & wallet moments:** wages land on a real payday; cash and bank are separate;
     skint days before payday; lending a mate a tenner; losing a wallet; money moves in
     small, felt amounts.
   - **Money decides who you meet:** wealth changes which people, schools, venues and
     opportunities appear; rich circles open some doors, poverty opens others (hustles,
     community, crime contacts); losing money can lose you friends.
   Not chosen: visible-in-world changes, remembered era prices.
9. **Abstract layer: money gates choices** — but simulated, not BitLife's greyed button:
   - **Cheaper versions:** paid choices come in tiers (duty solicitor → cheap lawyer → top
     barrister); money changes outcome quality, not just access.
   - **Who you know beats cash:** contacts can substitute for money (mechanic mate, uncle
     who's a lawyer, a favour owed); decisions check relationships as well as the bank.
   - **Hidden until relevant:** choices you could never afford don't appear, so a poor life
     feels different rather than walled-off; near-affordable ones show what's missing.
   Not chosen: no-money choices showing a payment route.
   More ways for money to matter: see Money Q2.

## School

Today: stages primary → uni (+ adult learning); 3 term actions from a list; report card,
qualifications, clubs/sport/music, cliques, discipline, digs, uni applications, alumni,
youth track (`src/engine/schooling.ts`, `src/ui/SchoolPanel.tsx`).

1. Rejected: the stock loops (timetable week, moments-only, keep 3 actions, sliders) and a
   proposed "stance + calendar + standings" design — **too passive**. School must be
   something you actively play.
2. **Active school play (chosen):**
   - **Lock in or not:** an explicit, ongoing choice to lock in (study hard) or not, which
     drives grades.
   - **Choose clubs** and activities.
   - **Schemes & hustles:** tuck-shop hustle, selling sweets/vapes, house parties, running
     for head boy/girl, starting a band, pranks, settling rivalries.
   - **Sports day** as a big event, with the chance to be **called up for trials** (e.g.
     football academy) — treated as a major life moment (ties into the existing youth
     track / football path).
   Not chosen: walking a school map, free interactions with anyone, lessons as minigames.
3. **Trials play in three parts:** a prep phase (weeks of choices: extra training, diet,
   rest, mentor) → a full-screen cinematic trial scene with choices (scout watching,
   parents on the sideline) → a short skill minigame. Result = stats + prep + choices + skill.
4. **Talent pathways for all (same prep → cinematic → skill structure):** other sports
   (athletics, boxing, cricket/basketball by country, swimming; county/state → national),
   performing arts (drama school auditions, talent shows, agents, child TV/film roles),
   music (band → gigs → label, music scholarships), academic (scholarships, Oxbridge/Ivy
   interviews, olympiads, gifted programmes).
5. **Getting caught (all chosen):** school ladder (detention → isolation → on report →
   suspension → expulsion → PRU/alternative school); parents find out (reaction by their
   personality and class; changes the relationship); police for serious stuff (vapes/drugs,
   injuries, theft → youth caution/record that follows into jobs and the crime path);
   reputation cuts both ways (street rep up with peers, down with staff).
6. **Exams: results day is the moment.** Lock-in effort across the year sets grades; exams
   pass quietly; results day is a full-screen cinematic (envelope, friends, parents'
   reactions, what it unlocks). No exam minigame or revision phase.
7. **What next: crossroads + real applications.** A full-screen crossroads shows every door
   open (from grades, money, talents, contacts; near-misses show what's missing; family and
   friends weigh in), then real applications for the chosen route (UCAS/college/
   apprenticeship/jobs: statements, interviews) with offers and rejections arriving in the
   Feed over weeks.

## Jobs

Today: ~20 careers, job market, armed forces & intelligence, education doors, power plays
(overtime, take credit, cover, push for raise, extra shift), quick gigs, reputation, role
timeline, notable-career minigame sessions (`src/ui/CareerPanel.tsx`,
`src/systems/careerOverview.ts`, `src/data/careers.ts`).

1. **Doing a job:** lock in or coast (drives performance, promotion, sacking, stress/
   burnout); real workplace people with profiles (boss, colleagues, customers; politics,
   work bestie, promotion rival, romance); big cinematic work moments (interview, first
   day, promotion panel, sacked, big mistake, whistleblowing, dramatic quit). Not chosen:
   per-career skill minigames.
2. **Getting a job (all chosen):** listings board of real vacancies at real employers (each
   with a profile; pay, hours, requirements, commute; refresh over time; medium changes by
   era: newspaper → Jobcentre → online); who you know (contacts get you in, skip
   requirements, owe a favour); interview as a cinematic scene (answers, outfit, CV lies;
   stats + choices decide); real rejection (most fail without quals/contacts; replies or
   silence arrive in the Feed over weeks).
3. **Progression (all chosen):** real career ladders (real ranks; promotion needs
   performance, time served, quals, sometimes beating a rival; era pay scales); switching
   and retraining mid-life (night school, courses, start at the bottom, partial carry-over);
   workers' rights and unions (join, strike — tied to world events like the Miners' Strike —
   tribunals, redundancy and payouts); self-employment in your trade, bridging to the
   path-business rule with real employees.
4. **Breadth: +40 new deep careers and +70 new lighter jobs** on top of the existing ~20
   (≈130 total). Deep = full ladder, workplace people, moments; light = 1–2 ranks, generic
   moments. This is the largest content job in the survey so far.

## Relationships

Today: Love tab = dating app (filters, shortlist, like/date/propose), partner page (home,
money, work talk, family plans, strain, counselling, exit), parenting, will editor.
Gaps found: dating app is not era-gated (a 1968 life gets an app); no friends system.

1. **Meeting people (all chosen):** through your life (school, work, flatmates, clubs,
   street, pub, gym); era-correct dating (dances/pubs/friends-of-friends → personal ads →
   chat rooms → apps from the 2010s); going out as play (pick a night out, short scene,
   approach people, chemistry; ties to Activities); friends of friends (networks grow,
   partners bring circles, enemies spread rumours).
2. **Friends system (new; all chosen):** friend groups / crews (school crew, work lot, team,
   uni flat; group vibe and drama; drift apart; reunite at reunions/funerals); hidden
   loyalty that gets tested (back you in a fight, lend money, cover, or betray: grass, steal
   a partner, take your business); doing things together (invite to activities; shared
   moments build the bond, neglect fades it); friends live their own lives off-screen
   (jobs, marriages, kids, prison, death) reported in the Feed, with the choice to step in.
3. **Romance (all chosen):** real stages (talking → dating → official → moving in → engaged
   → married; meeting parents, first holiday, proposal as a cinematic); compatibility and
   clashes (personality, values, goals: kids, money, religion, career; arguments as
   decisions; mismatches build until something breaks); cheating and affairs (either side;
   hidden, caught, forgive or leave; tied to hidden traits); divorce for real (splitting the
   home, custody, child maintenance, lawyers with money tiers, the ex who stays around).
4. **Family (all chosen):** growing up shaped by parents' personalities, marriage and
   money (divorce, step-parents, sibling rivalry, favourite/black sheep); raising kids
   actively (kids have stats and personalities; parenting style shapes them and they
   remember it); ageing parents (care home vs move in, who pays, sibling arguments, death
   and the will); **play as your child** after death (inherit money, home, reputation,
   feuds — a dynasty across generations).

## Health

Today: one health number drifting with age/stress/fitness, era-scaled mortality, random
cause of death (`src/systems/health.ts`). No screen, illnesses, doctors, injuries or mental
health — the thinnest system in the game.

1. **Replace the single number with (all chosen):** real conditions (illness and injury from
   genes, lifestyle, job, age, era; symptoms, treatment, lasting effects); a body you build
   (fitness, weight, diet, sleep, smoking, drinking as habits; shown on the portrait; shape
   stamina, sport chances, later illness); mental health (stress, anxiety, depression,
   burnout, addiction tied to debt, loss, work, trauma; therapy with money tiers,
   medication, friends' support, or not coping); era & country healthcare (NHS waits vs US
   insurance and medical bills; era-correct treatments; private care as a money choice).
2. **On screen (all chosen):** body screen (body diagram; conditions, injuries, habits as
   words with drill-downs; medical record as a profile); symptoms you notice (vague Feed
   signs; see a doctor or ignore; ignoring can mean finding out too late); hospital and
   doctor scenes as cinematics (diagnosis, surgery, A&E, bedside visitors, treatment/risk
   choices); lifestyle choices as ongoing settings like school's lock-in (gym, diet,
   smoking, drinking, sleep) with slow visible effects.

## Money

Today: Business tab (My Businesses, Deals, Stocks, My Bag) and late-game Big plays; no
everyday money page. Housing answers already set: auto-pay + budget, overdraft/card/
payday/family/loan shark, payday & wallet moments, money shapes who you meet, money gates
choices (tiers, contacts, hidden options).

1. **Everyday Money page:** cash, bank & debts (wallet, current account, savings, every
   debt with its weekly cost; words first, drill to statements); budget & bills (income in,
   bills out, what's left, cut-backs with effects shown); payslip view (gross → tax/NI →
   pension → net, era-correct rates, side cash separate). Not chosen: lifetime money chart
   on this page.
2. **More ways money matters (all chosen; closes the open item from Housing):** people ask
   you for money (family, mates, exes, charities, schemes; yes/no shifts relationships;
   more requests the richer you get); money changes how you're treated (waiters, police,
   landlords, judges, schools, dates react to wealth and class in text and outcomes); lose
   it fast, build it slow (bad bets, divorce, lawsuits, addiction, crashes tied to world
   events can wipe out years; savings, insurance, lawyers as real protection); spending
   shows on you (clothes on the portrait, car in the street scene, the watch noticed;
   characters comment).

## Possessions

Today: Lifestyle tab for the rich (status purchases, party circuit, stash & wash, bases,
exile); "buy vehicle" in School. No ordinary possessions.

1. **Owning things (all chosen):** era-correct shop (Walkman → Nokia → iPhone, Escort →
   Tesla, consoles, clothes, furniture; era prices); things do something (car widens
   reachable jobs/homes, phone/computer unlocks dating and job options, tools enable trades,
   console = happiness for time); wear, theft & resale (age, break, stolen, insurance, sell,
   pawn, bailiff seizure, classics appreciate); inventory with profiles (bought when/where,
   condition, value now, memories; heirlooms pass to kids).

## Activities

Today: nightlife/afterparties in Lifestyle for the rich; no general free-time screen.

1. **Free time (all chosen):** nights out as short scenes (pub, club, party, gig, match;
   who you talk to, how much you drink, trouble; ties to meeting people); hobbies you level
   up over years (gym, boxing, music, gaming, cooking, art, cars → talent pathway or side
   income); era-correct holidays and travel (Butlins → package holidays → city breaks; with
   friends/partner/family; links to moving country); vices with real pull (gambling,
   drinking, drugs, smoking; tied to hidden addiction vulnerability, health, money, crime).
   **Owner rule: activities must never feel like BitLife** (one-tap generic activity
   buttons) — each should be specific, varied and consequential.
2. **Anti-BitLife activity design (all chosen):** plans & invites (birthdays, stag dos,
   weddings; organise your own: who, where, when; declining has consequences); things go
   off-script (fights, bumping into an ex, getting scouted, losing your phone, raids,
   meeting a future business partner — rarely the same twice); era & place specific (80s
   raves, 90s Blockbuster, 2000s MSN, Notting Hill Carnival, NYC block parties, becoming a
   regular somewhere); traditions & regulars (Sunday football, Friday curry, yearly
   holiday; missing or ending them is a moment).

## Crime

Today: deep syndicate path (Now brief, scores & ops, crew & turf, supply & opsec, heat &
stash, laundering, factions, leverage, safehouses, getting out) and prison (businesses
inside, release & licence).

1. **Small end and way in (all chosen):** drift in through life (no crime button at first;
   loan-shark favours, mates' offers, school hustles, being skint, your area; small choices
   escalate); petty & opportunist crime (shoplifting, fare dodging, fiddling expenses,
   knock-offs, benefit fraud, drink driving); white-collar crime (embezzlement, insider
   trading, tax evasion, fraud, bribery; tied to Finance, Politics, Founder); being a victim
   (mugged, burgled, scammed, assaulted; report, revenge or move on; affects mental health
   and trust).
2. **Arrest, court, record, prison (all chosen):** arrest & interview as a cinematic (stay
   silent, lie, grass, solicitor with money tiers: duty vs paid); court as a cinematic
   (jury, witnesses who may be your friends, barrister, verdict, sentence; plea bargains
   first); a record that follows you (blocks jobs, visas, renting, travel; spent under real
   era/country rules; background checks catch it); deeper prison life (cellmates with
   profiles, gangs, education, visits, contraband, parole; the outside world moves on).

## Death & legacy

Already approved in UI_DESIGN.md: the Chronicle (full life file, charts, hidden traits
revealed). Relationships Q4: play as your child.

1. **Adds (all chosen):** death as a final cinematic (bedside or alone, last words, how it
   happened; sudden deaths cut to black); funeral and who shows up (who came, spoke, cried;
   will reading sparks family fights); legacy that lasts for heirs (businesses, laws passed,
   history bent, a street named after you, feuds); scores & comparisons (ratings for wealth,
   love, fame, impact; achievements; a family-tree hall comparing lives).

## World — owner's core principles (raised during Relationships Q1)

- **The point of being era-specific is bending history.** Business and politics can change
  the course of events: laws you pass stay and affect the real economy; wars can be
  started and must actually be fought and won or lost.
- **At least 20 more countries at the same depth as London/New York**, so a life can flow
  anywhere.
- **Moving country:** pay for flights and visas, legal immigration routes, and the option
  to **immigrate illegally** (with its own risks and status).
- **Everything works in any country:** careers, fame, paths, business, politics.

Current base (honest scale note): only London and New York exist, with UK/US packs for
history, laws, economics and migration (`content/`, `src/world/migration.ts` — legal
routes only: student, work, family, exceptional ability). Each new country needs its own
history timeline, economics series, laws, office holders, migration rules, neighbourhoods,
names and careers. 20 countries at London depth is many times the content that exists today.

1. **Country order: big economies first** — Germany, France, Japan, China, Canada,
   Australia, Italy, Spain, Brazil, India, then 10 more. Each must pass
   `docs/COUNTRY_DEPTH_BENCHMARK.md` before the next starts, built under
   `docs/CONTENT_FIDELITY.md`.
