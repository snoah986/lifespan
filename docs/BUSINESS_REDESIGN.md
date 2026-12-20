# Business Redesign — Draft for Owner Review

**Status:** Owner approved for implementation. Systems work is proceeding on `codex/business-redesign`; UI work remains in Freebuff’s separate lane.

## 1. Owner decisions

| Topic | Decision |
|---|---|
| Play feel | Easy to run at small scale; routine weeks resolve automatically, with a few important choices and optional detail. |
| Business types | Sole traders, local shops and trades, franchises, start-ups, property businesses, and larger companies. Each type has its own steps and screens, in plain language. |
| First playable flow | A local shop or trade business. |
| Age and entry | Supervised small hustles from 16; full ownership from 18. Entry routes: save, borrow, partner, inherit, or buy. |
| Place and era | London and New York from 1945 onward. The player chooses a map location; the neighbourhood shapes customers, rent, and growth. |
| Type changes | Businesses may grow into another type, such as a shop becoming a chain or a start-up going public. |
| Page layout | Business keeps My Businesses and Deals. Stocks and My Bag move to Money. |
| Business overview | Show monthly result, company cash, risk, debt, staff, value, and reputation together in a compact summary. Put less-used controls under “More controls.” |
| Main action | Replace the three quick-action buttons with one “Choose an action” control. |
| Time and control | Monthly business updates; players may act between them. Normal weeks run automatically. |
| People | Small firms show simple staff information; larger firms add named managers and more staff choices. Named partners and family may help run a business. |
| Money and failure | Keep cash, monthly money in/out, debt, and warnings easy to read. Losses trigger warnings but never close a company without the player choosing to sell or close it. |
| Growth | Show expansion cost and likely result first. Most firms remain local; global scale is rare and requires several hard-won steps. |
| Notable deals | Offer deals with fitting athletes, musicians, actors, and creators. Show cost, likely reach, duration, and one clear risk. |
| Playable moments | Short optional games for a busy shift, deal, or major pitch; otherwise use capped auto-resolve. |
| Crossovers and legacy | Fame, sports, politics, and optional crime links can affect business. Marriage, divorce, and inheritance may change ownership. Businesses can be sold, passed to family, or run by a manager. |
| Main career | Count business as a main career when the player works in it or relies on its income, while allowing the player to choose that title manually too. |
| Language | Explain rules in everyday words while keeping the deeper simulation underneath. |

## 2. Existing pieces and their fate

