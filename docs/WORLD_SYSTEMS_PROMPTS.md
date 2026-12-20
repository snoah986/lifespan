# World systems — prompts for the three AIs

Law, Military, Spy, War, Politics extensions, economy and Business, all through one shared action flow.

**Order:** 1 Codex (save the business work) → 2 Claude Code (shared action flow, economy contract, plans, tickets)
→ merge to main → 3 Freebuff A, B, C (build). Codex can carry on with Business once step 2 is on main.

---

## 1. ChatGPT / Codex — save and finish Business

Paste into Codex on your PC (it has the local worktree).

```text
=== LIFESPAN — BUSINESS: SAVE YOUR WORK, THEN BUILD ON THE SHARED ACTION FLOW ===

Repo: snoah986/lifespan. Your work: C:\Users\Admin\.codex\worktrees\codex-business-redesign\lifespan on branch
codex/business-redesign. It has an UNCOMMITTED business-location slice. Nobody else can see it until you push it.

STEP 1 — SAVE (do this first, nothing else)
1. In that worktree run: git status, git worktree list, git branch -a, git log --oneline -15.
2. Do not reset, stash-drop, checkout over or clean anything. Do not touch C:\Users\Admin\lifespan (other agents use it).
3. Run npm run typecheck, npm test, npm run validate:content. If red, fix only what your slice broke.
   If you can't get green quickly, commit anyway with "WIP:" at the start of the message.
4. Commit everything in your slice and push: git push -u origin codex/business-redesign
5. Tell me the commit id and what the slice does, in plain words. Then STOP and wait.

STEP 2 — WAIT FOR THE SHARED ACTION FLOW
Claude Code is adding a shared action flow contract (every action resolves through one route; results go to the
Inbox) and docs/WORLD_SYSTEMS.md. When I say "go", run: git fetch origin && git merge origin/main into your branch.
Read AGENTS.md, docs/WORLD_SYSTEMS.md, docs/CODEX_BUSINESS_PROMPT.md and docs/BUSINESS_REDESIGN.md (if you wrote it).

STEP 3 — BUILD BUSINESS ON IT (only after "go")
Move every business action onto the shared action flow: player choices, story cards, NPC decisions (rivals,
staff, investors, notable people) and the automatic monthly tick all resolve through it; results land in the Inbox.
Follow these owner decisions for Business (settled, never re-ask):
- The economy starts from historical conditions and changes through modelled activity, tracked by city and sector
  (use Claude's economy contract); the player's own businesses are tracked in detail.
- Different business types have different play flows. Routine months run automatically; important choices appear
  only when needed. Becoming a global giant is rare and takes several hard-won steps.
- Owners can pitch deals to specific athletes, musicians, creators and other notable NPCs, and receive offers from
  them. Deal cards give a few plain choices: product, duration, cash vs reach, risk.
- Plain wording a 15+ player understands.

RULES (AGENTS.md overrides your defaults)
- Pure deterministic core (src/engine, src/world, src/npc, src/systems, src/paths, src/writing, src/content):
  no React/DOM/Electron, never Math.random()/Date.now(); seeded streams from src/engine/rng.ts only.
- Money is bigint via src/engine/money.ts, displayed only through formatMoney. Offline, no AI at runtime.
- Frozen contracts (AGENTS.md §4, incl. money.ts, eventTypes.ts, conditionTypes.ts, rng.ts, calendar.ts,
  attributes.ts, src/contracts/*, docs/schemas/*): do not edit. Need a change? Write it in docs/agents/PROPOSALS.md.
- Keep src/minigames/ untouched; use only registered minigames through the existing bridge.
- Before UI changes check docs/agents/BOARD.md. If a Freebuff agent owns or is editing a UI file, build and test the
  systems API, then write a precise UI handoff in docs/agents/HANDOFF.md instead of editing that file.
- Parody brand names only. Every rule gets a Vitest test. Before each commit: typecheck, test, validate:content.
- Never push to main. Push codex/business-redesign; the owner merges.
```

---

## 2. Claude Code — shared action flow, economy contract, plans

Paste into a Claude Code session on snoah986/lifespan.

