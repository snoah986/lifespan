# LIFESPAN UI design (owner-approved, 18 Dec 2026)

This replaces the "Midnight Command" shell. The owner made every decision below in a question-by-question review.

## Identity

- **Signature: depth.** LIFESPAN aims to be the most detailed life sim ever made. The UI is a file on a whole life: lots
  of files, lots of detail, all reachable.
  - **Profiles for everything.** Every person, employer, school, home, neighbourhood and event has a profile page. Any
  name anywhere opens it.
  - **Drill-down on everything.** Each number opens into a breakdown, then a history chart, then the raw record.
- **Colour.** A deep neutral dark base, with one accent colour per section so you always know where you are:

  | Section | Accent |
  | --- | --- |
  | Feed | ivory |
  | You | cyan |
  | People | rose |
  | Work | amber |
  | Money and Home | green |
  | Paths | red |
  | World | blue |
  | Map | violet |
- **Type.** A literary serif (Newsreader) for story text, decisions and headings. A clean sans (Inter) with tabular
  figures for data, tables and menus. Both are bundled so the game works offline.
- **Stats are words first.** Every stat shows a specific word tied to its number range ("in good health",
  "strained"), with a small bar. The exact number appears on hover or focus and in the drill-down. The word bands live
  in one module so they are consistent everywhere.
- **Motion.** Lively throughout: panels slide, numbers count, the feed animates in, cards and outcomes get cinematic
  moments. A *Reduce motion* setting turns it all off.
- **Density.** Balanced, with a UI size setting (small, medium, large).

## Screens

1. **Start page.** A plain 4K universe background, procedural stars and nebula drawn at device resolution. In the
   centre is **Start Life**. Under it, **Continue** appears only when a saved life exists, then **Settings**.
2. **New life: a descent from space.** Each step zooms closer:
   1. **When:** the stars. Each start year is a star.
   2. **Where:** Earth turning. London or New York.
   3. **Who:** the city at night. Background, family class, sex.
   4. **Meet them:** a lit window on a street, with four babies and their portraits. Pick one.
3. **Play frame.**
   - A left rail with grouped sections: Feed, You, People, Work, Money and Home, Paths, World, Map. Sub-pages sit
     inside each group. A path only appears once the life has it.
   - **Feed (home).** A running feed of what happened and what needs you: letters, offers, bills, news, milestones.
     Beside it are a compact you-panel and the living street scene.
   - **The clock.** A circular day and season dial in the corner. Tap to step to the next event. Hold to fast-forward
     until something needs you. A small menu offers month and year. On gamepad, tap or hold one button.
4. **Decisions are cinematic and full-screen.** The street scene fills the screen behind a title-card line (date,
   place, age), the title, the story and big choices. The screen also shows:
   - **who's involved:** portraits that open profiles;
   - **what each choice risks:** money, relationship, health, heat and so on, without giving away the result;
   - **the aftermath beat:** the outcome fades in, and the stats that changed tick up or down before you return.
5. **Map mode.** A full-screen schematic city map you switch to, with these layers:
   - where to live (prices, rent or buy);
   - your businesses;
   - your people;
   - crime turf, police heat and political seats;
   - lifestyle and services (nightlife, football grounds, hospitals, courts, prisons, your property).
   It stays a life sim, not a strategy game.
6. **Paths take over.** Football, the crime syndicate, Politics, the Crown, Law, Founder, Finance, Studio and Service
   each switch the whole game into that path's own look, like a game within the game. Leave to return.
7. **Chronicle: the complete file.** At death the whole life's file opens: the final profile, every relationship, job
   and home, charts of money and health across the life, and the hidden traits, revealed here and only here.

## Portraits

Every person has a procedural, illustrated portrait built from parts: face shape, features, hair, skin and era
clothing. It ages across their life. Family members share skin tone and some features. The portrait is generated as
SVG by a pure, deterministic function of the person's id, sex, age, family and era. No randomness at runtime, and no
gameplay RNG.

## Rules that still apply

These come from AGENTS.md:

- Only visible attributes appear in live UI.
- Money is shown only through `formatMoney`.
- Cosmetic randomness is hash-based and never uses a gameplay RNG stream.
- Full gamepad and keyboard navigation everywhere.

## Where each piece lives

| Screen | Files |
|--------|-------|
| Tokens, section colours, UI size, motion | `src/ui/frame/theme.css`, `frame.css`, `uiSettings.ts` |
| Start page, settings, descent | `StartPage.tsx`, `Descent.tsx`, `Universe.tsx`, `universePaint.ts` |
| Rail, feed, you-panel, clock | `Rail.tsx`, `sections.ts`, `Feed.tsx`, `feedModel.ts`, `YouPanel.tsx`, `Clock.tsx` |
| Words for numbers | `words.ts` |
| Decisions | `Decision.tsx` |
| Profiles and drill-downs | `Profiles.tsx`, `dossier.ts` |
| Portraits | `src/render/portrait/index.ts`, `Portrait.tsx` |
| Map mode | `src/ui/map/MapMode.tsx`, `cityMap.ts` |
| Path takeovers | `PathTakeover.tsx` (per-path looks at the end of `frame.css`) |
| Chronicle | `src/ui/ChronicleView.tsx`, `chronicleFile.ts` |