| File / module | What exists | Fate |
|---|---|---|
| `src/world/business.ts` | Company founding, capital, debt, operations, executives, supplier and staff strategies, crime fronts, expansion, franchises, acquisitions, IPOs, dividends, shares, options, market assets, and monthly company/market ticks. | **Keep and extend.** It is the canonical company and public-market simulation; do not build another company ledger beside it. |
| `src/engine/state.ts` | `BusinessCompany`, `BusinessExecutive`, `BusinessLedger`, `PortfolioPosition`, `MarketAsset`, `OptionContract`, and separate `VentureState` and property state. | **Keep and extend carefully.** Add only state required by the chosen flows, with load migration and legacy-save tests. Keep the frozen contracts in `AGENTS.md` unchanged unless the owner approves a proposal. |
| `src/engine/events.ts`, `src/engine/eventTypes.ts` | Existing event effects can start businesses; event contracts are frozen. | **Keep.** Reuse supported event effects and card flow; do not add a parallel event interface. |
| `src/engine/game.ts` | Monthly loop calls `tickBusinesses`, `ventureMonthly`, property and finance ticks. | **Keep and consolidate deliberately.** Avoid double-ticking after any start-up migration. |
| `src/engine/annals.ts` | Business equity, portfolio value, and household net worth are combined for legacy snapshots. | **Keep and update with tests** if ownership or value accounting changes. |
| `src/engine/bridges.ts` | Existing `market_terminal` sessions cover trades, board meetings, IPOs, buyouts, and venture pitches; results update world state. | **Keep.** Reuse registered minigame IDs and auto-resolve fallback. Do not edit `src/minigames/` in this plan. |
| `src/systems/venture.ts` | Separate start-up lifecycle: idea, prototype, launch, growth, funding rounds, dilution, board control, IPO, buyout, and monthly growth. | **Keep the mechanics, rebuild the ownership seam.** Move or adapt start-ups into the canonical company ledger only after a migration and caller audit; prevent two independent active-company models. |
| `src/paths/ventures.ts`, `src/paths/fraud.ts` | Shared high-stakes crime bookkeeping and white-collar schemes. | **Keep in Crime.** Remove the fraud management surface from Business if the Crime page owns it; retain a contextual link for eligible business fronts. |
| `src/paths/syndicate.ts` | Bankrolled crime enterprise. | **Keep in Crime.** Business may link eligible cash-heavy companies as fronts, but syndicate control remains in its own path. |
| `src/world/property.ts` | Personal rental-property holdings, mortgages, monthly rent, maintenance, manager, and net worth. | **Keep for household property.** Connect property businesses through the company ledger; do not merge personal homes and operating companies into one object. |
| `src/systems/finance.ts`, `src/systems/wealth.ts` | Household budget, loans, home finance, and separate large-fortune positions. | **Keep their domain rules.** Move public investing and portfolio views to Money; plan a tested shared net-worth view instead of duplicate totals. |
| `src/world/cycles.ts`, economy/law packs | Macro cycle and policy effects already influence company and market ticks. | **Keep and connect.** Use dated, sourced content where more city/era variation is needed; do not hard-code historical rates. |
| `src/notable/careers.ts`, `src/ui/notable/workspaces.tsx` | Founder and finance career doors/workspaces, including a separate founder track. | **Keep as career entry points.** Reuse or bridge into the company flow rather than making a second business dashboard. |
| `src/ui/BusinessPanel.tsx` | Four tabs, company controls, deals, stocks, portfolio, options, big plays, and fraud group. | **Rebuild the page flow.** Keep business operations and Deals here; move Stocks/My Bag and applicable wealth portfolio controls to Money; remove business-facing fraud controls while preserving Crime access. |
| `src/ui/VenturesPanel.tsx`, `src/ui/EmpirePanel.tsx`, `src/ui/WealthPanel.tsx` | Crime venture controls, separate start-up/studio/service panels, and large investments. | **Keep the systems; simplify ownership of screens.** Avoid duplicating start-up actions between founder career, Business, Empire, and Deals. |
| Tests: `src/world/business.test.ts`, `src/systems/finance.test.ts`, `src/world/property.test.ts`, `src/paths/ventures.test.ts`, `src/engine/bridges.test.ts`, `src/engine/saveMigration.test.ts`, `src/systems/notableCareers.test.ts` | Cover company ledger, trading/options, loans, property, fraud/syndicates, bridge results, save compatibility, and founder career entry. | **Keep and extend.** Add focused tests beside each changed system and a headless full-life business-path test. |

The latest `main` now includes `SPORTS_REDESIGN.md`, `CRIME_REDESIGN.md`, `FAME_REDESIGN.md`, and `LIFE_PAGES_REDESIGN.md`. Their owner decisions were checked against this plan; their systems remain separate sources of truth, and this plan only describes the business touchpoints.

## 3. Shape of the game

### Easy to play at every size

- A business card gives the plain-language essentials: what it does, where it is, monthly money in/out, company cash, debt, risk, staff, value, and reputation.
- Routine months run on their own. The player sees a short warning or event when a meaningful decision is due, and can open “More controls” at any time.
- One “Choose an action” control opens a short, type-aware list. Each choice previews cost, likely change, and the main risk before it is taken.
- Losses do not silently close a company. Cash shortfalls create a warning and clear choices to inject money, borrow, change the plan, sell, or close.

### Distinct business flows

| Type | Main loop |
|---|---|
| Local shop or trade | Pick a map location, set a simple offer and price, build repeat customers, manage a few staff, and decide whether to open another site. |
| Franchise or chain | Pay the buy-in, meet the brand’s rules, cover royalties, choose a location, and grow one site at a time. |
| Start-up | Shape a product, make a first version, launch, find customers or backers, and choose between staying independent, growing, selling, or listing shares. |
| Property business | Choose a district, buy or improve property, find tenants, handle repairs and empty periods, and grow the portfolio carefully. |
| Larger company | Appoint named leaders, set broad staff and supplier terms, manage expansion, offers, board pressure, and a possible public listing. |

