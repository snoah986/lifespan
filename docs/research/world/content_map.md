# World grammar rule map — handler lines to text rules (C-WS-03)

This map matches the plain English strings in Agent A's Law, Military and Spy handlers to the grammar rules in
`content/grammar/world_*.yaml`. C owns the packs; A owns the handlers. Change the handler, not the packs.

Branches checked on 20 Dec 2026: `origin/feat/a-ws-07` (`lawBench.ts`, `military.ts`, `spy.ts`, `service.ts`)
and `origin/feat/a-ws-06`/`a-ws-05` (same files). Line numbers can move; handler names and outcome values are the
stable key.

## How to call a rule from a handler

Rules hold static prose and `{{@rule}}` references only, with no data placeholders. Render the rule and add the
data the handler already has (rank, branch, posting label, charge, "needs" list, target):

```ts
import { render } from '../writing/render'; // or renderTemplate(template, ctx) from the handler context

const text = `${rank}, posted to ${first.label}. ${render('{{@military_enlist_line}}', ctx)}`;
```

- `ctx` is the handler's text context (`rules` from the loaded content, `rng`, `date`, `region`, `memory`).
- To pass the existing rule set, use the same context object the rest of the action flow uses.
- After a rule is called from a handler, remove its name from `RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts`
  (the `C-WS-02` and `C-WS-03` blocks). The validator fails on unreferenced rules until then.
- Refusal texts and inbox titles stay in handler code for now. They carry computed numbers (limits, weeks,
  counts) and are not in the packs.

## `src/systems/lawBench.ts` (A-WS-05)

| Handler / field | Current line (feat/a-ws-07) | Use rule |
|---|---|---|
| `ruleCaseHandler` → `courtCase.ruling`, verdict `guilty` (line 120) | "Convicted of {charge}; sentenced to {n} weeks." | Keep the charge and the sentence figure; add `{{@ruling_guilty}}` or use it as the plain-words line beside the figure. |
| `ruleCaseHandler` → `courtCase.ruling`, verdict `not_guilty` (line 122) | "Acquitted of {charge} and discharged." | `ruling_not_guilty` |
| `ruleCaseHandler` → `courtCase.ruling`, verdict `dismissed` (line 124) | "Case dismissed: {charge}." | `ruling_dismissed` |
| `ruleCaseHandler` → `courtCase.ruling`, verdict `settled` (line 125) | "Settled before the court on {charge}." | `ruling_settled` |
| `ruleCaseHandler` → `text` (line 128) | "You rule on {charge}: {ruling}" | Keep the prefix; `ruling` comes from the rule above. |
| `appealHandler` → `courtCase.ruling`, allowed, grounds `sentence` on a conviction (line 160) | "On appeal: sentence reduced." | `ruling_appeal_sentence_reduced` |
| `appealHandler` → `courtCase.ruling`, allowed, conviction quashed (line 165) | "On appeal: conviction quashed; {new verdict}." | `ruling_appeal_conviction_quashed` |
| `appealHandler` → `courtCase.ruling`, allowed, other change (line 165) | "On appeal: appeal allowed; {new verdict}." | `ruling_appeal_overturned` |
| `appealHandler` → `courtCase.ruling`, dismissed (line 174) | "On appeal: {verdict} upheld." | `ruling_appeal_upheld` |
| `appealHandler` → `text` (lines 181–182) | "The appeal succeeds/dismissed on {grounds}: {ruling}" | Keep the grounds and the prefix; append the rule above. |
| `ruleCaseHandler` judge remark (`ruling_judge_remark`) | not called yet | `ruling_judge_remark` (suggested for the bench screen / log). |

Case-file and evidence display rules from C-WS-02 (`case_file_summary`, `case_file_prosecution_line`,
`case_file_defence_line`, `case_file_accused_lawyer_line`, `case_evidence_<kind>` for each `EVIDENCE_KINDS` value)
are ready for the case-file screen and the evidence list; `law.ts` still builds its own lines and can switch to
them when convenient (B-WS-02 uses them on the case screen).

## `src/systems/military.ts` + `src/systems/service.ts` (A-WS-06)

