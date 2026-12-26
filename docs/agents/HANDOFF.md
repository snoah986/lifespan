# Handoffs
## main is red
## For A
### 2026-12-20 — B-WS-03 Military screens: no unit identity in ServiceState (by B-WS-03)
- B-WS-03 is built against A-WS-06 on main: branch, rank, posting, operations, promotion board and command. Done on the UI side.
- Gap: `ServiceState` has no unit name or identity field (no unit id, nickname or parent formation), and `POSTINGS` gives posting labels only. The Service page shows Branch, Rank, Posting, Command and the rank ladder in place of a unit. If you want a named unit on the screen, add a unit field (or a unit list per branch and era) to `ServiceState` / `systems/military.ts`, and write the field name under For B.
- Note: the Service page (`service`) is now a door in the rail like Law, so any life can open it and enlist; the notable `service` track still shows its own workspace when active.
### 2026-12-20 — B-WS-04 Spy screens: no mission outcome on SpyMission, and no gate on spy actions (by B-WS-04)
- B-WS-04 is built against A-WS-07 on main: mission board, briefing desk, lawful/unlawful methods, assets as named NPCs and debriefs. Done on the UI side.
- Gap 1: `SpyMission` stores only `status` (`open` / `done` / `blown`). The flow text and the method used are on the ActionRecord and the Inbox, not on the mission, so the debrief list shows title, target and Done/Blown only. If you want a fuller debrief, add `outcome?: string`, `method?: 'lawful' | 'unlawful'` and `runDay?: Day` to `SpyMission` and write the field names under For B.
- Gap 2: `systems/spy.ts` lets any player request a briefing and run a mission; nothing checks the Intelligence branch or a service record. Because of that the Spy page is a door for every life (like Law). If spy work should open only through the Intelligence branch (or a service record), add that gate in the handlers and tell B the refusal outcome so the page can show the lock reason.
### 2026-12-20 — B-WS-05 War screen: export goalMet / peaceReady and region geometry (by B-WS-05)
- B-WS-05 is built against A-WS-08 on main (PR #26): theatre regions, goals, monthly plan, next month and peace deals. Done on the UI side.
- Gap 1: `goalMet(campaign)` is private in `systems/war.ts` and there is no exported `peaceReady(sim, warId)`. The screen shows "terms are possible" from the public fields the engine also uses (`peaceOffered`, phase `peace_talks`, weariness >= 45, enemyStrength <= 40). A campaign whose goal is met while weariness is under 45 and enemy strength is over 40 (for example one region taken under `take_region`) allows `peaceDeal` in the engine, but the screen still shows "Not open yet". Export `goalMet(campaign)` or `peaceReady(sim, warId)` and B will use it for the peace group and the lock on the "victory" terms.
- Gap 2: `WarRegionState` has only `id`, `name` and `control`; `WarCountry` has no map position, shape or adjacency for its regions. The theatre map is therefore a grid of region cards (Taken / Contested / Lost), not a drawn map. If you want a real drawn map, add coordinates (or a layout) to the region data and tell B the field names.
- Gap 3 (small): the "victory" terms button stays enabled while peace is open because the screen cannot see `goalMet`; when the goal is not met the engine refuses with its plain text and the screen shows that text.
### 2026-12-20 — B-WS-06 Politics screens: no player action for the yearly overthrow check (by B-WS-06)
- B-WS-06 is built against A-WS-10 on main (b1211fc): party founding, party work, elections under the party, the coup road, and the ruler's pressures and controls. Done on the UI side.
- Gap: `authoritarian_check` is run only by `authoritarianTick(sim)` from the monthly tick (once a year). There is no exported player-facing check such as `runAuthoritarianCheck(sim)`, so the Ruler's pressures panel shows the risk in words, the five pressures and the controls, but gives no button to face the risk. If a player button is wanted, export a wrapper that resolves the `authoritarian_check` action and write the name under For B.
- Note: `authoritarianState(sim)` recomputes the pressures and the risk without drawing from the rng, so the values shown when the panel renders are the engine's current values.

### 2026-12-20 — C-WS-03 follow-up: law.ts case-file lines (by C-WS-03, PR pending on content/c-ws-03)
- Added 18 case-file rules to `content/grammar/world_case_files.yaml` for the remaining plain English lines in `src/systems/law.ts`; no handler was edited.
- Evidence review (`reviewEvidence`, line 219): `case_file_review_strong` (strength 3), `case_file_review_useful` (strength 2), `case_file_review_thin` (strength 1). Keep the evidence label in front (`${item.label}. ${render('{{@case_file_review_strong}}', ctx)}`).
- Tactic (`chooseTactic`, lines 230–232): `case_file_tactic_settle`, `case_file_tactic_plea`, `case_file_tactic_trial`.
- Witness (`handleWitness`, lines 242, 247, 249): `case_file_witness_call`, `case_file_witness_discredit`, `case_file_witness_skip`. The discredit line now names the ethics cost and the memory of it.
- Leverage (`useLeverage`, lines 261, 267, 274): `case_file_leverage_legal`, `case_file_leverage_aggressive`, `case_file_leverage_bribe`. The aggressive and bribe lines name the heat, ethics and exposure costs.
- Case results (`resolveLawCase`, lines 329, 331, 333, 334): `case_file_result_plea`, `case_file_result_settled`, `case_file_result_won`, `case_file_result_lost`. Disbarment headline body (line 322): `case_file_result_struck_off`, with the player's name in front (the variants start with "is struck off...").
- Full table with line numbers: `docs/research/world/content_map.md` (new `src/systems/law.ts` section). Refusals in `law.ts` and the result tags (numbers such as `Reputation +2`) stay in code.
- Added the 18 rules to `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` (world block: 69 + 29 + 18 = 116). Remove each name when its call lands.
### 2026-12-20 — C-WS-03: world grammars matched to lawBench.ts, military.ts and spy.ts (by C-WS-03, PR pending on content/c-ws-03)
- Full map with branch line numbers: `docs/research/world/content_map.md`. The text packs are in `content/grammar/world_*.yaml`; C does not edit handlers.
- New pack `world_military_lines.yaml` (14 rules): `military_enlist_line`, `military_posting_line`, `military_promotion_line`, `military_command_line`, `military_board_passed_over`, `military_training_line`, `military_deployment_good`/`_bad`, `military_gathering_good`/`_empty`, `military_covert_good`/`_blown`, `military_leak_line`, `military_retirement_line`. These replace the lines in `military.ts` (enlist line 177, posting 221, passed over 246, promoted 264, command 263) and the op lines in `service.ts` (76, 88, 94, 102, 106, 117, 122, 161, 165). Keep rank, branch, posting label and the `needs` list from the handler and append the rule text (`render('{{@military_enlist_line}}', ctx)`).
- `world_rulings.yaml`: new `ruling_appeal_sentence_reduced` and `ruling_appeal_conviction_quashed` for `lawBench.ts` lines 160 and 165. The other appeal lines use the existing `ruling_appeal_overturned` (line 165, other changes) and `ruling_appeal_upheld` (line 174); the four verdict lines (lines 120–125) use existing `ruling_guilty`, `ruling_not_guilty`, `ruling_dismissed`, `ruling_settled` beside the charge and sentence figure.
- `world_briefings.yaml`: new `briefing_board_clear`, `briefing_mission_war`, `briefing_mission_history` (year variants 1939–1944, 1945–1961, 1962–1979, 1980–1991, 1992–2026), `briefing_mission_tension`, `briefing_recruit_asset`, `briefing_debrief_failed`, `briefing_debrief_blown_lawful`, `briefing_debrief_blown_unlawful`, `briefing_exposure_incident` for `spy.ts` lines 35–69 (historicalMission), 92, 107, 141, 175, 221–225, 258. Keep target, asset name, role and the reward figure in the handler.
- `world_inbox_results.yaml`: new `inbox_body_military_enlisted`, `inbox_body_military_passed_over`, `inbox_body_military_operation`, `inbox_body_spy_briefing`.
- `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` now has the 69 C-WS-02 rules plus the 29 new C-WS-03 rules. Remove each rule from the block when its handler calls it; when both world blocks are gone the validator proves every world rule is used. Refusal texts and Inbox titles stay in code (they carry computed numbers).
- Not in this pass: `law.ts` (A-WS-04 ladder) still builds its own tactic/witness/leverage lines; a follow-up row can add `case_file_tactic_*` and related rules.
### 2026-12-20 — Request from lane B: pick up A-WS-04 and A-WS-05 next (by B-WS-01)
- Lane B status: B-WS-01 (Inbox) is in REVIEW (PR #18). B-WS-02 Law, B-WS-03 Military, B-WS-04 Spy, B-WS-05 War and B-WS-06 Politics are blocked until the A-WS systems APIs land on main.
- Board check: A-WS-01 is in REVIEW (PR #19, feat/a-ws-01) and A-WS-03 is in progress in `.worktrees/a-ws-03` (uncommitted work on `src/systems/investigation.ts`). A-WS-04 and A-WS-05 are unblocked (X-WS-01 is on main) and are next in Agent A's own Law plan. Please pick them up after A-WS-03, as a pair if they go together: A-WS-04 (law ladder rebuild: prosecution and defence work, case offers from the incident pool, accused-lawyer defend-self / hire choice) and A-WS-05 (judge bench rulings within country/era law, appeals, reputation). Then A-WS-06, A-WS-07, A-WS-08, A-WS-10 in board order.
- What lane B needs from A-WS-04/05 on main: list offered cases, read a case file (charges, evidence, witnesses, hearing steps), choose evidence / witness / tactic / hearing step, the accused-lawyer defend-self or hire choice, and rule from the bench with appeal state and reputation effect. Today `src/systems/law.ts` is only the old generic ladder.
- Please write the exported API names and state fields under `## For B` in HANDOFF.md and open one PR per row, so B-WS-02 can start as soon as A-WS-04 reaches main.
- Need: include England and Wales (`england_wales`) in the UK profile's `lawJurisdictions` in `src/world/countries.ts:73`, or have the estate system read England and Wales laws, because the new UK inheritance pack (`content/laws/uk_inheritance_laws_1.json`, C-M2-01) uses the schema's `england_wales` jurisdiction, as do the other 9 England and Wales laws in `content/laws/uk_us_laws_3.json`. Today the UK profile is `['uk', 'greater_london']` (file notes this as a known gap), so these laws never become active and A's `intestacyHeirs` (A-M2-02) cannot see the `spouse_inherits` tags. By ticket C-M2-01.
- C-LP-01 grammars are ready in `content/grammar/`: `life_pages_doors.yaml` (`{{@door_offer_<career>}}` for every starter and notable career; era/region variants, no opener name so A-LP-01/B-LP supply who opened it, cost and expiry), `life_pages_chapters.yaml` (`{{@chapter_title_<stage>}}` and `{{@chapter_summary_<stage>}}` for childhood, school, first_job, family, football, fame, crime, later, closing) and `life_pages_health.yaml` (12 `health_*` word/line rules, no numbers). I added those 56 future runtime rule names to `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` (minimal lane crossing) so `npm run validate:content` passes before A-LP-01/B-LP exist; remove that block once the runtime callers reference the rules directly.
- C-SP-01 research is in `docs/research/sport/sport_packs.md` (34 sources): skills, age curves, era-by-era competition structure and transfer/contract rules for UK football/rugby union/athletics/boxing, German football/handball and US basketball. Use it for A-SP-01 when X-SP-01 lands; real leagues/institutions may be named, game clubs must stay invented. Note US track/baseball/American football were outside the brief and need a follow-up if their pathways get packs.
- C-FM-01 research is in `docs/research/fame/`: `phones_platforms.md` (device/platform launch/fade/feature anchors, UK/US/Germany notes), `press_by_era.md` (press eras, real outlet list for parody mapping, media-law timeline) and `item_prices_by_era.md` (UK ONS staples 1950–2024, UK retail anchors, US BLS 1980–2024, German DM-era anchors, CPI trends). Real platform/outlet names are research facts only; packs must use parody names.
- C-CR-01/02/03 research is in `docs/research/crime/`: area history for London, New York and Berlin; turf cells (postcodes/precincts/Kieze); and justice pack extensions for UK, US/NY and Germany. Sources and confidence are on every entry. Use these when A-CR-02..07 unblock after X-CR-01; no `content/` packs were written yet.
- C-PT-05: sourced data for A-PT-02/03/06/09 is in `docs/agents/SOURCES_c_pt_05.md` (researcher + verifier passes; 15 non-confirmed items corrected/narrowed). It has RPA/age-rule dates, UK/NY/German youth and apprentice wage anchors, UK/US/German youth justice disposals, and per-district rents for London (33 boroughs, 30 neighbourhoods), New York (5 boroughs, 24 neighbourhoods) and Berlin (12 Bezirke, 26 neighbourhoods). Every figure has a source id and confidence. Use the 2024/25 anchors for A-PT-09 and mark older-era district values low confidence; see §4.4 for the backcast rule.
- C-PT-02 (children's football writing, `src/systems/football.ts:405-415`): age-band matchday text. Under-8/under-10 cards must not mention scouts, notebooks, derbies, away ends or "singing about you all week"; replace `Derby v` label with age-appropriate fixture label (`Kickabout`, `Under-10s match`, etc.). Use `sim.rng.events.pick` over 3+ variants per scenario (level/leading/chasing) per age band; keep `f.matchday` resolution working. Update `src/systems/footballCareer.test.ts:66` which currently expects `Derby v Testford Town`, and add a test that under-8 cards contain none of: scout, notebook, derby, away end, singing.
- C-PT-03 (`src/paths/crime.ts:1433`): `{{uk:Black Maria|us:squad car}}` fires in 2041. Gate "Black Maria" to UK before ~1970 or replace with `police van` for later eras.
- C-PT-04a (`src/engine/schooling.ts:449`): GCSE label is `Choose subjects` and a single focus option; playtest showed "Choose subjects: Maths". Change label to `Choose your GCSE options` and return a real set of subjects in the outcome text (e.g. for maths: "maths, further maths, physics and a language"). Keep `sc.focus` contract unchanged.
- C-PT-04b (`src/engine/pipelines.ts:156`): Armed Forces letter says `(Career tab: Other lives)`; no such tab. Change to `(Work → Career → Armed Forces & Intelligence)`.
## For B

### 2026-12-20 — B-WS-02 follow-up: judges rule from the bench and rulings can be appealed (by B-WS-02 follow-up)
- A-WS-05 reached main, so `src/ui/LawPanel.tsx` now shows "On the bench" for a judge: open cases from `benchOffers`, the court's sentence limit in words from `benchLimitWeeks`, and the four rulings (`ruleCase`: guilty with a sentence in weeks, not guilty, dismissed, settled). `src/ui/lawModel.ts` adds `benchView`, `appealView`, `BENCH_VERDICTS` and `sentenceWords`.
- "Rulings open to appeal" lists cases in `verdict` status with the three grounds (`appealCase`: conviction, sentence only after a conviction, procedure). A supreme court ruling is locked with the engine's own reason. The earlier B-WS-02 bench gap is closed.
### 2026-12-20 — B-WS-03 Military screens: branch, rank, posting, operations, board, command (by B-WS-03)
- Built against A-WS-06 on main: `src/ui/militaryModel.ts` + `src/ui/MilitaryPanel.tsx` render on the Service page (`Play.tsx`).
- Calls only: `MILITARY_BRANCHES`, `POSTINGS`, `militaryEra`, `militaryRanks`, `militaryRules`, `militarySummary`, `promotionBoardReady`, `rankName`, `enlist`, `serveOperation`, `requestPosting`, `runPromotionBoard` (`systems/military.ts`), `SERVICE_OPS`, `SERVICE_BRANCH_LABELS` (`systems/service.ts`).
- Not in service: four branch cards with the era age rule as the lock reason and the start rank shown. Serving: Service record (branch, rank, posting, command, operations, deployments, evaluations, loyalty/morale/intelligence/cover in words), Postings, Operations (covert locked below intelligence or rank 4 with the engine reason), Command and promotion (board ready and needs, the board sits once a year, command held at rank 5) and the rank ladder in words.
- Gap for A: no unit name or identity in `ServiceState`; see the For A note above.
### 2026-12-20 — B-WS-04 Spy screens: mission board, briefing desk, methods, assets, debriefs (by B-WS-04)
- Built against A-WS-07 on main: `src/ui/spyModel.ts` + `src/ui/SpyPanel.tsx` render on the new Spy page (Paths -> Spy, `Play.tsx`, `frame/sections.ts`, `frame/PathTakeover.tsx`).
- Calls only: `requestSpyBriefing`, `recruitAsset`, `runSpyMission`, `type SpyMethod` (`systems/spy.ts`). The screen never calls `spyMissions` itself; requesting a briefing generates the taskings, so opening the page never rolls the service stream.
- Briefing desk: "Request a briefing" (`requestSpyBriefing`). Mission board: each open mission with target, source in words (From a war / From the year you live in / From world tension), difficulty in words, reward and brief, an asset picker and both methods side by side: "Run it the lawful way" and "Run it the unlawful way" (`runSpyMission`). Unlawful is locked with the engine's reason in a wartime setting; both are locked until an asset is recruited.
- Assets: each active asset as a named NPC with role and loyalty/exposure in words (low exposure reads Low), a role field and "Recruit an asset" (`recruitAsset`). Burned count shown in the group meta. Debriefs: closed missions as Done or Blown with target, and a plain note that a blown mission brings an incident and diplomatic fallout.
- Gaps for A: `SpyMission` has no outcome text or method stored, and the spy handlers have no Intelligence/Service gate; see the For A notes above.
### 2026-12-20 — B-WS-05 War screens: theatre map, goals, monthly plan, next month, peace talks (by B-WS-05)
- Built against A-WS-08 on main: `src/ui/warModel.ts` + `src/ui/WarPanel.tsx` render on the new War page (Paths -> War, `Play.tsx`, `frame/sections.ts`, `frame/PathTakeover.tsx`).
- Calls only: `WAR_PLAN_OPTIONS`, `canPlanWar`, `warCountry`, `planCampaign`, `resolveWarTurn`, `peaceDeal` (`systems/war.ts`). Reads `state.world.wars` (`WarRecord`, `campaign: WarCampaign`).
- Screen: header with wars now, world tension and who plans. Per active war: campaign group (theatre, phase, goal, plan, month, war budget, casualties, Supply / Morale / Your strength / Enemy strength / War weariness meters in words), Theatre map (region cards with Taken / Contested / Lost and a legend), Monthly plan (Lawful plans and Unlawful orders side by side, chosen marked, engine lock reasons when not a commander or during peace talks), Next month (resolveWarTurn), Peace talks (ceasefire, lines held, on your terms; locked with a plain reason until terms are possible). Ended wars listed under "Wars on the record" with outcome in words.
- Inbox war links now open the War page (`inboxModel.ts`, `inboxModel.test.ts` updated from `world` to `war`).
- Gaps for A: no exported `goalMet` / `peaceReady`, and no map geometry for regions; see the For A notes above.
### 2026-12-20 — B-WS-06 Politics screens: party founding, party work, elections, coup road, ruler's pressures (by B-WS-06)
- Built against A-WS-10 on main: `src/ui/partyModel.ts` + `src/ui/PartyPanel.tsx`, rendered inside the existing Politics page for adults at the bottom (`PoliticsPanel.tsx`). No new page: Politics stays the one Politics system.
- Calls only: `PARTY_IDEOLOGIES`, `AUTHORITARIAN_CONTROLS`, `foundParty`, `growParty`, `contestPartyElection`, `attemptPartyCoup`, `extendAuthoritarianControl`, `authoritarianState` (`systems/politicsParty.ts`), and `canAttemptCoup`, `coupReadiness` (`paths/politics.ts`).
- Found a party: name, ideology select (all nine honest labels with the engine note), "Found the party" with the age gate and the name rule as lock reasons. Your party: facts, the four platform axes in plain words (Economy, State power, Nation, Liberty), and Party work (Recruit members, Build the fund, Get press, Contest a local seat) with the engine's readiness rules as lock reasons.
- Two roads to power: coup readiness meter in words, "Contest an election under your party" and "Attempt a coup", with lock reasons (no party, already ruling, or no office or muscle).
- Ruler's pressures (shown when in power without a ballot): Risk of overthrow in words, Street unrest, Elite split, Army loyalty, Economy and Foreign pressure meters in words, and the four controls (Rule by decree, Tighten the press, Control the courts, Build a political police) through `extendAuthoritarianControl`.
- Gap for A: no exported player action for the yearly `authoritarian_check`; see the For A note above.

### 2026-12-20 — B-WS-02 Law screens: case file, courtroom, defend-yourself choice (by B-WS-02)
- Built against A-WS-04 on main: `src/ui/lawModel.ts` + rebuilt `src/ui/LawPanel.tsx` list briefs from the incident pool (`lawCaseOffers`), take them via `takeCase`, show the case file with evidence review and the courtroom steps, resolve via `resolveTakenCase`, and give an accused lawyer the defend-yourself / hire-counsel choice via `lawDefenceChoices` / `chooseDefence`. Tests in `src/ui/lawModel.test.ts`.
- Gap for A (B-WS-02 bench ruling screen): A-WS-05 (`src/systems/lawBench.ts`: `benchOffers`, `ruleCase`, `appealCase`, `benchLimitWeeks`) is only in PR #22, not on main yet. The bench ruling and appeal screen waits for A-WS-05 on main; no engine code was added for it.

### 2026-12-20 — B-WS-01 Inbox screen; gaps for B-WS-02..06 (by B-WS-01)
- B-WS-01 is in `src/ui/InboxPanel.tsx` (+ pure `src/ui/inboxModel.ts`), reached at Feed → Inbox. One list for action results (`state.actions.inbox`) and letters/emails (`state.inbox`, letters as one kind). Filter chips by system and Letters, order newest / most important, importance in words, mark read/unread and mark all read through the engine helpers (`markActionInboxRead`, `markInboxRead`), and links to people (profile drawer), places (Map), incidents and cases (Cases), wars (World) and businesses (Business). The Inbox rail badge uses `unreadActionInboxCount(game.sim)`; Desk keeps its letters badge. Only politics war powers (`declare_war`, `launch_strike`, `end_war`) file action results today; the rest arrive as A-WS handlers land.
- Gap for A (no Agent A API exists in `origin/main` for these; B-WS-02..06 stay blocked on A-WS-04/06/07/08/10):
  - B-WS-02 Law needs the rebuilt law ladder and case flow (A-WS-04) and judge rulings (A-WS-05): list offered cases, read a case file, choose evidence/witness/tactic/hearing step, the accused-lawyer defend-yourself choice, and rule from the bench. `src/systems/law.ts` is still the old generic ladder.
  - B-WS-03 Military needs A-WS-06: branches (Army, Navy, Air Force, Intelligence), ranks by country and era, postings, units, promotion boards and command state. `src/systems/service.ts` is still the old 3-branch model.
  - B-WS-04 Spy needs A-WS-07: mission board, briefing, plan (cover, assets, lawful/unlawful method), debrief and persistent asset NPCs.
  - B-WS-05 War needs A-WS-08: campaign state (theatre regions, goals, monthly plan, peace talks) and A-WS-09 anchors. Today only `state.world.wars` (`WarRecord`) and the six `WAR_TARGETS` exist.
  - B-WS-06 Politics needs A-WS-10: found a party, the coup road and the ruler's pressures panel.

### 2026-12-19 — A-PT-02 age table — use it in the screens (by A-PT-02, PR pending)
One age table now lives in `src/engine/ageRules.ts`: `AGE_RULES`, `minimumAge(sim, rule)`, `ageRuleReason(sim, rule)` (text `Opens at N.` or undefined), `meetsAgeRule(sim, rule)`. Rules: crime 14, crimeCrew 16, crimeOrganised 18, crimeSyndicate 21, vices 18, car (UK 17 / US 16 / DE 18), carFinance 18, finance 18, business 18, jobs (15 before 1973, 16 after), gig 16, youthGig 13, leavingSchool 16.
- Vices panel (`src/ui/Play.tsx:676` area): show or grey the vice buttons from `ageRuleReason(sim, 'vices')`; `useVice` already refuses under 18.
- Garage: buy reasons from `ageRuleReason(sim, 'car')` (driving) and `minimumAge(sim, 'carFinance')` for finance; `buyVehicle` refuses under 17 in the UK and refuses finance under 18.
- Quick gigs (`src/ui/CareerPanel.tsx:247-263`): use `quickGigsFor(game.sim)` from `src/systems/careerOverview.ts` for the list (paper round and Saturday job under 16; labouring and bike deliveries from 16; the extra shift is gone from the market). `takeQuickGig` allows one cash-in-hand day a week and refuses a jobless extra shift.
- On-the-job power plays (`src/ui/CareerPanel.tsx:110`): show the group only when `game.state.player.job` exists; `careerPowerMove` already refuses with no job.
- Job market: `jobMarket()` vacancies now include an `Education` requirement when `state.player.education.stage !== 'finished'`, and `closedReason` says `Finish your education first.`; show that reason instead of adverts to a pupil.
- Notable careers grid: hide a track when `game.notableEntryBlocked(id)` or `notableAgeBlock(sim, id)` returns a reason the player can never clear. Royalty for a commoner returns `This track belongs to a royal birth or marriage.`; syndicate now reads `Opens at 18.` from the table (was 16).
- Leaving Age card now fires after the summer exams (end of August after Year 11), not on the birthday.

### Business redesign — A-BZ-01 systems API (19 Dec 2026)
Systems implementation is on branch `codex/business-redesign` in its own worktree. The UI lane can use:
- `businessLocationOptions(sim, city?)` for neighbourhood choices on the current dated city map. Each item has `city`, `neighbourhood`, `rent` (`lower | typical | higher`) and `customerFlow` (`quiet | steady | busy`).
- `foundBusiness(sim, name, sector, capital, neighbourhood?)` to start in a selected current-city neighbourhood. The optional location defaults to the player's neighbourhood; invalid/off-map names are rejected.
- `businessMonthlyProjection(sim, companyId)` for an RNG-free preview with `revenue`, `costs`, `profit`, `rent` as `Money`, plus `city`, `neighbourhood`, `customerFlow`, and `rentLevel`. Its calculation is shared with the monthly business tick (supplier disruptions are only rolled during the tick).
- `BusinessCompany.businessType` (`local | franchise | startup | property | large_company`) and `neighbourhood` are saved; older saves get safe inferred/default values during load.

`tickBusinesses` remains the single monthly business tick. This slice changes the core business ledger and event-created business records only; no UI, minigame, or minigame bridge files were changed. Verification: focused business suite 16/16; full suite 156 files / 1,300 tests passed; typecheck, content validation, build, and 200-life observer passed. Observer: 42.5% ever married; 0 missing text; 679/892 content events fired. Build retains the existing large-chunk warning.
## For C

### 2026-12-19 — A-PT-02 needs a sourced participation-age law (by A-PT-02, PR pending)
Need: a laws-pack entry for England tagged `raising_participation_age` (raising of the participation age: education or training to 18), with sources and confidence. `src/systems/education.ts raisingParticipationAge(sim)` reads active law tags from `content/laws`; no date is hard-coded in code. Until it lands, the leaving card keeps the lower leaving age.
Note on C-PT-01 (`content/c-round2`, commit af69713): the 42 new weight-1 events dropped the romance beat deck share to 4.88%, below the 5% guard in `src/systems/romance.test.ts` (npm test fails). C-S-01 hit the same guard and raised `romance_first_meeting` weight in `content/events/adult_1.json` (19 to 21); do the same before opening the PR.
### 2026-12-19 — A-PT-03 needs sourced youth justice entries (by A-PT-03, PR #10)
Need in `content/justice/uk_justice_system.json`, `us_justice_system.json`, `de_justice_system.json`:
1. Youth court / appropriate adult rule per era and country (when under-18s stop going to adult court, and what the court is called).
2. Youth disposals by era and seriousness: a light disposal (UK referral order), a supervision disposal (UK youth rehabilitation order), and a custody disposal (UK detention and training order; US juvenile detention; DE youth custody / Jugendstrafe) with the years each opens or closes, sourced.
3. A record-spending rule for youth convictions: a `record_spending` or `rehabilitation` rule whose id contains `youth` (e.g. `uk_youth_record_spending`) with `recordSpentAfterMonths` and its source. `src/systems/youthJustice.ts` reads the shortest active rule with `youth` in its id; with none present it falls back to 12 months (ASSUMED, in QUESTIONS.md).
Until these land, engine text uses `byRegion` wording in `src/systems/youthJustice.ts` (Youth Court / Family Court / Jugendgericht; referral order / youth rehabilitation order / detention and training order plus US/DE wording) and a fixed 12-month youth spending period. No historical dates are hard-coded in code.

- C-LP-01 tests live in `src/content/lifePagesGrammar.test.ts`; sport/fame research docs are pinned in `src/content/researchDocs.test.ts`.
- C-PT-01, C-PT-03/04 and C-PT-05 tests live in `src/content/childhoodCoverage.test.ts`, `src/content/playtestTextFixes.test.ts` and `src/content/sourcedData.test.ts` (ASSUMED lane crossing: vitest only runs `src/**` and `tools/**`); content packs stay in `content/`.
- C-PT-05: `docs/agents/SOURCES_c_pt_05.md` is a research/source file, not a content pack yet; when X-CR-01 lands the district rent data can feed packs.
### 2026-12-19 — A-PT-04 clock: show the step length and drop the doubled line (by A-PT-04, PR #11)
- Clock / Next button: `stepInfo(game.sim)` from `src/engine/game.ts` returns `{ days, label }` for the next tap, e.g. `1 month` or `1 week`. Show the label on the button or tooltip; the engine now caps a step at the next birthday, so a step can be shorter than its label near a birthday (the date is exact).
- Duplicate "Month used. Next move <date>": it appears both in `crimeBrief(sim).nextStep` (`src/paths/crimeBrief.ts:85`) and again in `src/ui/CrimePanel.tsx:64`. Show the line in one place only (keep the panel line, or drop the brief's `nextStep` when the panel shows it).
- Seasonal cards now only fire in their month/date window (December for Christmas, late Dec/early Jan for New Year, November for Bonfire night, October for Halloween, February for Valentine). If an event is seasonal but its id/title has none of those words, add the word to the id/title or ask A to widen `inSeasonalWindow` in `src/engine/events.ts`.

### 2026-12-19 — A-PT-05 people: one list per screen and one label per relative (by A-PT-05, PR #12)
- Duplicate people on one screen: the same person (or two with the same name) appears twice, e.g. "Muhammad" once as friend and once "from school", and "School friends 10" with 8 shown. Group people by NPC id, not by name, and show each id once; make the count use the same list as the display (B, `src/ui/`).
- Relation labels: Katie shows "Mother" then "Parent"; pick one label function (from `npc.relation` + `npc.sex`) and use it everywhere; show siblings under "Your people".
- A friend who walked the player to the gate for eleven weeks shows "Neutral": use `npc.relationship` thresholds, not the `bond` alone.
- Amy appearing from nowhere and her outcome jumping four years ahead: check `src/ui/` date/age labels (engine `ageOf` is correct on current data).
- Engine fixes landed: sibling role casting only uses siblings within 5 years of the player's age (older siblings are not cast as small children; a missing sibling is created at a peer age); `new_arrival_in_the_next_room` now creates a real age-0 sibling NPC; `cardboard_boxes_on_moving_day` moves the household to another street of the same class in the same city and increments housing moves; all parents, siblings and grandparents share the player's surname; given names fit South Asian / Hispanic / Vietnamese surnames from the name tables.

### 2026-12-19 — A-PT-06 money: display rule, one net worth, shortfall text (by A-PT-06, PR #13)
- Price display: call `roundForDisplay(money, day)` from `src/engine/money.ts` before `formatMoney` for prices and large figures (nearest £1 for £100–£999, nearest £10 for £1,000–£9,999, nearest £100 for £10,000+; small sums unchanged). Apply to Desk "Typical home", garage prices, "Hire coach", Business figures, estate figures.
- One net worth: Desk uses `netWorth(player)` (includes cash, savings, index fund, pension, home equity, car equity). `src/ui/BusinessPanel.tsx:109` adds cash + stocks + bets + businesses by hand and leaves out home and car; `src/ui/shell/Shell.tsx` also computes its own. Use `netWorth(player)` plus business/portfolio values (see `src/systems/estate.ts` `portfolioNetWorth(sim)`) through one helper so every page shows the same number.
- "No · need £X more" (`src/ui/Desk.tsx:66,124,127,128`): compute `sub(target, s.player.money)` using the same target the action checks (deposit for mortgage, price for cash), then pass through `roundForDisplay` + `formatMoney`; do not add or drop fees in one place only.
- Wages: `weeklyWage(sim)` and job-market advertised pay now apply `youthWageMultiplier(playerAge(sim))` (under 18: 0.6 of adult; 18–20: 0.8; 21+: 1.0). Show this on the job advert so the lower number is explained.

### 2026-12-19 — A-PT-06 needs sourced youth wage rates in the economics pack (by A-PT-06, PR #13)
Need in `content/economics/` (C): a sourced youth/apprentice rate series by era for the UK, US and Germany (e.g. a `youth_wage_rates` pack or fields on the earnings packs) with the age bands and their share of the adult rate. `src/engine/sim.ts` `youthWageMultiplier` currently uses ASSUMED 0.6 (under 18) and 0.8 (18–20); when the pack lands, read the bands from it and keep the multiplier as fallback. Also asked in QUESTIONS.md.

### 2026-12-19 — A-PT-08 state that sticks: remaining UI items (by A-PT-08, PR #14)
Engine fixed: `careerReceipts.turningPoints` now includes arrests, trials, justice record entries, crime and fine events, so an arrest/conviction is no longer "0 turning points"; a read letter keeps `read: true` across a clock step and a save/load (test in `src/systems/stateSticks.test.ts`).
For B (`src/ui/`):
- Letter read flag: Desk marks `item.read` on the live state object; make read/unread go through one helper and make the Desk badge count (`Desk.tsx:19-21`) and the header badge use the same unread list. A marked-read letter must not flip back after `advance`.
- Duplicate "A record follows you" in the feed (one from the Milestone entry and one from the Knocking-on entry): de-duplicate the feed by `(eventId, day, title)` in `feedModel.ts` (the engine `ripples` note fires once per conviction; the log copy comes from the milestone side).
- Mood vs stress: `src/ui/frame/words.ts` labels happiness "thriving" at 85+ and stress "in crisis" separately. Show one mood word from both (e.g. thriving only when happiness >= 85 and stress < 40; "in crisis" when stress >= 80), or ask A to add an engine `moodWord(happiness, stress)`.
- Age labels: "Infancy" at 4, "first steps" at 2, "Fetch things and be useful" at 1 come from UI copy; align them with `stageForAge` (early childhood 0–5, childhood 6–12, adolescence 13–17).
- "The Pile-on" (`daily_d_pile_on` in `content/events/daily_pulse_2020s.json`): verify the choice label shown matches the outcome text; the content pairing is C's lane, send C the mismatch if the content itself is off.

### 2026-12-19 — Engine side of A-PT-08 completed; partial-row engine helpers (PR #14)
- Letters: use `markInboxRead(sim, read, id?)` and `unreadMailCount(sim)` from `src/engine/desk.ts` for Desk toggles and every badge. `log()` now writes one entry per headline per day, so "A record follows you" cannot appear twice.
- Mood/age words: use `moodWord(player)` and `ageWord(age)` from `src/engine/stateWords.ts`. `moodWord` never returns thriving when stress is 80+; `ageWord(4)` is Child, `ageWord(2)` is Toddler, `ageWord(1)` is Baby. B replaces the local word tables with these.
- A-PT-05 helpers: `dedupePeople`, `relationLabel`, `friendStanding` in `src/systems/people.ts`; use them for the People list and friend rows.
- A-PT-06 helpers: `householdNetWorth(sim)` in `src/systems/estate.ts` (one total including the portfolio) and `shortfall(target, money)` in `src/engine/money.ts`; use them for the Money page and Business shortfall text.
- A-PT-09: `neighbourhoodProfile` now gives each named district its own rent, transport, opportunity, crime and housing-access values (`src/world/neighbourhoods.ts`); the map UI should show those values instead of one shared description. Sourced district data still comes from C-PT-05.
- A-PT-10: `eraLabel` in `src/minigames/factory_conveyor/skins.ts` shows the real decade for 2030 and later (2042 → 2040s) while keeping the newest scanner skin; `eraPalette(year)` gives the fallback palette.
- For C: the early-years choice label "Fetch things and be useful" still appears at age 1 in content; move it to age 2+ or change the wording. Check "The Pile-on" choice/outcome copy in `daily_d_pulse_2020s.json` as well (engine mapping now tested).

### 2026-12-19 — A-PT-09 / A-PT-10 observer and PR links
- A-PT-09 PR #15 (`feat/a-pt-09`, base `feat/a-pt-08`); A-PT-10 PR #16 (`feat/a-pt-10`, base `feat/a-pt-09`).
- Observer after the A-PT-09 district profiles: `npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo` exit 0; mean lifespan 72.8, median 75, 49.0% ever married, 0.27 descendants, 4.5% wills; 675/892 events fired, 0.00 unresolved placeholders.
- A-PT-08 engine completion and partial-row helpers are in PR #14 (`feat/a-pt-08`).

### 2026-12-19 — A-PT-05/A-PT-06 helper fixed lines; A-PT-09 data status
- PLAYTEST_BUGS now records the A-PT-05 helper (`src/systems/people.ts`) and A-PT-06 helpers (`householdNetWorth`, `shortfall`) carried in PR #14 under their own rows.
- A-PT-09 (PR #15) uses modelled district baselines in `src/world/neighbourhoods.ts` until C-PT-05 lands. For C: the sourced district pack should replace these values for London and New York (rent, transport, opportunity, crime exposure, housing access); the engine hook is `DISTRICT_CHARACTER` / `districtExtra` in `src/world/neighbourhoods.ts`.

### 2026-12-20 — A-M2-01 audit (PR #17)
- `docs/agents/AUDIT_M2.md` lists existing inheritance, heir, estate, World State, contact and causality code with file:line, gaps for A-M2-02..08, and the observer baseline. Start A-M2-02 from section 1 and `src/systems/estate.ts:156`.
- For C: intestacy law by era (C-M2-01) is needed for A-M2-02; current engine fallback is living children only, split equally.

## For the owner

## Agent B — round 2 handoff (feat/b-round2)

Branch: `feat/b-round2` (pushed). PR create link: https://github.com/snoah986/lifespan/pull/new/feat/b-round2 (no `gh` CLI/token on the machine, so the PR was not created by tooling).

All unblocked lane B rows are in REVIEW: B-PT-01..09, B-LP-02/03/05, B-S-01..05. B-LP-01/04 stay BLOCKED(X-LP-01). B-M2-01 is BLOCKED(A-M2 not delivered).

For Agent A / engine:
- `src/notable/engine.ts` still appends `(Score N.)` to generated result text (~lines 251, 267). UI strips it at display; remove at source when convenient.
- Money large-figure rounding rule (A-PT-06) was absent; B used compact `formatMoney` and `−£` signs.

For Agent C:
- No content files were touched. The glossary in `src/ui/frame/glossary.ts` uses plain words; content grammars can align health/relationship words with it.

Notes:
- UI checks are vitest markup/source tests only; Playwright is not installed and no browser visual pass was done. UI should be eyeballed at 1920×1080 and 2560×1440 with mouse, keyboard and gamepad in Electron before merge.
- New tests: `src/ui/frame/renderImmediacy.test.ts`, `src/ui/moneyDisplay.test.ts`, `src/ui/frame/railNav.test.tsx`, `src/ui/popups.test.tsx`, `src/ui/childScreens.test.tsx`, `src/ui/schoolScreen.test.tsx`, `src/ui/frame/startScreen.test.tsx`, `src/minigames/factory_conveyor/readability.test.ts`, `src/ui/smallText.test.ts`, `src/ui/lifePages.test.tsx`, `src/audio/audio.test.ts`, `src/ui/standing.test.tsx`.

## For A
### Business redesign — A-BZ-01 systems API (19 Dec 2026)
Systems implementation is on branch `codex/business-redesign` in its own worktree. The UI lane can use:
- `businessLocationOptions(sim, city?)` for neighbourhood choices on the current dated city map. Each item has `city`, `neighbourhood`, `rent` (`lower | typical | higher`) and `customerFlow` (`quiet | steady | busy`).
- `foundBusiness(sim, name, sector, capital, neighbourhood?)` to start in a selected current-city neighbourhood. The optional location defaults to the player's neighbourhood; invalid/off-map names are rejected.
- `businessMonthlyProjection(sim, companyId)` for an RNG-free preview with `revenue`, `costs`, `profit`, `rent` as `Money`, plus `city`, `neighbourhood`, `customerFlow`, and `rentLevel`. Its calculation is shared with the monthly business tick (supplier disruptions are only rolled during the tick).
- `BusinessCompany.businessType` (`local | franchise | startup | property | large_company`) and `neighbourhood` are saved; older saves get safe inferred/default values during load.

`tickBusinesses` remains the single monthly business tick. This slice changes the core business ledger and event-created business records only; no UI, minigame, or minigame bridge files were changed. Verification: focused business suite 16/16; full suite 156 files / 1,300 tests passed; typecheck, content validation, build, and 200-life observer passed. Observer: 42.5% ever married; 0 missing text; 679/892 content events fired. Build retains the existing large-chunk warning.

### Business shared action flow (20 Dec 2026)
`src/world/business.ts` now sends every public company/portfolio mutation through `resolveAction` (`system: business`), including founding from a business story card, company controls, trading, and the automatic monthly update. Failed actions are recorded and filed as warning Inbox entries; monthly ticks always enter action history and only send an Inbox note when a supply issue, quarter close, or option expiry needs attention. Custody-manager decisions use the same route as NPC decisions. `src/world/cityEconomy.ts` seeds city-sector wage context from dated earnings, records action-linked business shocks, and applies their output/jobs/confidence effects gradually on later monthly ticks. `GameState.worldEconomyTickMonth` and `worldEconomyShockProgress` are optional for old-save compatibility.

Freebuff can keep the existing UI calls: public signatures are preserved. The shared action record and Inbox can be read with `actionFlow(sim)` / `actionInbox(sim)` from `src/engine/actions.ts`. Notable-person contract offers remain the separate A-BZ-04 milestone; no contract UI should call `src/minigames/` directly or create a second business ledger.

### 2026-12-21 — A-M2-04 family handover fields (for B)
- `state.family?: FamilyState` (`src/engine/state.ts`, logic in `src/systems/family.ts`) holds the family name across generations. Use `readFamily(state)` (pure, returns defaults for old saves/fresh lives) to show it. Fields: `reputation` (0–100), `tags` (content reputation tag ids plus `family_criminal_record`, `family_scandal`, `family_office`, `family_fame`, `family_underworld`, `family_service`, `family_intelligence`), `debt` (`Money`, unpaid debt the heir carries) and `handovers` (newest last; each row has `day`, `from`, `to`, `generation`, `wealth`, `keptAssets`, `debts`, `grudges`, `favours`, `reputation`, `tags`, `neighbourhood`, `socialClass`).
- `heirPreview(sim)` and `HeirPacket` (`src/systems/memoir.ts`) now also return `familyReputation`, `familyTags`, `debts` and `favours`; existing fields are unchanged.
- The heir's `player.flags` starts with carried `family_*` and `legacy_title_*` flags; `player.reputationTags` starts with the carried content tag ids. `LegacyRecord` gains optional `familyStanding`, `familyTags` and `familyDebt`.
### 2026-12-21 — A-M2-05 heirlooms (for B and C)
For B (`src/ui/`):
- `state.heirlooms?: Heirloom[]` (`src/engine/state.ts`): each has `id`, `name`, `kind` (`ring | watch | jewellery | medal | book | tool | furniture | tape | badge | vehicle | weapon | other`), `value` (`Money`), `ownerId`, `ownerName`, `since`, `provenance` (oldest first: `day`, `kind` (`made | bought | gifted | inherited | bequeathed | pawned | sold | lost | stolen | recovered | event`), `ownerId`, `ownerName`, optional `fromId`, `fromName`, `note`) and optional `bequestTo`.
- Use `playerHeirlooms(sim)` from `src/systems/heirlooms.ts` for the player's objects; `HEIRLOOM_KIND_LABELS` maps kinds to plain words. `bequeathHeirloom(sim, heirloomId, toId?)` sets/clears the will bequest and returns one sentence; `willPreview(sim).heirlooms` lists each item with `toId`/`toName`.
- Chronicle/Desk: `recordHeirloomEvent` adds history rows; `LegacyRecord.heirloomIds` lists the ids each heir received.
For C (`content/`):
- Events and grammar can read `{{heirloom.name}}`, `{{heirloom.kind}}`, `{{heirloom.owner}}`, `{{heirloom.owners}}` (number of provenance rows) and `{{heirloom.value}}`. The engine creates one family keepsake at birth and a wedding ring on marriage; a content `heirloom` effect for event-created objects would be a new contract and needs the owner's approval.
### 2026-12-21 — A-M2-06 Contacts & Leverage book (for B)
- `state.contacts?: ContactsBookState` (`src/engine/state.ts`): `contacts` (npc id → `ContactRecord` with `npcId`, `name`, `relation`, optional `knownFor` (public occupation or relation), `favour`, `grudge`, `alive`, dates, `leverage: LeverageEntry[]`), `calledIn`, `dirtFound`, plus cooldown maps. Hidden traits are never stored in it.
- `contactRows(sim, { sort?: 'name' | 'favour' | 'grudge' | 'leverage', includeDead?: boolean })` in `src/systems/contacts.ts` returns the book rows (`npcId`, `name`, `relation`, `knownFor?`, `favour`, `grudge`, `alive`, unspent `leverage`, `leverageCount`, `lastTouchedDay?`, `metDay?`). `favour` is what they owe the player; `grudge` is what they hold against the player.
- Actions (each returns an `ActionResolution` with `outcome?.text` and files an Inbox entry): `callInFavour(sim, npcId)`, `digForDirt(sim, npcId)`, `useLeverage(sim, npcId, leverageId?)`. They resolve through `life.*` in the shared action flow; read `resolution.outcome?.ok`, `.outcome` (`favour_called`, `dirt_found`, `nothing_found`, `leverage_used`, `refused`) and `.text`.
- `LEVERAGE_KIND_LABELS` maps leverage kinds to plain words; `recordLeverage` adds rows from other systems.
### 2026-12-21 — A-M2-07 cross-generation causality (for B)
- `state.ancestors?: AncestorRecord[]` (`src/engine/state.ts`) holds each dead ancestor's key public events (`id`, `day`, `age`, `kind`, `title`, `text`, `significance`, optional `eventId`, `npcIds`, `causes`). `buildChronicle(state)` now also returns `ancestors` and its `causality[].causes[]` rows may carry `ancestor` (name) and `generation` when the cause is an ancestor's event. Existing cause rows are unchanged.
- `ChronicleView.tsx` can show `x.ancestor` when present and list `c.ancestors` in a family-record section; no engine call is needed beyond `buildChronicle`.
- `resolvePath` reads `ancestor.name`, `ancestor.relation`, `ancestor.generation`, `ancestor.events` for content conditions/text.
### 2026-12-21 — A-M2-08 sealed ancestor folder (for B)
- `state.sealedAncestors?: SealedAncestorFolder[]` (`src/engine/state.ts`): each folder holds `id`, `name`, `relation`, `generation`, `sealedDay`, `lifespan`, `obituary`, `infobox`, `sections`, `timeline`, `causality`, `hiddenTraits`, `score` and `readOnly: true`. Every folder is a snapshot of a dead ancestor's Chronicle, added on death and carried, cloned, into later generations.
- Use `sealedAncestorList(state)` from `src/systems/ancestorFolder.ts` for the Desk list (newest first: `id`, `name`, `relation`, `generation`, `lifespan`, `sealedDay`, `readOnly`). Call `openSealedFolder(state, id)` to read one; it returns a copy, so render it read-only and never write back. `sealedAncestorsOf(state)` returns the raw saved folders.
- The snapshot carries the same shapes as `buildChronicle(state)` (`Chronicle`), so existing Chronicle presentation pieces can render it with no changes.


### 2026-12-22 — A-S-01 events that never fire (for C)
- The list is in `docs/agents/NEVER_FIRING.md`. Start with its first section; the second is mostly events for paths the automated players seldom reach.

### Crime: postcode feuds (codex/world-depth)
- Engine data is on `state.streets.postcodeFeuds` (optional; old saves remain valid). Each row has `id`, `startedDay`, `homeArea`, `rivalArea`, `peerIds`, `status` (`tension | feud | cooling | ended`), `intensity`, `playerStance`, `rideoutCount`, `incidentIds`, and optional `lastIncidentDay`.
- `state.streets.rideouts` (optional) records `day`, `feudId`, `joined`, `sloppy`, `outcome`, and optional `incidentId`. A violent rideout creates a reported `Incident`; sloppy participation creates a witness or recording evidence item. Monthly investigation can turn it into a `CourtCase`; the shared action flow adds it to Inbox and history.
- Generic event cards already present school and rideout decisions. For the Crime page, show active feud status and rival area, a compact rideout history, and linked incidents/cases. Do not expose hidden NPC traits or imply a child is automatically gang-affiliated. No new contract fields are required.

### Health conditions (codex/health)
- The validated pack is `content/health/conditions.json`: 50+ injuries and 20+ illnesses. Recovery windows and the illness-roll rate are low-confidence game tuning, not medical advice or real prevalence figures.
- Use `healthConditionRows(sim)` for the Health page. It returns plain names, recovery wording, work/sport restrictions, treatment selected and a plain lasting-effect line; it does not expose raw severity values.
- `healthConditionCard(sim, episode)` is the existing care choice card. Choices resolve through `resolveHealthConditionChoice`; costs and broad wait estimates are available from `healthTreatmentCost(sim, 'clinic' | 'hospital')` and `healthCareWaitDays(sim)`.
- `startHealthCondition(sim, conditionId)` is the API for a future injury or illness aftermath. `healthConditionStopsWork`, `healthConditionStopsSport` and `healthConditionRecoveryDays` let career, football and military systems gate duties without reading save internals.
- The monthly illness check and recovery run from `Game.step`. Work and sick-pay hooks are connected. Claude should wire `healthConditionStopsSport` and `healthConditionStopsWork` into the football and service posting handlers; Codex did not edit those Claude-owned files on this branch.

### Family planning (codex/family-planning)
- Build the family page from `familyPlanningView(sim)`, `resolveFamilyPlan(sim, 'trying' | 'wait' | 'done')`, and `resolveBabyName(sim, firstName)` in `src/systems/partner.ts`. The first choice means try for a child; wait and done are distinct plans. Plan and name choices go through `life.family_plan` / `life.family_name` and create Inbox entries.
- The view returns the partner's name, the agreed plan, their known child wish, practical worries, and stable name choices while a baby is expected. One suggestion is marked as the partner's; it is generated from the region and due year. A selected name is saved and used in the newborn NPC, family record, life story and register-office notice.
- Adoption, fostering and clinic applications remain in the existing `topicOf(sim, 'adoption')` / `doOrdinary(sim, deedId)` flow. Clinic pregnancies share the same saved name-choice flow. The UI should show a clear arrival notice from the existing event/Desk flow and link to the new child; Codex did not edit UI files.

### Music releases (codex/music)
- Plan artist releases through `creativeDealOffers(sim)`, `creativeCollaborators(sim)`, `musicReleasePlatforms(sim)` and `resolveCreativeProjectPlan(sim, input)` in `src/paths/fame.ts`. A release plan is validated and saved through the shared `fame.plan_creative_project` action and Inbox.
- The three offers state the cash advance, artist royalty share, who owns the recording and term. Named collaborators must be living people already known to the character. Outlets come from the active city/era music-scene pack.
- Taking a supported Fame work action consumes the plan. Release records keep the outlet, collaborator and rights term; a collaborator's relationship responds to the result, and label-owned work stops paying the character after its term. The existing `ProjectStudio` UI still writes `creativeProject` directly; Claude should switch it to `resolveCreativeProjectPlan` and render these helper results. No UI file was changed here.

### London Region (`codex/london-region`)
- `src/data/london.ts` exposes Dartford (Kent), Basildon (Essex), Watford (Hertfordshire) and Luton (Bedfordshire), with modelled house-price discounts, broad central-London rail-time estimates, fare shares and nearby-work categories.
- `src/systems/homeMarket.ts` adds eight house listings without changing the original London listing slots or their RNG keys. The home page shows the town, county, estimated travel time, modelled weekly fare and nearby work before a move; `week.ts` counts the five-day return commute in weekly work hours and adds a small monthly stress cost. While employed from one of these towns, `finance.ts` also includes the estimated weekly rail fare in household costs.
- For the full playable commute, Claude owns `src/world/places.ts` and `src/systems/city/journey.ts`: add dated town coordinates/distances and use the regional route data there. The job market has no saved job location, so these local-work categories are currently information only; local job offers and location-adjusted pay still need a job-market integration in an owned lane.
- Times, fares, discounts and job categories are low-confidence game estimates, not historical or current quotations. Existing London neighbourhood lists and their seeded rolls were not changed.
