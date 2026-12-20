# World systems — Law, Military, Spy, War, Politics, Economy and Business

Status: **approved plan, foundation built** (contracts on `claude/pensive-ptolemy-tp1kae`, commit `22ebee8`).
Owner decisions given 20 Dec 2026. Prompts for each AI: `docs/WORLD_SYSTEMS_PROMPTS.md`.

## 1. Owner decisions (settled — never re-ask)

| Topic | Decision |
|---|---|
| Wording | Plain, direct, understandable to a 15+ player. |
| Shape | Law, Military, War, Intelligence/Spy, Politics and Business are distinct playable systems connected to one world. |
| Politics | Already exists. **Extend** its country-specific offices, campaigns, elections, bills, defence orders, coups and war powers. Never a second Politics system. |
| Law | One ladder: trainee lawyer → senior roles → Judge. Lawyers do defence and prosecution work on the way. Judges make actual rulings. |
| Cases | Come from incidents that happened in the simulation. Background cases only when generated from a modelled incident — never unrelated filler. |
| Accused lawyer | Chooses to defend themselves or hire another lawyer. |
| Military | Its own game: Army, Navy, Air Force, Intelligence. Start as a service member, rise into command. Intelligence also opens its own Spy game. |
| Spy | Missions tie to active wars, historical events and the countries causing the most tension. Real historical settings mixed with fictional operations shaped by the save's timeline. |
| War | Separate, simplified strategy campaign (grand-strategy inspired, original). Politics decides entry, alliances and overall budget; military commanders plan and lead campaigns. |
| History | Historical wars may happen, be prevented or change because of player decisions. New wars may occur in a changed timeline. Wars have clear goals and can end in peace deals before total defeat. |
| Unlawful actions | Optional unlawful actions, including war crimes, always have a lawful alternative. Unlawful actions can create evidence, investigations, court cases, diplomatic fallout and sanctions. |
| Parties and power | Create-your-own-party, including fascist parties. Power through elections or a coup. An authoritarian ruler gains broad control but can be overthrown through visible pressures and some unpredictable risk. |
| Economy | Starts from historical conditions and changes through modelled activity. Tracked by city and sector; the player's own businesses in detail. |
| Business | Different play flows per business type. Routine months mostly automatic; important choices appear when needed. A global giant is rare and takes several hard-won steps. |
| Deals | Owners pitch deals to specific athletes, musicians, creators and other notable people, and receive offers from them. Deal cards: product, duration, cash vs reach, risk. |
| Action flow | Every meaningful action — player choices, story-card choices, NPC decisions, automatic monthly changes — resolves through one shared action flow. "Inbox" = the internal destination for an action's result. |

## 2. Existing pieces and their fate

| Piece | Today | Fate |
|---|---|---|
| `src/paths/politics.ts` (~1,070 lines), `politicsOffices.ts`, `powerCards.ts` | UK/US office ladders, campaigns and elections, appointments, bills with whips and lobbies, defence orders, coup readiness and coups (dictatorship / counter-coup / prison / exile), declare war, strikes, end war, martial law, purges, regime. | **Keep and extend** (§7). War powers already run through the action flow (reference migration). Every other function migrates to action handlers (A-WS-02). `WAR_TARGETS` (six generic targets) is replaced by the War campaign's countries (§6). |
| `src/systems/service.ts` (175) | Army / Navy / Intelligence, four ranks each, four generic ops (training, deployment, gathering, covert), promotion. | **Rebuild** as the Military game (§4): add Air Force, real rank ladders by country and era, postings, units, command. Intelligence branch becomes the door into Spy (§5). |
| `src/systems/law.ts` (333) | Four-rank ladder per region, generic case kinds (criminal, civil, corporate, political, cartel), evidence / tactic / witness / leverage steps, promotion, disbarment. | **Rebuild** (§3): cases only from incidents; defence *and* prosecution; real rulings on the bench; accused-lawyer choice. Keep the case-step flow as the courtroom loop. |
| `GameState.justiceLedger` (`JusticeCase`), crime arrests, fines, youth justice | Crime path's cases. | **Keep**. Crime arrests also emit an Incident; the CourtCase links back via `justiceCaseId`. |
| `src/world/cycles.ts` (macro cycle) | One national boom/bust cycle. | **Keep** as the national weather over the new city × sector economy (§8). |
| `src/world/business.ts`, `src/systems/venture.ts`, `src/paths/ventures.ts` | Company founding, debt, ops tuning, franchises, buyouts, IPO, portfolio, options. | **Codex owns** the Business redesign (`codex/business-redesign`). It moves onto the action flow and the economy contract. |
| Desk inbox (`GameState.inbox`, `engine/desk.ts`) | Letters and emails. | **Keep** as correspondence. Action results go to the new Inbox (`state.actions.inbox`); B-WS-01 shows both in one Inbox screen, letters as one kind. |
| `NotableCareerStudio` and notable law / military tracks | Readiness grid. | Replaced by doors (docs/LIFE_PAGES_REDESIGN.md); doors open Law, Military and Spy careers. |