| Handler / branch | Current line (feat/a-ws-07) | Use rule |
|---|---|---|
| `enlistHandler` → `text` (military.ts line 177) | "You enlist in the {branch} as a {rank}, posted to {posting}." | Keep branch, rank and posting; append `military_enlist_line`. |
| `postingHandler` → `text` (line 221) | "Posted to {posting.label}. {posting.note}" | Keep the posting label and note; append `military_posting_line`. |
| `boardHandler` → passed over (line 246) | "The promotion board passes you over. {needs}." | `military_board_passed_over` plus the `needs` list. |
| `boardHandler` → promoted (line 264) | "The promotion board approves your record: you are now a {rank}." | `military_promotion_line` plus the rank. |
| `boardHandler` → command (line 263) | "The board promotes you to {rank}. You now hold command of the {branch} formation." | `military_command_line` plus the rank. |
| `operationHandler` → training via `runServiceOp` (service.ts line 76) | "A rotation on the range and a week of lectures. Nobody shoots at you." | `military_training_line` |
| `operationHandler` → deployment success (service.ts line 88) | "The deployment goes to plan. The plan was written by somebody who was not there." | `military_deployment_good` |
| `operationHandler` → deployment failure (service.ts line 94) | "The deployment goes wrong. You come back with a scar and a report nobody wants to sign." | `military_deployment_bad` |
| `operationHandler` → gathering success (service.ts line 102) | "A source, a receipt and a photograph. The file gets thicker; the source gets nervous." | `military_gathering_good` |
| `operationHandler` → gathering empty (service.ts line 106) | "The meeting is watched. You leave with nothing and a face you will see again." | `military_gathering_empty` |
| `operationHandler` → covert success (service.ts line 117) | "The operation lands. Somewhere a foreign ministry spends the morning denying something it did." | `military_covert_good` |
| `operationHandler` → covert blown (service.ts line 122) | "The operation is blown. The official version is that nothing happened, which is itself a story." | `military_covert_blown` |
| `serviceTick` → leak note (service.ts line 161) | "A leak traces back to your section. The inquiry is internal, which is worse." | `military_leak_line` |
| `serviceTick` → retirement note (service.ts line 165) | "You are retired from active service with a pension and a filing cabinet." | `military_retirement_line` |
| Inbox body for `enlisted` | hardcoded in handler / Inbox | `inbox_body_military_enlisted` |
| Inbox body for `passed_over` | hardcoded in handler / Inbox | `inbox_body_military_passed_over` |
| Inbox body for `operation_done` | hardcoded in handler / Inbox | `inbox_body_military_operation` |
| Inbox existing bodies for posting, promotion, command | `inbox_body_military_posting`, `inbox_body_military_promotion`, `inbox_body_military_command` (C-WS-02) | already in `world_inbox_results.yaml` |

## `src/systems/spy.ts` (A-WS-07)

| Handler / branch | Current line (feat/a-ws-07) | Use rule |
|---|---|---|
| `briefingHandler` → empty board (line 141) | "The board is clear for now." | `briefing_board_clear` (the non-empty list keeps `title (source, difficulty)` formatting in code). |
| Inbox body for `briefing_ready` | list of open taskings | `inbox_body_spy_briefing` |
| `spyMissions` → war mission brief (line 92) | "The war cabinet wants order of battle and supply routes for {target}." | `briefing_mission_war` plus the target name. |
| `historicalMission` → before 1945 (line 35) | "A courier route and a safe house in occupied territory..." | `briefing_mission_history` (years 1939–1944 variant) |
| `historicalMission` → 1945–1961 (Berlin station, line 43) | "Cold War: Berlin station" | `briefing_mission_history` (years 1945–1961 variant) |
| `historicalMission` → 1962–1979 (missile files, line 52) | "Cold War: the missile files" | `briefing_mission_history` (years 1962–1979 variant) |
| `historicalMission` → 1980–1991 (last watch, line 61) | "Cold War: the last watch" | `briefing_mission_history` (years 1980–1991 variant) |
| `historicalMission` → 1992+ (hard target, line 69) | "Modern intelligence: the hard target" | `briefing_mission_history` (years 1992–2026 variant) |
| `spyMissions` → tension mission brief (line 107) | "Tension is {n}. Headquarters wants eyes on {target}..." | `briefing_mission_tension` plus the target (no number in prose). |
| `recruitHandler` → `text` (line 175) | "You recruit {name} as {role}. A real person with a real file..." | `briefing_recruit_asset` plus the name and role. |
| `runMissionHandler` → exposed + unlawful (line 221) | "The operation against {target} is blown. A foreign service has photographs..." | `briefing_debrief_blown_unlawful` plus the target. |
| `runMissionHandler` → exposed + lawful (line 222) | "The operation against {target} is exposed. The asset is burned..." | `briefing_debrief_blown_lawful` plus the target. |
| `runMissionHandler` → success (line 224) | "The operation succeeds. {n} points of intelligence reach the file..." | `briefing_debrief_success` (C-WS-02) and keep the points figure out of prose or in the result line. |
| `runMissionHandler` → failed (line 225) | "The operation fails quietly. No intelligence, a shaken asset..." | `briefing_debrief_failed` |
| `runMissionHandler` → exposure incident `summary` (line 258) | "An espionage operation against {target} was exposed; the asset and a handler..." | `briefing_exposure_incident` plus the target. |
| Existing spy rules from C-WS-02 | opening, cover story, asset note, lawful/unlawful method, debrief success/partial/exposed | in `world_briefings.yaml`; ready for the briefing and debrief screens (B-WS-04). |