Type changes use explicit milestones and transfer the company’s history, ownership, staff, debt, and relationships. They do not erase prior choices.

### Growth from local to rare global success

Use a visible ladder such as **Neighbourhood → City → National → Global**. Each step needs sustained demand, reliable delivery, enough working cash, capable people, and a viable route into the next market. Era and city determine which routes exist. Competition, debt, staff pressure, product quality, and outside shocks can slow growth. Reaching global scale is possible but exceptional; the game must not hand out an Apple-sized company from one lucky roll.

### Notable-person deals

Businesses can approach a suitable athlete, musician, actor, or creator to wear, use, promote, or co-design a product. A short deal card shows fit, cost, expected reach, length, and one main risk. Deal choices can use a simple upfront payment, a share of sales, or a limited exclusive partnership. Delivery, audience fit, the notable person’s current standing, and the player’s business reputation shape the result. A scandal, poor fit, or weak product can waste the spend or end the deal. Offer an optional short negotiation game and a capped stat-based auto-resolve.

### Money, people, and cross-system effects

- Keep company cash separate from personal cash, and reconcile both with business equity, ownership share, debt, portfolio positions, and family inheritance.
- Treat monthly cash movement separately from company value. Preview estimates must use the same core inputs as the live tick and state when they are uncertain.
- City, era, macro cycles, and active laws change available sectors and business conditions through existing world/economy data. Historical claims and figures need sourced content.
- Small firms use staff counts and morale. At larger sizes, key hires become named NPCs with competence, loyalty, and scandal risk; family and partners may hold meaningful roles or shares.
- Fame and sports can add customer reach and sponsorship offers; politics can change business costs and access; crime links are optional and add audit and case risk. Existing game systems remain the authority for those outcomes.
- Business ownership can become a main career when it is the player’s work or main income, with a manual choice available. Selling, family handover, management, divorce, and inheritance update ownership and Chronicle records.

## 4. Contracts needed

- **No change to the frozen contracts in `AGENTS.md` is planned.** No new minigame IDs or event-effect types are required for the first slice.
- Internal state additions may be needed in `src/engine/state.ts`: a business type/scale stage, map location, operating plan, named deal contract, and ownership/transfer history. Keep money in `Money`; do not add float-based money fields.
- Add a save migration for any new business fields and for legacy `VentureState` records if the owner approves moving start-ups into the canonical ledger. Preserve old saves and test both paths.
- Prefer existing economy, law, city, event, and notable-career packs for the first implementation. If research shows a genuinely new business pack is required, make a separate contract proposal before creating a new pack kind or schema.
- Existing `market_terminal` / `negotiation` bridges may be used when relevant. All sessions must remain optional and auto-resolve safely.

## 5. Build order — thin playable slice first

1. **Contracts and migration audit.** Confirm the internal state additions, save/load path, legacy start-up handling, and whether any frozen contract change is actually necessary. If so, stop for an owner-approved proposal.
2. **Local shop vertical slice.** Found one shop/trade business, choose a neighbourhood, see a clear cash-in/cash-out preview, run automatic months, receive a warning, and make a simple action. Add save/load and headless tests.
3. **Business page.** Replace the dense control surface with the compact business summary, action picker, clear feedback, “More controls,” and the Business/Deals split. Keep keyboard and gamepad access.
4. **Distinct business types.** Add franchise, start-up, property business, and larger-company flows one at a time, with migration and tests for each new state shape. Reuse existing logic instead of parallel models.
5. **Growth ladder and map.** Add location choices and staged growth; prove a small firm cannot leap to global scale from one roll, while sustained success can reach it.
6. **Notable deals and people.** Add compatible brand deals, contract outcomes, manager/partner/family roles, optional negotiation, and Chronicle/Desk notices.
7. **Money and crossovers.** Move investment views to Money, reconcile personal/business/portfolio totals, wire fame/sports/politics/crime effects, and add the relevant history/family transitions.
8. **Balance and review.** Run the test suite, content validation, build, and observer coverage. Tune from distributions, then take screenshots at supported resolutions before PR review.

