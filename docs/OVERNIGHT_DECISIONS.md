# Overnight decisions — 2026-12-12

Judgement calls made during the autonomous event-coverage pass by Buffy (Freebuff). `docs/DECISIONS.md` is the
owner's append-only log and was **not** edited. Each entry says what I decided, and why, so the owner can reverse it.

## Process

1. **Branch.** Work is on `claude/eventpass-2026-12-12`, cut from `claude/dazzling-heisenberg-t187q3` at `d729c59`.
   `main`, the other 18 branches and both stashes are untouched. No force-push.
2. **One concern per commit**, pushed every few commits with retries on network failure.
3. **No contract changes.** The event pass is written entirely with existing effect types (`attribute`, `life_stat`,
   `money`, `memory`, `ledger`, `relationship`, `bond`, `set_flag`, `clear_flag`, `follow_up`, `memory_card`) and the
   existing condition language. Nothing in `src/minigames/types.ts`, `eventTypes.ts`, `conditionTypes.ts`,
   `writing/types.ts`, `historyTypes.ts`, `attributes.ts`, `rng.ts`, `money.ts` or `calendar.ts` was modified, so no
   schema regeneration was needed.
4. **Content counts every `stages` entry.** "Eligible events per stage" is counted as the number of events whose
   `stages` array contains that stage, from the loader's parsed map (not raw JSON). This is the same measure the
   brief's before-numbers use (7 / 16 / 58-of-55 / 679-of-659), so before and after are comparable.
5. **Test budgets, not deleted tests.** Where a whole-life test exceeded Windows timing, I raised its explicit
   per-test budget. No assertion, `.skip`, `.only`, `@ts-ignore` or `as any` was added or removed. The birth-to-death
   determinism check still runs in the default `npm test`.

## Content

6. **New packs rather than one giant childhood file.** New adolescence content goes in
   `content/events/adolescence_1.json` and `adolescence_2.json`; new early-childhood and childhood content goes in
   `content/events/early_years_1.json` and `early_years_2.json`, following the existing `kind`/`id`/`events` shape and
   the `<stage>_<n>.json` file-naming convention already in the folder. Additions to `childhood_1.json` are made only
   where an existing event needed a sibling (e.g. more eleven-plus service in one place).
7. **Era gating is explicit.** Any event whose subject matter only exists in part of 1945–2026 carries `years`
   (`ratio`-era: rationing, smog, decimalisation, three-day week, poll tax, first home computer, mobile phones,
   National Curriculum, tuition fees, the internet). Events that are true across the whole window carry no `years`.
8. **Sources and confidence.** Every event that states a historical fact (a date, a policy, a price, a law) carries a
   `sources` entry with a title and a `confidence`. Where a fact is well known but the exact local detail is uncertain
   I set `confidence: medium` or `low` rather than inventing precision. Inert details (weather, a smell, a shop
   window) carry no source — they are not historical claims.
9. **No near-duplicates.** Each new event has its own subject and its own consequence chain. Where two events share a
   setting (school, family money) they differ in the decision being made, not just the nouns.
10. **Dark material stays consequence-first.** Bullying, family breakdown, parental illness and era discrimination are
    written as choices with delayed cost (ledger/grudge, relationship deltas, flags that later events read), never as
    instructions or as flat penalties.

## What I deliberately did not do

11. **Phase 3 (Wave A1 adult housing, extra start years) was not started.** `engine/schooling.ts` locks `buy_home`
    to university, and opening adult rent/buy/mortgage/repossession is a system change (new actions, economic series
    pricing, arrears state, Property tab wiring) with its own tests for a 1970 and a 2020 start. Doing it after a
    large content pass with no reviewer would risk the green branch the brief asks me to keep. Recorded as follow-up
    work in `docs/MORNING_REPORT.md` with the exact entry points.
