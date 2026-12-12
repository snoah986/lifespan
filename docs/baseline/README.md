# Baseline artefacts — 2026-12-12

Captured during the event coverage pass on `claude/eventpass-2026-12-12`.

| File | What it is |
|------|------------|
| `observe-500-d729c59.txt` | `npm run observe -- --lives 500 --seed observer` against the content tree of `d729c59` (the branch point). Produced with `--content` on an extracted copy of that tree (`git archive d729c59 content`); the engine is the current one, which differs only in two optional event fields. |
| `observe-200-after.txt` | `npm run observe -- --lives 200 --seed observer` on this branch, after the event pass. |

A 200-life run against the old content tree, for a like-for-like pair, was started twice and did not finish inside the
machine's patience; the 500-life run above is the before sample, and `docs/MORNING_REPORT.md` says so where it compares.

Content validation before the pass: 34 event packs, 714 events, 0 errors. After: 72 files across all pack kinds,
852 events, 0 errors. Both runs of `npm run validate:content` exited 0.

Every run used the default persona policy in `tools/observer.ts`: each life exercises one newer system so the sample
covers paths, business, fame, politics, justice and property rather than only the core loop.