**Action routes today:** before this work every system resolved its own actions with its own `{ ok, text }` functions — politics alone has ~25. Story cards resolve through `resolveContentChoice`; monthly ticks mutate state directly. All of these migrate to the shared flow (tickets §12).

## 3. Law

- **Ladder (one per country, real titles by era):** trainee (pupil barrister / trainee solicitor; law clerk; Referendar) → junior → senior (KC / partner / senior counsel; Staatsanwalt or Rechtsanwalt) → **Judge** (district → crown/circuit → high → appeal). Prosecution and defence work both count toward promotion; a lawyer can switch sides between cases.
- **Cases come from incidents.** Every `Incident` (contracts/incidents.ts) the world produces — crime, fraud, corruption, war crimes, business misconduct, negligence — can become a `CourtCase` if it is reported and investigated. Lawyers are offered cases from that pool, filtered by rank, side and court. Background cases (other lawyers, other judges) are still real incidents, just not the player's.
- **Courtroom loop:** read the file → choose evidence and witnesses → tactic → hearing → verdict. Prosecutors and defence lawyers are persistent NPCs.
- **Judges rule.** On the bench the player reads both sides and makes the ruling (verdict, sentence or remedy within the law of the country and era). Rulings feed reputation, appeals and the press; overturned rulings hurt.
- **Accused lawyer:** when the player is a defendant while working in law, the case card offers *Defend yourself* or *Hire a lawyer* (an NPC from the world, cost and quality vary).
- **Lawful line:** bribery, witness tampering and hiding evidence stay optional, always beside a lawful option, and create incidents of their own.

## 4. Military

- **Branches:** Army, Navy, Air Force, Intelligence. Country-correct rank ladders by era (UK, US, Germany; National Service in the UK to 1960, the US draft to 1973, West German conscription 1956–2011).
- **Loop:** enlist or commission → training → postings (home, abroad, at sea, on deployment) → ops when a war or crisis is live → promotion boards. Routine months are automatic; choices appear when something happens.
- **Command:** senior officers command units; generals and admirals plan campaigns in the War game (§6) when their country is at war. Politics sets the budget and the goals.
- **Intelligence branch** opens the Spy game.
- **Unlawful orders:** commanders may give or receive unlawful orders; refusing is always possible and has its own consequences. Following or giving them creates `unlawful_order` / `war_crime` incidents with evidence.

## 5. Spy

- **Mission board:** missions come from active wars, historical events of the save's year (Cold War defections, embassy work, counter-terror after 2001…) and the countries with the highest tension. Real settings, fictional operations; outcomes can change the timeline.
- **Mission loop:** brief → plan (cover, assets, method: lawful vs unlawful options) → run (short decisions; registered minigames only through the bridge) → debrief. Assets are persistent NPCs who can be turned, lost or burned.
- **Consequences:** exposure creates `espionage` incidents, diplomatic fallout, expulsions and sanctions; success shifts tension and war odds.

## 6. War