Every ticket must run `npm run typecheck`, `npm test`, and `npm run validate:content` before commit. Changes affecting whole lives also run the observer as required by `docs/FREEBUFF_PROMPTS.md` §3/Agent A rules. UI tickets include 1920×1080 screenshots and keyboard/gamepad focus checks.

## 6. Tickets

Work in the order below. This implementation uses the owner-requested `codex/business-redesign` branch based on latest `origin/main`; keep Freebuff's UI work in a separate worktree/branch and hand off exact state APIs before UI work begins.

| Id | Milestone | Lane | Title | Status | Branch / PR |
|---|---|---|---|---|---|
| X-BZ-01 | Contracts | X | Business state, deal, and save-migration contract audit<br>**Done when:** Required internal state shapes and legacy migration are documented and tested in a proposal; frozen-contract changes, if any, have owner approval before implementation. | TODO | |
| A-BZ-01 | M1 | A | Local shop vertical slice and monthly cash loop<br>**Done when:** A player can start a neighbourhood shop, see cash in/out, run monthly ticks, take a clear action, save/load it, and complete a headless full-life test without a crash. | REVIEW | codex/business-redesign |
| B-BZ-01 | M1 | B | Simple Business and Deals screens<br>**Done when:** The page shows the approved summary, uses one action picker with previews, hides advanced controls, and moves Stocks/My Bag to Money; keyboard, mouse, and gamepad work with 1920×1080 screenshots. | TODO | |
| C-BZ-01 | M1 | C | Sourced business conditions for London and New York<br>**Done when:** Any new dated business cost, licensing, rent, or sector availability is sourced, independently verified, and uses an existing validated pack kind; otherwise the ticket records that no new figures are needed. | TODO | |
| A-BZ-02 | M2 | A | Type-specific business flows and safe save migration<br>**Done when:** Franchise, start-up, property business, and large-company paths use the canonical business ledger or a tested adapter, with legacy saves preserved and no duplicate monthly ticks. | TODO | |
| B-BZ-02 | M2 | B | Type-specific business workspaces<br>**Done when:** Each type has a distinct, plain-language flow with clear back/navigation paths and scale-appropriate controls; screenshots and focus checks pass. | TODO | |
| A-BZ-03 | M3 | A | Neighbourhood choice and rare scale ladder<br>**Done when:** Map location changes business conditions, growth requires staged evidence and resources, and tests prove both local failure and sustained route to global scale. | TODO | |
| C-BZ-02 | M3 | C | Business and notable-deal event content<br>**Done when:** Any new event content validates, has reachable conditions and sourced facts where applicable, and covers a notable partnership, delivery setback, rival move, and growth opportunity. | TODO | |
| A-BZ-04 | M4 | A | Notable endorsements and business contracts<br>**Done when:** A compatible notable person can sign a deal with persisted cost, duration, terms, outcomes, and save/load behavior; fit and risk affect results and are covered by deterministic tests. | TODO | |
| B-BZ-03 | M4 | B | Notable deal offer and outcome screens<br>**Done when:** Players can compare fit, cost, likely reach, duration, and the main risk in plain language, then play or auto-resolve the optional negotiation. | TODO | |
| A-BZ-05 | M5 | A | Ownership, family handover, and cross-system business effects<br>**Done when:** Sale, management, inheritance, divorce, fame/sport/politics effects, and optional crime-front risk update the same ownership and Chronicle records, with tests. | TODO | |
| B-BZ-04 | M5 | B | Business handover and live notices<br>**Done when:** Players can sell, hand over, or appoint management and see clear Desk/Chronicle feedback without dead ends or duplicate finance views. | TODO | |
| C-BZ-03 | M5 | C | Sourced sector and notable-deal catalog content<br>**Done when:** Any content-backed products, sectors, or contract templates validate and pass the independent source-verification checklist. | TODO | |