```text
=== LIFESPAN — WORLD SYSTEMS: FOUNDATION AND PLANS (lane X) ===

You are lane X (contracts, cross-system design, merging). Read AGENTS.md, docs/DECISIONS.md, docs/DESIGN.md,
docs/FREEBUFF_PROMPTS.md §3, docs/agents/BOARD.md, and the approved plans: docs/SPORTS_REDESIGN.md,
docs/CRIME_REDESIGN.md, docs/FAME_REDESIGN.md, docs/LIFE_PAGES_REDESIGN.md, docs/CODEX_BUSINESS_PROMPT.md.
Fetch codex/business-redesign if it exists and read it (do not edit it).

The owner approves these contract changes now (record that in the PR description, not in DECISIONS.md unless the
owner says so):

OWNER DECISIONS (settled — never ask these again; use sensible defaults for small details, ask only if truly blocked)
- Player-facing wording is plain, direct and understandable to a 15+ player.
- Law, Military, War, Intelligence/Spy, Politics and Business are distinct playable systems connected to the same world.
- Politics already exists: EXTEND its country-specific offices, campaigns, elections, bills, defence orders, coups and
  war powers. Never build a second Politics system.
- Law is one career ladder: trainee lawyer → senior roles → Judge. Lawyers do defence and prosecution work on the way.
  Judges make actual rulings.
- Court cases come from incidents that happened in the simulation. Background cases only when generated from a modelled
  incident, never unrelated filler.
- If the player is accused while working as a lawyer, they choose: defend themselves or hire another lawyer.
- Military is its own game: Army, Navy, Air Force, Intelligence. Start as a service member, rise into command.
  Intelligence also opens its own Spy game.
- Spy missions connect to active wars, historical events and the countries causing the most tension. Mix real
  historical settings with fictional operations shaped by the save's timeline.
- War is a separate, simplified strategy campaign (grand-strategy inspired, original). Politics decides entering a war,
  alliances and overall budget; military commanders plan and lead campaigns.
- Historical wars may happen, be prevented or change because of player decisions; new wars may occur in a changed
  timeline. Wars have clear goals and can end in peace deals before total defeat.
- Optional unlawful actions, including war crimes, always have a lawful alternative. Unlawful actions can create
  evidence, investigations, court cases, diplomatic fallout and sanctions.
- Create-your-own-party is supported, including fascist parties. Power through elections or a coup. An authoritarian
  ruler gains broad control but can be overthrown through visible pressures and some unpredictable risk.
- The economy starts from historical conditions and changes through modelled activity. Tracked by city and sector; the
  player's own businesses in detail.
- Businesses have different play flows. Routine months mostly run automatically; important choices appear when needed.
  Becoming a global giant is rare and takes several hard-won steps.
- Business owners can pitch deals to specific athletes, musicians, creators and other notable people, and receive
  offers from them. Deal cards offer a few plain choices: product, duration, cash vs reach, risk.
- Every meaningful action — player choices, story-card choices, NPC decisions and automatic monthly changes — resolves
  through ONE shared action flow. "Inbox" means the internal destination for an action's result.

DELIVER, in this order, on your claude/* branch:

1. SURVEY THE CODE (no edits): politics (src/paths/politics.ts, politicsOffices.ts, powerCards.ts), service/military
   (src/systems/service.ts, src/paths/paths.ts), law (src/systems/law.ts, notable law track, content/justice/*),
   crime/justice, business (src/world/business.ts, src/world/cycles.ts), the event engine and the Desk/Inbox.
   List what each already does and where actions resolve today (how many separate routes exist).

2. SHARED ACTION FLOW CONTRACT (src/contracts/actions.ts + Zod + npm run schemas)
   - Action: id, actor (player | npc id | system), kind, system (law | military | war | spy | politics | business |
     crime | sport | fame | life), inputs, the day it resolves, and its RNG stream.
   - Resolution: outcomes, effects (reuse eventTypes effects), consequences (evidence, investigations, cases,
     diplomatic fallout, sanctions), follow-up actions, and an Inbox entry (the internal destination for results:
     player-visible text from the writing engine, plus links to the people and places involved).
   - One resolver in src/engine/ that every system calls; story-card choices and the monthly tick route through it.
   - Migrate one existing route end to end (e.g. politics bills or business quarterly actions) as the reference, with
     tests. Leave the rest as tickets.

3. ECONOMY CONTRACT: city × sector economy state starting from historical series (content/economics/*), changed by
   modelled activity (businesses, wars, sanctions, policy). Connect to the crime plan's neighbourhood economy.

4. INCIDENT → CASE CONTRACT: an incident record (who, what, where, when, evidence) that crime, war crimes, business
   fraud and ordinary life all produce, and that Law turns into cases.

5. PLAN: docs/WORLD_SYSTEMS.md in the same shape as SPORTS_REDESIGN.md: §1 the owner decisions above, §2 existing
   pieces and their fate by file, §3 Law, §4 Military, §5 Spy, §6 War, §7 Politics extensions (own party incl.
   fascist parties, elections or coup, authoritarian rule and overthrow), §8 Economy and Business hand-off to Codex,
   §9 how they connect (one world, one action flow, one Inbox), §10 tone rules (war, war crimes and extremist parties
   modelled honestly, brief, non-graphic, never glamorised; every unlawful choice has a lawful alternative),
   §11 build order (vertical slice first), §12 tickets.

6. TICKETS in docs/agents/BOARD.md: X-WS-*, A-WS-* (systems), B-WS-* (UI), C-WS-* (content: sourced war, office,
   military rank and court histories; parody names; grammars). Each with a "Done when" test. Mark build rows
   BLOCKED(X-WS-..) until the contracts are on main.

7. Add a "WORLD SYSTEMS" section to docs/FREEBUFF_PLAYTEST_CRIME_PROMPT.md like the other redesigns.

Checks before every commit: npm run typecheck, npm test, npm run validate:content, npm run schemas (contracts
changed). Push your claude/* branch. Ask the owner before pushing to main. No PR unless asked.
```

