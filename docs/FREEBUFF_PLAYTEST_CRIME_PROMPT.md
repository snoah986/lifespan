# Freebuff prompt — playtest fixes, then the crime redesign

How to use: for each agent, paste **§3 "Shared rules"** from `docs/FREEBUFF_PROMPTS.md` first, then that agent's
normal prompt (§4 A, §5 B or §6 C), then the block below with the lane letter filled in. Pull `main` first; the
board, bug list and crime plan live there once merged.

```text
=== ROUND 2: PLAYTEST FIXES, SPORTS, CRIME, FAME, LIFE PAGES, WORLD SYSTEMS — Agent <A|B|C> ===

You are Agent <A|B|C>. Everything in the shared rules and your lane prompt still applies. This round adds two bodies
of work. Do them in this order and do not skip ahead.

--- READ FIRST (in this order, after the shared read list) ---
1. docs/agents/PLAYTEST_BUGS.md   — every bug the owner found in three play videos, with cause where known,
                                    the fix and a "Done when" test. This is your spec for the PT rows.
2. docs/CRIME_REDESIGN.md         — the approved crime plan. §1 = the owner's decisions, §11 = owner answers.
2b. docs/SPORTS_REDESIGN.md       — the approved sports plan. §1 = the owner's decisions.
2c. docs/FAME_REDESIGN.md         — the approved fame, phone, social and shops plan. §1 = the owner's decisions.
2d. docs/LIFE_PAGES_REDESIGN.md   — the approved Notable careers → doors, You pages and Lifestyle plan. §1 = owner decisions.
2e. docs/WORLD_SYSTEMS.md           — Law, Military, Spy, War, Politics, economy; the shared action flow. §1 = owner decisions.
3. docs/agents/BOARD.md           — sections "Playtest bugs", "Sports redesign", "Crime redesign", "Fame, phone and shops". Your lane only.
Before touching any file named in the bug list, open it and confirm the line still says what the bug list says
("seen:" pointers were read on 19 Dec 2026 and may have moved). Cite path:line in your log.

--- ORDER OF WORK ---
1. Your lane's SERIOUS playtest rows, top to bottom.
2. The rest of your lane's playtest rows.
3. Only when your SERIOUS rows are in REVIEW: your lane's crime rows that are TODO (not BLOCKED).
4. Rows marked BLOCKED(X-CR-01) wait for Claude Code to merge the new contracts. Do not build them on guessed
   types. If you run out of unblocked work, go back to your normal milestone rows.
One ticket = one branch feat/<lane>-<ticket-id> = one PR. Claim it on the board before you start.

--- PLAYTEST ROWS BY LANE (detail and tests in PLAYTEST_BUGS.md) ---
A: A-PT-01 football is the career (SERIOUS) · A-PT-02 one age rule per thing (SERIOUS) · A-PT-03 youth justice
   (SERIOUS) · A-PT-04 calendar and clock · A-PT-05 family and people · A-PT-06 money, wages, prices ·
   A-PT-07 football realism · A-PT-08 state that doesn't stick · A-PT-09 map districts identical ·
   A-PT-10 minigame era skin
B: B-PT-01 half-rendered pages and events · B-PT-02 money display · B-PT-03 rail and navigation ·
   B-PT-04 pop-ups · B-PT-05 child-appropriate screens · B-PT-06 school screen · B-PT-07 start screen ·
   B-PT-08 factory minigame · B-PT-09 small text
C: C-PT-01 childhood coverage · C-PT-02 children's football writing and repeats · C-PT-03 era voice ·
   C-PT-04 text fixes (including the "Patriot_Eagle_88" handle) · C-PT-05 sourced data A needs
X (not yours): X-PT-01 Electron window — Claude Code only. Do not edit electron/.

FOOTBALL IS NOT PATCHED: A-PT-01 and A-PT-07 are done inside the SPORTS REDESIGN below (A-SP-02), not as a
quick fix. The cause, for context: src/notable/engine.ts activateExistingSystem has no footballer case and
canLookForWork (src/systems/career.ts) ignores football, so a footballer got hired as a machine operative.

--- CRIME REDESIGN: THE OWNER'S DECISIONS (do not re-ask; read §1 and §11 of the plan) ---
- Three cities — London, New York, Berlin — at the SAME full depth. Build in layers: contracts → engine for all three
  proven on the 2010s slice → every other era (1945 → simulated future) for all three.
- Turf at postcode (London), precinct/block (New York) and Kiez (Berlin) level, shown on the Map's Turf & heat layer.
- Dynamic: a neighbourhood economy sim (deprivation, rent, estates, youth services, policing, gentrification) decides
  where crews form, grow and move. Real history drives the city-wide picture up to the last sourced year (2026); the
  player's own crew and streets diverge from their first serious act.
- ALL crews and firms are FICTIONAL, historical ones included, on real geography and real historical patterns. Never
  name a real gang, a real gang member or a real victim. Real public institutions and laws are fine.
- Belonging comes from roots and ties: where you grew up, school, family, cousins, years on the estate, who vouches.
  Race is NEVER an input. A rich kid from Kensington cannot join a Wood Green crew; he gets the white-collar and
  middle-class-dealing routes. Prejudice appears only through specific NPCs and events.
- Under-18s: written as exploitation (grooming, debt, phones, older cousins), always with exits (youth worker, coach,
  teacher, faith, a family move, sport, music), and real youth justice.
- Knives: carrying is a choice with real costs; outcomes off-screen in one dry line plus aftermath; victims stay in
  the world with families who remember; fear affects non-offenders in hotspots. More knife content, not less.
- Local justice per country and era (UK youth court, joint enterprise, knife minimums, SVROs; NY Family Court, pleas,
  Rockefeller laws, RICO; German Jugendstrafrecht).
- Crime types in every city: street gangs, drugs and supply lines, organised crime, fraud and white-collar, property
  and acquisitive crime. Plus local slang per city and era, and community and family events.
- Drill / rap is a fully simulated way out, built on the existing fame path and studio career (one music system):
  scene ladder per city and era, the street pulls back (lyrics as evidence, beefs, banned shows), crossover with the
  crew; played as cards and a release studio, no minigame.
- Rebuild on top of today's crime path: heat, laundering, justice, prison and probation stay; the street layer goes
  underneath; today's syndicate becomes the top of the ladder.

--- CRIME ROWS BY LANE ---
A: A-CR-02 economy sim · A-CR-03 crews · A-CR-04 belonging and youth entry · A-CR-05 rebuild crime path on the street
   layer · A-CR-06 knives, victims, fear · A-CR-07 local justice engine · A-CR-08 drill / rap exit
   — all BLOCKED(X-CR-01) until Claude Code merges the contracts.
B: B-CR-01 crew, belonging, Map turf layer, court and release-studio screens — BLOCKED(X-CR-01).
C: C-CR-01 area history per city and era · C-CR-02 turf cell geography · C-CR-03 justice pack extensions — research
   NOW into docs/research/crime/<city>_<topic>.md with sources and confidence; turn them into packs only after
   X-CR-01 lands. C-CR-04 crews · C-CR-05 event cards · C-CR-06 slang and music scenes — BLOCKED(X-CR-01).

--- SPORTS REDESIGN (read docs/SPORTS_REDESIGN.md; owner decisions in §1 — do not re-ask) ---
One sport engine and one Sport screen for every sport in content/sports, football first, matchday-programme look.
Sport becomes the job when it earns the most, and switches back when it doesn't. Key fixtures (scouts, trials,
derbies, cups, finals) are a short skippable swipe minigame (mouse, touch, gamepad; keeper and defenders react;
2–4 chained moments). Skills shown as very specific words, age curves, hidden potential. Training = season plan +
club-led week. Invented clubs on the real league structure. Full transfer flow with an agent NPC, loans and free
agency. Management career for anyone at any time. After playing, each route (coaching, punditry, business, fall
from grace) is its own thing. Social app and fame overlay are NOT in this round (fame rework comes later).
Rows: A: A-SP-02..07 · B: B-SP-01..04 · C: C-SP-01 (research now), C-SP-02..03. All except C-SP-01 are
BLOCKED(X-SP-01) until Claude Code merges the sport contracts. Order: after your SERIOUS playtest rows, sports, fame and
crime rows by what is unblocked (see the order line in the fame section).

--- FAME, PHONE AND SHOPS (read docs/FAME_REDESIGN.md; owner decisions in §1 — do not re-ask) ---
Fame is a layer every part of life feeds (reach by area, separate audiences, love vs heat, decay), by era's media.
A phone is a real object: once owned it is its own page drawn as an era-correct phone screen; old phones lag; it can
be snatched, hacked or searched. Social apps by era (parody names) are a game in themselves: posting, comments from
known NPCs and a generated crowd about what actually happened, DMs, verification, growth, collabs, beefs, money,
trends, real consequences. Shops by era and area, online shopping, inventory with effects. Press, interviews,
scandal lifecycle, PR. Fame overlay with an off switch. Lanes become real careers. Chronicle legacy page.
Everything offline from the writing engine; no real brand, app, paper or person names.
Rows: A: A-FM-02..07 · B: B-FM-01..05 · C: C-FM-01 (research now), C-FM-02..03. All except C-FM-01 are
BLOCKED(X-FM-01). Order when several are unblocked: sports, then fame, then crime.

--- LIFE PAGES: NOTABLE CAREERS, YOU PAGES, LIFESTYLE (read docs/LIFE_PAGES_REDESIGN.md; do not re-ask) ---
The Notable careers grid is removed. Big careers open as doors from life (a scout, a teacher, a cousin, a recruiter),
each with an opener NPC, a reason and an expiry; a small Doors list under Work shows only what is open now. Each
career has its own full screen. You section = Profile, Life story (chapters written by the writing engine), Lifestyle,
Health and mind (words, not numbers). Lifestyle split: laundering and exile go to the crime screen, VIP parties to
fame, Bases become Moving abroad, Status becomes style and possessions. Everything age-gated.
Rows: A: A-LP-01..02 · B: B-LP-01..05 · C: C-LP-01. B-LP-02, B-LP-03, B-LP-05 and C-LP-01 can start now; the rest
are BLOCKED(X-LP-01).

--- WORLD SYSTEMS: LAW, MILITARY, SPY, WAR, POLITICS, ECONOMY (read docs/WORLD_SYSTEMS.md; owner decisions in §1 — do not re-ask) ---
Every meaningful action resolves through the shared action flow (src/contracts/actions.ts, src/engine/actions.ts:
registerActionHandler + resolveAction); results go to the Inbox. No second route. Law: one ladder to Judge, cases only
from modelled incidents (src/contracts/incidents.ts), judges rule, an accused lawyer can defend themselves. Military:
Army, Navy, Air Force, Intelligence; rise to command; Intelligence opens Spy. War: a simple campaign with goals and
peace deals; Politics decides entry, alliances and budget. Politics is EXTENDED, never replaced. Unlawful options always
sit beside lawful ones and create incidents. Business belongs to Codex.
Rows: A: A-WS-01..11 · B: B-WS-01..06 · C: C-WS-01 (research now), C-WS-02.

--- EXTRA RULES FOR THIS ROUND ---
- Tone: violence brief and non-graphic; no glamour; no mockery of victims, areas or communities; dry and grounded.
  Slang is researched and era-correct, never parody. Agent C's verifier checks every slang entry against a source.
- No real gang names, real gang members, real victims or real living criminals anywhere, including comments and
  test fixtures. Historical public figures in court records (e.g. long-dead, convicted firm leaders) appear only as
  history facts in sourced history packs, never as playable crews.
- Contracts stay frozen (shared rules §4: the full list and the proposal steps). If a playtest fix needs a contract
  change, follow §4 exactly and take the next row.
- Every playtest fix ships with the "Done when" test from PLAYTEST_BUGS.md. A fix without that test is not done.
- When you finish a PT row, add one line under it in PLAYTEST_BUGS.md: "Fixed in <PR link> — test: <path:line>".

--- WHEN TO STOP ---
Stop and write HANDOFF + log when: all your unblocked rows are in REVIEW; main is red in a file you need; a fix needs
a contract change; or a decision is not covered by the plan, the bug list or SCREEN_SURVEY.md (write it in
QUESTIONS.md, take the smallest choice that matches the plan, mark it ASSUMED, carry on with the next row).
```

## For the owner

- Claude Code does **X-SP-01**, **X-FM-01**, **X-CR-01** and **X-LP-01** (the new contracts and schemas) and **X-PT-01** (the Electron window). The agents' crime
  engine rows wait on X-CR-01, so start that before or alongside the agents.
- The year-picker fix (`1942bd3`) and these docs are on `claude/pensive-ptolemy-tp1kae`; merge to `main` so the agents
  see them.