- **Simplified strategy campaign** on a theatre map split into regions. Each war has **clear goals** (take or hold regions, force terms, defend an ally).
- **Who decides what:** Politics (the existing system) decides entry, alliances and overall budget; military commanders choose campaign plans (attack, hold, supply, air, sea); the player plays whichever role they hold.
- **Turns are months.** Each month resolves through the action flow: supply, morale, war-weariness at home, casualties in plain numbers, the economy hit (§8).
- **Peace:** talks open when a side's goals are met or impossible, or when weariness bites; peace deals end wars before total defeat. Terms persist in the world.
- **History:** historical wars are anchored (the "real until you diverge" rule) and can be prevented, delayed or changed by player decisions; a changed timeline can start new wars from tension and alliances.
- **Unlawful choices** (targeting civilians, mistreating prisoners, banned weapons) are optional, always beside a lawful plan, described briefly and non-graphically, and create incidents → investigations, international cases, sanctions.

## 7. Politics extensions

- **Found your own party:** name, platform on a few plain axes, and an honest ideology label including far-right and fascist parties. Grow it through members, money, press and elections.
- **Two roads to power:** elections (existing campaigns and office ladder) or a coup (existing coup readiness, extended with the military's loyalty from §4).
- **Authoritarian rule:** broad control (decrees, press, courts, police) with **visible pressures** shown plainly — street unrest, elite splits, army loyalty, the economy, foreign pressure — plus some unpredictable risk. Any of them can bring the ruler down.
- **War powers** feed the War game; defence orders feed Military budgets.
- Extremist parties are modelled honestly through specific events and people, never glamorised, never mocked (AGENTS.md §2.7).

## 8. Economy and Business

- `contracts/economy.ts`: every city has sectors with output, jobs, wages and confidence (bp of base year), plus unemployment. Seeded from sourced `content/economics/*` series; moved by `EconomyShock`s from actions (a business opening, a war, sanctions, a policy, crime).
- The national macro cycle (`world/cycles.ts`) stays as the weather; the crime plan's neighbourhood economy reads city figures from here.
- **Business is built by Codex** on `codex/business-redesign`, against this contract and the action flow (owner decisions in §1: different play flows, automatic routine months, rare global giants, deal cards with notable people).

## 9. How it connects

- **One flow:** `src/contracts/actions.ts` + `src/engine/actions.ts`. Every system registers handlers; player choices, story cards, NPC decisions and monthly ticks call `resolveAction`. Queued actions and follow-ups run from `Game.advance` via `runDueActions`.
- **One Inbox:** handlers return an `inbox` draft; the resolver files an `InboxEntry` with links to the people, places, incidents, cases, wars and businesses involved.
- **One incident pool:** any handler can return incident drafts; Law reads the pool. A war crime in §6 becomes an international case in §3; a fraud in Business becomes a civil or criminal case; a spy caught in §5 becomes an espionage trial.
- **One economy:** wars, sanctions, businesses and crime all push `EconomyShock`s.
- **Seeded streams:** law uses `legal`, military and spy `service`, war and politics `political`, business `venture` / `macro`. No new streams needed.

## 10. Tone rules

- War, war crimes, coups and extremist parties are modelled honestly, briefly and non-graphically; never glamorised, never played for laughs.
- Every unlawful choice sits beside a lawful one and has real, slow consequences (karma rules, AGENTS.md §2.5).
- Real public institutions (courts, armed forces, parliaments, intelligence agencies by their public names) allowed; operations, units, parties and companies are fictional; no real living people as characters.
- Plain wording for a 15+ player; words before numbers.

## 11. Build order (vertical slice first)

1. **Done:** contracts (actions, incidents, economy), resolver, Politics war powers on the flow.
2. **Slice (UK, 1980s):** Inbox screen; one incident → case → trial path with the player as prosecutor or defence; Army enlist → posting → promotion on the flow; one Spy mission tied to Cold War tension.
3. Law full ladder and judges' rulings; accused-lawyer choice.
4. Military all branches and command; Spy mission generator.
5. War campaign with goals and peace deals; historical war anchors.
6. Politics: own party, coup road, authoritarian pressures.
7. City × sector economy tick and shocks; Business on the flow (Codex).
8. Migrate every remaining action route; then US and Germany to the same depth.

## 12. Tickets

See `docs/agents/BOARD.md` → "World systems". IDs: X-WS-* (Claude: contracts), A-WS-* (systems), B-WS-* (UI), C-WS-* (content), CX-WS-* (Codex: Business).