## `src/systems/law.ts` (A-WS-04 ladder, already on main)

Checked in `.worktrees/c-ws-03` (commit `42e3648`, main `f199ee7`). Lines are in the current `src/systems/law.ts`.
The rules live in `content/grammar/world_case_files.yaml`.

| Handler / branch | Current line | Use rule |
|---|---|---|
| `reviewEvidence` → `text`, strength 3 (line 219) | "{label}. It is as good as it looked in the index." | Keep the evidence label; append `case_file_review_strong`. |
| `reviewEvidence` → `text`, strength 2 (line 219) | "{label}. Useful, if you can put it in front of the right person." | Keep the label; append `case_file_review_useful`. |
| `reviewEvidence` → `text`, strength 1 (line 219) | "{label}. Thin, and getting thinner." | Keep the label; append `case_file_review_thin`. |
| `chooseTactic` → settle (line 230) | "You open a settlement conversation. The other side pretends to be surprised." | `case_file_tactic_settle` |
| `chooseTactic` → plea (line 231) | "You advise a plea. The client wants to know what it costs, and the answer is not only money." | `case_file_tactic_plea` |
| `chooseTactic` → trial (line 232) | "You set the case down for trial. The diary fills with the date." | `case_file_tactic_trial` |
| `handleWitness` → call (line 242) | "You put the witness in the box and let them talk. It is a gamble with a transcript." | `case_file_witness_call`; keep the tags in code. |
| `handleWitness` → discredit (line 247) | "You go after the witness's character. It may work; it will be remembered." | `case_file_witness_discredit` (names the ethics cost and the memory); keep the tags. |
| `handleWitness` → skip (line 249) | "You leave the witness alone. Quiet, safe and sometimes the right answer." | `case_file_witness_skip`; keep the tags. |
| `useLeverage` → legal (line 261) | "You buy the expert opinion. It says what you need it to say, within the law." | `case_file_leverage_legal`; keep the tags. |
| `useLeverage` → aggressive (line 267) | "You lean on the other side's timetable. It works, and somebody makes a note." | `case_file_leverage_aggressive` (names the ethics and heat cost); keep the tags. |
| `useLeverage` → bribe (line 274) | "Money changes hands in a way that leaves no receipt and one witness." | `case_file_leverage_bribe` (names exposure and a tribunal or court risk); keep the tags. |
| `resolveLawCase` → `outcome`, plea (line 329) | "A plea on reduced terms. The client gets a shorter sentence and a longer memory." | `case_file_result_plea` |
| `resolveLawCase` → `outcome`, settled (line 331) | "A settlement, signed in a room without windows. Nobody wins, which is what a settlement is." | `case_file_result_settled` |
| `resolveLawCase` → `outcome`, won (line 333) | "The verdict comes back your way. The fee clears; the client shakes your hand." | `case_file_result_won` |
| `resolveLawCase` → `outcome`, lost (line 334) | "The verdict goes against you. The fee is reduced and the loss goes in the file with your name on it." | `case_file_result_lost` |
| `resolveLawCase` → disbarment headline body (line 322) | "{firstName} {surname} is struck off the roll after a tribunal into the handling of a case." | Prefix the player's name to `case_file_result_struck_off` (the variants start with "is struck off..."). |

## Not in this map

- Refusal texts (`return { ok: false, ... }` in `law.ts`, and `refuse(...)` in all three handlers) stay in code.
  They are short phrases with computed limits.
- Result tags in `law.ts` (`Score +`, `Reputation +2`, `Exposure +12` and similar) stay in code: they carry
  computed figures.

## Allowlist status

`RUNTIME_GRAMMAR_ROOTS` in `src/content/parse.ts` lists the 69 C-WS-02 rules, the 29 C-WS-03 handler rules and the
18 C-WS-03 `law.ts` case-file rules (116 world rules in total). Remove each rule from the allowlist when its
handler call lands. When all are wired, the world blocks come out and the validator proves every rule is used.
