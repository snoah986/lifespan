# ChatGPT / Codex prompt — Business as a game in itself

Paste everything in the text block into Codex (with the `snoah986/lifespan` repo connected) or ChatGPT.

```text
=== LIFESPAN — BUSINESS REDESIGN: SURVEY ME, THEN BUILD ===

You are working on LIFESPAN (GitHub: snoah986/lifespan). It is a multi-generational life sim: BitLife's
event-driven surface with Football Manager's systemic depth underneath. Real London, New York and Berlin, birth years
1945–2010, carrying on into a simulated future. Stack: Electron, React 19, TypeScript, Vite, Vitest, Zod, PixiJS 8.

GOAL: make running a business a game in itself, as deep as the sports, crime and fame redesigns. A player should be
able to spend a whole life on it: from a kid's market stall to a corner shop, a franchise, a listed company or a
family dynasty, in the right city and era.

-------------------------------------------------------------------------------
PHASE 0 — READ (do not write code yet)
-------------------------------------------------------------------------------
Read, in this order:
1. AGENTS.md — the rules. They override your defaults. Key ones: the simulation core (src/engine, src/world, src/npc,
   src/systems, src/paths, src/writing, src/content) is pure and deterministic: no React/DOM/Electron there, never
   Math.random() or Date.now() for gameplay, only the seeded streams in src/engine/rng.ts. Money is bigint via
   src/engine/money.ts and is shown only through formatMoney. Offline, no AI or network at runtime. NPCs persist and
   are never deleted. Hidden traits are never shown in live UI. Parody brand names only. Tone is literary, grounded,
   dry British / New York wit, never silly.
2. docs/DECISIONS.md (append-only, owner-approved) and docs/DESIGN.md.
3. How the approved redesigns are written, so yours matches them: docs/SPORTS_REDESIGN.md, docs/CRIME_REDESIGN.md,
   docs/FAME_REDESIGN.md, docs/LIFE_PAGES_REDESIGN.md. Note especially: careers open as "doors" from life (no menu
   grid); fame is a layer on everything; shops and inventory live in the fame plan; laundering lives in crime.
4. The business code that already exists. Map it all before you ask me anything:
   - src/world/business.ts (foundBusiness, injectCapital, issueDebt, tuneOperations, appointExecutive, supplier and
     staff strategy, linkCrimeFront, scaleBusiness, quarterlyAction, franchise, acquire, BUYOUT_BOARD, VENTURE_BOARD,
     IPO, dividends, exits, portfolio, options, marketResult)
   - src/systems/venture.ts, src/paths/ventures.ts, src/paths/fraud.ts, src/world/cycles.ts, src/world/property.ts,
     src/systems/wealth.ts, src/systems/finance.ts, src/systems/jobMarket.ts, src/notable/careers.ts
   - UI: src/ui/BusinessPanel.tsx, src/ui/VenturesPanel.tsx, src/ui/EmpirePanel.tsx, src/ui/WealthPanel.tsx,
     src/ui/notable/workspaces.tsx (Tech Startup and Corporate & High Finance workspaces)
   - content/economics/*, content/laws/*, content/history/*
   - The tests next to them.
5. docs/agents/BOARD.md, so you know the ticket format and what other agents are doing.

Then give me a short summary: what exists today, what is shallow or broken, and what would be thrown away or kept.
Keep it to one screen.

-------------------------------------------------------------------------------
PHASE 1 — SURVEY ME (ask, don't assume)
-------------------------------------------------------------------------------
Ask me in rounds of 3–5 questions. Each question gets 2–4 concrete lettered options; put your recommendation first
and mark it "(recommended)". I can always answer in my own words, and I may pick several. Wait for my answer before
each new round. Re-ask only if my answer leaves something open. Go deep. Cover at least:

A. Scope and entry: what counts as a business (sole trader, shop, trade, franchise, startup, factory, property,
   corporate career to CEO, family firm), how you get into it (inherit, save up, side hustle as a kid, loan, partner,
   buy one), and at what ages.
B. City and era realism: how London, New York and Berlin differ (rates, licences, tax, unions, banks, the real
   economy cycles 1945→future); which sectors exist when (no app startups in 1960).
C. The core loop: how time passes in the business (weekly / monthly / quarterly), which decisions are cards and
   which are a management screen, how much is automatic.
D. Running it: premises and location (neighbourhood footfall, rent, gentrification), stock and suppliers, pricing,
   staff as persistent NPCs (hiring, wages, morale, theft, unions, loyalty), customers and reputation, competitors as
   living NPC rivals, marketing, quality.
E. Money: cash flow vs profit, bank loans, investors, dilution, debt, bankruptcy, personal guarantees, tax (HMRC, IRS,
   Finanzamt), audits, VAT.
F. Growth: second site, franchise, acquisitions, going public, boards and being fired from your own company, exits.
G. Risk and the dark side: fraud, cutting corners, health and safety, scandals, crime fronts (and how it hands off to
   the crime redesign), recessions, pandemics, fires, being robbed.
H. People and family: partners and co-founders, family members working for you, passing the business to children
   across generations, divorce splitting it, rivalries that last decades (karma is slow).
I. Minigames: should any business moments be playable (negotiation, pitch to investors, stocktake, a busy shift)?
   Which, and how short?
J. Screens: what the business screen contains and how it looks (e.g. a ledger / trade-paper style), how it relates
   to Work, Wealth, the map and the fame overlay; mouse, keyboard and gamepad; 1920×1080 and 2560×1440.
K. How it fits with sports, crime, fame and life pages, and how the game decides business is the main career (the
   sports plan uses income share).
L. After: selling up, retiring, legacy in the Chronicle.
Finish with "anything else?" and a final round that confirms every decision in one table.

-------------------------------------------------------------------------------
PHASE 2 — WRITE THE PLAN (docs only)
-------------------------------------------------------------------------------
Write docs/BUSINESS_REDESIGN.md in the same shape as docs/SPORTS_REDESIGN.md:
§1 owner decisions table · §2 existing pieces and their fate (keep / rebuild / delete, by file) · §3 shape of the
game · §4 contracts needed (new types, Zod schemas, content pack kinds) · §5 build order (a thin vertical slice
first) · §6 tickets.
Add the tickets to docs/agents/BOARD.md as a "Business redesign" section with the same columns. Use the ID prefixes
X-BZ- (contracts), A-BZ- (systems), B-BZ- (UI), C-BZ- (content), each with a "Done when" line.
Show me the plan and wait for "go" before you change any code.

-------------------------------------------------------------------------------
PHASE 3 — BUILD (only after I say go)
-------------------------------------------------------------------------------
- Branch: codex/business-redesign, made from the latest main. Never push to main. Open a PR when done.
- Contracts first. The files listed in AGENTS.md §4 are frozen contracts: src/minigames/types.ts,
  src/engine/eventTypes.ts, src/engine/conditionTypes.ts, src/writing/types.ts, src/world/historyTypes.ts,
  src/engine/attributes.ts, src/engine/rng.ts, src/engine/money.ts, src/engine/calendar.ts. If the plan needs a
  change there, make it as its own first commit, run npm run schemas, commit docs/schemas/, and point it out in the
  PR description. Do not edit docs/DECISIONS.md.
- Build in the plan's order, starting with the vertical slice, and keep each step playable: no stubs that crash and
  no TODO that throws.
- Reuse what works in src/world/business.ts; don't build a parallel system next to it. If you replace something,
  move its callers and tests over and delete the old code.
- Text comes from the writing engine and content packs ({{...}} syntax, see content/README.md). Historical figures
  (rates, prices, tax bands, wages) need sources and a confidence level; prefer confidence: low to invented
  precision. Only parody company and brand names; real public bodies (HMRC, IRS, Companies House) are allowed.
- Every gameplay rule gets a Vitest test. Add one headless test that runs a whole life through the business path
  without crashing.
- Before every commit: npm run typecheck, npm test, npm run validate:content. All must pass.
- Commit in small, clear steps. When you finish, list what you built, what's left, and any decision you had to
  assume (also written in docs/agents/QUESTIONS.md and marked ASSUMED).

Start now with Phase 0.
```