---

## 3. Freebuff — build (after step 2 is on main)

Paste ONE block per agent, after the shared rules (docs/FREEBUFF_PROMPTS.md §3) and that agent's lane prompt.

### Agent A — Systems

```text
=== WORLD SYSTEMS — Agent A (Systems) ===
Pull main. Work in your own git worktree on feat/a-ws-<row> (other agents share the checkout).
Read: AGENTS.md, docs/WORLD_SYSTEMS.md (owner decisions in §1 — never re-ask), src/contracts/actions.ts,
docs/agents/BOARD.md. Your rows: A-WS-*.
Every action you build resolves through the shared action flow and writes its result to the Inbox. No second route.
Order: the vertical slice rows first, then Law → Military → Spy → War → Politics extensions.
- Law: one ladder, trainee → senior → Judge; defence and prosecution work; judges rule; cases only from modelled
  incidents; an accused lawyer chooses to defend themselves or hire someone.
- Military: Army, Navy, Air Force, Intelligence; enlist and rise to command; Intelligence opens the Spy game.
- Spy: missions tied to active wars, historical events and the highest-tension countries; real settings plus
  fictional operations shaped by the timeline.
- War: simplified strategy campaign; Politics decides entry, alliances and budget; commanders plan campaigns; clear
  goals; peace deals before total defeat; history can change and new wars can start.
- Politics: EXTEND the existing system (offices, campaigns, elections, bills, defence orders, coups, war powers);
  own party incl. fascist; elections or coup; authoritarian control with visible pressures and some random risk.
- Unlawful options (incl. war crimes) always sit beside a lawful one and create incidents → evidence, investigations,
  cases, diplomatic fallout, sanctions.
Keep src/minigames/ untouched; use registered minigames through the bridge only. Never edit frozen contracts
(propose in PROPOSALS.md). Tests for every rule; a headless test per system that runs a whole life without crashing.
Before each commit: typecheck, test, validate:content. PR per row, set it to REVIEW, next row.
```

### Agent B — Experience (UI)

```text
=== WORLD SYSTEMS — Agent B (Experience / UI) ===
Pull main. Work in your own git worktree on feat/b-ws-<row>.
Read: AGENTS.md, docs/WORLD_SYSTEMS.md (§1 owner decisions — never re-ask), docs/LIFE_PAGES_REDESIGN.md (careers
open as doors, each with its own full screen), docs/agents/BOARD.md. Your rows: B-WS-*.
Build the screens: Law (cases, courtroom rulings as a judge, defend-yourself choice), Military (branch, rank,
postings, command), Spy (mission board, briefings), War (simple campaign map, goals, peace deals), Politics additions
(found a party, coup, ruling and the pressures against you), and the Inbox showing every action result.
Plain words a 15+ player understands; words before numbers; never show hidden traits. War and violence brief and
non-graphic. Mouse, keyboard and gamepad; 1920×1080 and 2560×1440. Only call the systems APIs Agent A built; if one is
missing, write the gap in HANDOFF.md instead of adding engine code. Don't edit a file another agent is working on.
Keep src/minigames/ untouched. Before each commit: typecheck, test, validate:content. PR per row → REVIEW.
```

### Agent C — Content

```text
=== WORLD SYSTEMS — Agent C (Content, researcher + verifier) ===
Pull main. Work in your own git worktree on content/c-ws-<row>.
Read: AGENTS.md §5, docs/WORLD_SYSTEMS.md (§1 owner decisions — never re-ask), docs/agents/BOARD.md. Rows: C-WS-*.
Research (sourced, with confidence levels; prefer low to invented precision): wars 1945→2026 and their goals and
endings; UK, US and German military ranks and branches by era; court and judicial ranks; offices and election rules
by country; Cold War and later intelligence history; sanctions history.
Write: parody names (parties, firms, agencies' fictional units, operations), grammars for case files, rulings,
briefings, war reports, peace terms, campaign speeches, Inbox results. Plain wording for a 15+ player. No real living
people as characters; real public institutions allowed; extremist parties fictional and never glamorised; war crimes
described briefly and non-graphically. Run validate:content before each commit. PR per row → REVIEW.
```
