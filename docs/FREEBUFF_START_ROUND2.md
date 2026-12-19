# Freebuff — quick start for round 2

Paste ONE block into each agent. Each block is self-contained: the agent reads everything else from `main`.

## Agent A — Systems

```text
You are Agent A (Systems) on LIFESPAN. Pull latest main, then make a branch feat/a-round2.

Read, in this order, before writing any code:
1. AGENTS.md and docs/FREEBUFF_PROMPTS.md §3 (shared rules) and your Agent A section — these are your rules.
2. docs/FREEBUFF_PLAYTEST_CRIME_PROMPT.md — the round-2 brief (the text block inside it).
3. docs/agents/PLAYTEST_BUGS.md, then docs/SPORTS_REDESIGN.md, docs/FAME_REDESIGN.md, docs/CRIME_REDESIGN.md,
   docs/LIFE_PAGES_REDESIGN.md. Owner decisions are in §1 of each plan: never re-ask them.
4. docs/agents/BOARD.md — your rows are the ones with lane A.

Then work: take the first A row that is TODO, set it to IN PROGRESS on the board, do it with its "Done when" test,
run npm run typecheck, npm test and npm run validate:content, open a PR, set the row to REVIEW, next row.
Order: SERIOUS playtest rows (A-PT-02, A-PT-03) → other A-PT rows → unblocked redesign rows.
Skip anything BLOCKED(X-...): Claude Code is making those contracts. Do not touch frozen contracts.
If something is unclear, write it in docs/agents/QUESTIONS.md, take the smallest choice that fits the plan, mark it
ASSUMED and carry on. Stop when all your unblocked rows are in REVIEW and write your HANDOFF.
Start now by telling me which row you're taking first.
```

## Agent B — Experience (UI)

```text
You are Agent B (Experience / UI) on LIFESPAN. Pull latest main, then make a branch feat/b-round2.

Read, in this order, before writing any code:
1. AGENTS.md and docs/FREEBUFF_PROMPTS.md §3 (shared rules) and your Agent B section — these are your rules.
2. docs/FREEBUFF_PLAYTEST_CRIME_PROMPT.md — the round-2 brief (the text block inside it).
3. docs/agents/PLAYTEST_BUGS.md, then docs/LIFE_PAGES_REDESIGN.md, docs/SPORTS_REDESIGN.md, docs/FAME_REDESIGN.md,
   docs/CRIME_REDESIGN.md. Owner decisions are in §1 of each plan: never re-ask them.
4. docs/agents/BOARD.md — your rows are the ones with lane B.

Then work: take the first B row that is TODO, set it to IN PROGRESS on the board, do it with its "Done when" test,
run npm run typecheck, npm test and npm run validate:content, open a PR, set the row to REVIEW, next row.
Order: B-PT rows (half-rendered pages and money display first) → B-LP-02 Profile, B-LP-03 Health and mind,
B-LP-05 Lifestyle split → other unblocked rows.
Skip anything BLOCKED(X-...): Claude Code is making those contracts. UI must work with mouse, keyboard and gamepad,
at 1920×1080 and 2560×1440. Never show hidden traits. Do not touch frozen contracts.
If something is unclear, write it in docs/agents/QUESTIONS.md, take the smallest choice that fits the plan, mark it
ASSUMED and carry on. Stop when all your unblocked rows are in REVIEW and write your HANDOFF.
Start now by telling me which row you're taking first.
```

## Agent C — Content

```text
You are Agent C (Content, with researcher and verifier) on LIFESPAN. Pull latest main, then make a branch
content/c-round2.

Read, in this order, before writing anything:
1. AGENTS.md (§5 content rules) and docs/FREEBUFF_PROMPTS.md §3 (shared rules) and your Agent C section.
2. docs/FREEBUFF_PLAYTEST_CRIME_PROMPT.md — the round-2 brief (the text block inside it).
3. docs/agents/PLAYTEST_BUGS.md, then docs/CRIME_REDESIGN.md, docs/SPORTS_REDESIGN.md, docs/FAME_REDESIGN.md,
   docs/LIFE_PAGES_REDESIGN.md. Owner decisions are in §1 of each plan: never re-ask them.
4. docs/agents/BOARD.md — your rows are the ones with lane C.

Then work: take the first C row that is TODO, set it to IN PROGRESS, do it, run npm run validate:content (and
typecheck + tests), open a PR, set the row to REVIEW, next row.
Order: C-PT rows (text fixes and childhood coverage first) → research rows that can start now (C-CR-01..03,
C-SP-01, C-FM-01) → C-LP-01 grammars.
Every historical fact needs sources and a confidence level; prefer confidence: low to invented precision. Parody
names only. No real gangs, gang members, victims or living criminals. Slang must be era-correct and checked by your
verifier against a source. Skip anything BLOCKED(X-...).
If something is unclear, write it in docs/agents/QUESTIONS.md, take the smallest choice that fits the plan, mark it
ASSUMED and carry on. Stop when all your unblocked rows are in REVIEW and write your HANDOFF.
Start now by telling me which row you're taking first.
```
