# Sports redesign — one sports screen for every sport (plan)

Status: **APPROVED PLAN from the owner survey (19 Dec 2026), not built.** Tickets in `docs/agents/BOARD.md`, section
"Sports redesign". Supersedes the football parts of `docs/agents/PLAYTEST_BUGS.md` (A-PT-01, A-PT-07, B-PT-06's
football list): those bugs are fixed *by* this rework, not patched separately.

## 1. Owner decisions

| Topic | Decision |
|-------|----------|
| Sports | Every sport in `content/sports/` (UK football, rugby, athletics, boxing; DE football, handball; US basketball) and any sport added later. One engine, configured per sport. Football gets the most content first. |
| One screen | One **Sport** screen from the first kickabout to the end of the career, growing with the player: grassroots → academy → pro → veteran. School links to it; notable-career entry and matchday events feed it. Today's four football surfaces (School `FootballPanel`, Paths `FootballWorkspace` / `NotableCareerStudio` "Pitch & Locker Room", matchday events, notable card) become this one screen and one engine. |
| Main or side | **The game decides from how you play**: when sport earns more than everything else, it becomes the job. Then: the Work hero shows "Footballer · <club>", job adverts stop, a day job becomes optional part-time; the home feed and side panel lead with the next fixture, form and contract; a turning-point event marks it ("You earn more from the game than the warehouse"); and it switches back if sport income falls behind (injury, release, age). |
| Matches | A month per tap; the month's fixtures resolve into a results strip. **Key fixtures** — scout and trial games, derbies, cup ties, finals, promotion deciders, call-ups — stop the clock as a **swipe key moment**. Every minigame is skippable and auto-resolves from stats. |
| Swipe minigame | Short, swipe-to-aim: drag (mouse / touch) or right stick + trigger (gamepad) to draw the path, curve and power. Football: shot, pass, cross, free kick, penalty. Defenders and the keeper react; a key fixture chains 2–4 moments (pass → cross → header) and the result feeds the rating and the scouts. Same engine per sport: rugby conversion / offload, basketball jump shot / pass, handball shot; athletics = timing the start and kick; boxing = reading the opening and choosing a combination. Original look — a similar mechanic to swipe football games, not a copy of any. |
| Sections | **Me** (position or event, form, fitness, injury, load, attributes in words, career record, next milestone); **Club or team** (squad, manager trust, dressing room, rival for your place, a real league table, fixtures and results with ratings); **Training and recovery**; **Contract and business** (wage, length, release clause, agent, bids, sponsors, image rights); **Media and fans**; **Life around the game** (family at matches, partner, mates from the estate, temptations, the one who never made it); **Pathway map** (ladder and realistic routes, from the country sport packs). |
| After playing | Retirement moves into **its own next thing** — coaching / management, punditry, business, or a fall from grace — each with its own screen, not a "former player" page. |
| Stats | **Base + sport skills**: existing body and mind attributes are the base; each sport adds a few trained skills (football: finishing, passing, first touch, positioning; boxing: power, defence, footwork; etc.). Shown as **very specific words**, never numbers ("Finishes low and early", "Heavy first touch under pressure"). Realistic **age curves** per sport (growth spurts, peak, decline, late bloomers). **Potential is hidden** (Chronicle only); scouts estimate it and can be wrong. Minigames use skills (accuracy, power, curve) and good play nudges them — never hidden traits (invariant 6). |
| Training | Mix of a **season plan** (pre-season / in-season / off-season blocks you set) and **club-led** week-to-week (the coach decides; you choose attitude: graft, coast, overdo it). Load, red zone and injury risk stay. |
| Names | **Invented clubs on the real structure**: parody club names and procedural crests, real pyramid and eras (old First Division → Premier League, Bundesliga tiers, NBA draft). Leagues count as real institutions. |
| Look | **Matchday programme**: printed-programme / newspaper sports page — big fixture header, procedural crest, form guide, table, player profile in words. Calm and readable; replaces today's dense dashboard. |
| Transfers | A full flow: rumours → scouting → bid → clubs negotiate (fee, add-ons, sell-on) → agent and personal terms → medical (can fail) → signing → unveiling. **Agent is an NPC** with personality, cut and loyalties (can push moves, leak, ghost you; you can sack them). **Push or block**: transfer request, strike, press, new deal — each moves trust, fans and reputation. **Loans and free agency**: loans, release clauses, era-correct Bosman free transfers, trials. Per sport: trades and drafts (US), promoters and weight classes (boxing). |
| Manager | **Anyone, any time** can take the coaching / management career, with or without a playing past (coaching badges → youth → lower league → up). Full depth: squad and tactics (formation, style, selection, morale, team talks as key moments); transfers from the other side (scouting, bids, budget, wages, agents); board and fans (expectations, budget, vote of confidence, the sack, protests); players you managed persist and return (karma). Same Sport screen in **manager view**. |
| Social media | A **fully simulated social app** (parody name) where you post, gain followers and get verified, and generated people comment on what is happening — the match, the transfer, life. Offline, from the writing engine and real game events; commenters include existing NPCs. **Designed in the fame rework survey**; this plan exposes the sport events it needs (§4). |
| Fame overlay | The owner likes a fame overlay around the screen when famous. **Designed in the fame rework survey.** |

## 2. What exists today

| Piece | File | Fate |
|-------|------|------|
| Football ladder (tiers, clubs, pay, contracts, release) | `src/systems/football.ts` | Becomes the football config of the shared sport engine. |
| Football career beats (trust, mood, role) | `src/systems/footballCareer.ts` | Folded into the engine's club / squad model. |
| Notable footballer track (standing, scenarios, fake league) | `src/notable/engine.ts`, `src/ui/notable/*`, `src/ui/NotableCareerStudio.tsx` | Entry scene only; everything after drives the real engine. The fake league table goes. |
| School panel | `src/ui/FootballPanel.tsx` | A link and a small summary card into the Sport screen. |
| Takeover workspace | `src/ui/FootballWorkspace.tsx` | Replaced by the Sport screen. |
| Sport pathway packs | `content/sports/*_sports_pathways.json` | Source of each country's ladder; extended per sport. |
| Fame path, music lane | `src/paths/fame.ts` | Media and fans, social app and overlay hook in (fame rework). |

## 3. Shape

```
sport config (pack)  ──▶  sport engine (pure core)  ──▶  Sport screen (player view | manager view)
  ladder, skills,          athlete skills + age curve      Me · Club · Training · Contract · Media
  age curve, fixtures,     clubs (invented) on real         · Life · Pathway · (manager: Squad,
  transfer rules,          pyramid, fixtures, table         Tactics, Board)
  key-moment setups        transfers / trades / promoters   key moments ──▶ swipe minigame module
                           agents, managers, boards (NPCs)
                           income share ──▶ "main or side"
```

All engine code stays pure (no React / DOM), seeded RNG only, money as `Money`, NPCs persist.

## 4. Contracts needed (Claude Code, X lane, owner OK given in the survey)

- **Sport skills** per sport, visible (attributes.ts visibility rules apply); hidden potential stays hidden.
- **Sport pack schema** extended: skills, age curve, fixture calendar, competition structure by era, transfer rules
  (transfers / trades and drafts / promoters), key-moment setups.
- **Minigame contract**: a `swipe` archetype (input: visible skills, the moment setup, pressure; result: score,
  outcome, rating contribution). Uses the existing `MinigameModule` interface.
- **Event hooks for fame / social**: a sport event stream (goal, rating, transfer rumour, injury, red card, signing)
  the social app can comment on.

## 5. Build order

1. X-SP-01 contracts and schemas.
2. Engine: one sport engine with football as the first full config, the main-or-side rule, and the fixes from
   A-PT-01 / A-PT-07 (one football system, no repeated scenarios, injuries respected, realistic stats by age).
3. Sport screen (programme look), player view, football first.
4. Swipe minigame module, football setups, then one per sport.
5. Transfers full flow, agent NPC.
6. Other sports' configs and content (rugby, athletics, boxing, handball, basketball).
7. Management career and manager view.
8. After-the-game routes (coaching / management, punditry, business, fall from grace).
9. Social app and fame overlay — after the fame rework survey.

## 6. Second survey (owner, 22 Dec 2026)

Settles what §1 left open for the Football page. Reported with it: trial offers named no club ("a professional club's
academy"), and the page's table, fixtures and wage were invented and unconnected to the player's real club.

| Topic | Decision |
|-------|----------|
| Top of the page | **The next match**: the real fixture as headline, then last results and the real league table. |
| Layout | **Tabs that unlock**: a child sees Matches and Training; Contract, Transfers and Media appear only once reached. |
| Control | **A few big choices**: a training focus and an attitude (graft, normal, coast). Decisions arrive as cards. |
| Order | **Everything at once**: named clubs, real fixtures and table, the page, swipe key moments and transfers together. |
