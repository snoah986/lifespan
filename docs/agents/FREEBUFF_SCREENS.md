# Freebuff: three screen jobs

Every step below was tried on this branch and worked. Copy the code exactly. Do not improve it, add to it or tidy
anything nearby.

**Files you may change, and no others:** `src/ui/frame/pageHeroModel.ts`, `src/ui/frame/pageHeroModel.test.ts`,
`src/ui/WeekPages.tsx`, `src/ui/GlossaryPage.tsx`, `src/ui/Play.tsx`, `src/audio/AudioSettings.tsx`,
`src/systems/goods.ts`, `src/ui/fame/ShopPage.tsx`.

## Start

```bash
git fetch origin
git checkout -b feat/page-banners origin/claude/pensive-ptolemy-tp1kae
npm ci
npm run typecheck
```

If `git status` shows files you did not change, or typecheck fails before you start, **stop and report it**. Do not
delete or undo anything.

## Job 1: a banner on eight pages that have none

Most pages open with a wide coloured banner. Clubs, Job market, Health and mind, Shop, Phone, Claims, Settings and Help do not.

1. Open `src/ui/frame/pageHeroModel.ts`. Near the bottom find:

```ts
    default:
      return undefined;
```

   Replace those two lines with:

```ts
    case 'clubs':
      return { kicker: 'Work & school', title: 'Clubs, sport and music', line: 'Each one takes hours every week. The good ones open doors later.', facts: [], faces: [] };
    case 'market':
      return { kicker: 'Work & school', title: 'Job market', line: 'One application a month. Years in a trade open its better jobs.', facts: [], faces: [] };
    case 'health':
      return { kicker: 'You', title: 'Health and mind', line: 'How the body is holding up, and what is going on above it.', facts: [], faces: [] };
    case 'shop':
      return { kicker: 'Money & home', title: 'Shop', line: 'What the shops near you have, at this year’s prices.', facts: [], faces: [] };
    case 'phone':
      return { kicker: 'Public life', title: 'Phone', line: 'What is in your pocket, and who has been trying to reach you.', facts: [], faces: [] };
    case 'claims':
      return { kicker: 'Government & law', title: 'Claims and courts', line: 'What was done to you, and what the law might do about it.', facts: [], faces: [] };
    case 'settings':
      return { kicker: 'Explore', title: 'Settings', line: 'How the game stops, sounds and saves.', facts: [], faces: [] };
    case 'help':
      return { kicker: 'Explore', title: 'Help and glossary', line: 'What the words mean, and which keys do what.', facts: [], faces: [] };
    default:
      return undefined;
```

2. Open `src/ui/frame/pageHeroModel.test.ts`. Find `const PAGES: PageId[] = [`. Add these at the end of that list:
   `'clubs', 'market', 'health', 'shop', 'phone', 'claims', 'settings', 'help'`.
3. Open `src/ui/WeekPages.tsx`, function `ClubsPage`. Delete these three lines, because the banner now says it:

```tsx
      <PanelHead kicker="After the bell" title="Clubs, sport and music">
        <p className="meta">Each one takes hours every week. The good ones open doors later.</p>
      </PanelHead>
```

   Leave the other `PanelHead` lines in that file. Keep the import.
4. Open `src/ui/GlossaryPage.tsx`. Change `<h1>What the words mean</h1>` to `<h2>What the words mean</h2>`. Do not delete it: a test needs it.

**Right:** each of the eight pages has exactly one banner at the top, the same shape as the one on Money.
**Wrong:** two big titles on one page; a banner on the Feed, the map or Crime.

## Job 2: Settings in three panels

1. Open `src/ui/Play.tsx`. Find `function Settings(`.
2. Delete everything from `<PanelHead kicker="Settings" title="How you play" />` down to the line **before**
   `<UpdatesPanel beforeInstall={onChange} />`. Keep `<div className="settings">` above and `<UpdatesPanel ... />` below.
3. Put this in the gap:

```tsx
      <Group title="Stop fast-forward for" meta="Untick what you would rather sleep through">
        {(Object.keys(INTERRUPT_LABELS) as (keyof typeof INTERRUPT_LABELS)[]).map((k) => (
          <label key={k} className="toggle">
            <input data-nav type="checkbox" checked={s.settings.interrupts[k]} onChange={(e) => { s.settings.interrupts[k] = e.target.checked; onChange(); }} />
            {INTERRUPT_LABELS[k]}
          </label>
        ))}
      </Group>
      <Group title="Sound and screen">
        <AudioSettings />
        <label className="toggle">
          <input data-nav type="checkbox" checked={fullscreen} onChange={(e) => onFullscreen(e.target.checked)} />
          Full screen (F11 on the keyboard)
        </label>
        {s.fameLayer && (
          <label className="toggle">
            <input data-nav type="checkbox" checked={s.fameLayer.overlayOn} onChange={(e) => { s.fameLayer!.overlayOn = e.target.checked; onChange(); }} />
            Show the fame frame and headlines
          </label>
        )}
      </Group>
      <Group title="This game" meta={s.mode === 'ironman' ? 'Ironman: saved after every move' : 'Free save'}>
        <button data-nav type="button" onClick={onQuit}>Save and return to title</button>
      </Group>
```

   `Group` is already imported. `PanelHead` is still used elsewhere in the file: keep the import.
4. Open `src/audio/AudioSettings.tsx`. Keep `<h2>Sound</h2>`: the start screen uses it. Change only the text of the
   `<p className="meta">` line to: `A sound for each card, choice and result, and quiet music that changes with the years.`

**Right:** three panels, all ticks still work, the volume slider has a track.
**Wrong:** a second "Settings" heading under the banner; a missing "Save and return to title" button.

## Job 3: the shop stops repeating itself

Four things in a row say "You will look better in it."

1. Open `src/systems/goods.ts`. Find the line starting `const USED_UP =`. Put this directly **above** it:

```ts
/** What the shop says about one thing. Anything not listed here gets the general words above. */
export const GOOD_LINES: Record<string, string> = {
  good_coat: 'Heavy, warm, and good for ten winters.',
  work_shoes: 'Somebody else broke them in.',
  strut_trainers: 'Bought for running. Worn for standing about.',
  designer_jacket: 'The label is on the outside, which is the point.',
  digital_watch: 'It beeps on the hour, wherever you are.',
  dress_watch: 'You will start pulling your cuffs back.',
  signet_ring: 'It will still be here when you are not.',
  radio: 'The room is never quite empty with it on.',
  record_player: 'One side, then you have to get up.',
  pocket_stereo: 'The whole street, with a tune to it.',
  record_week: 'You will know every word by Sunday.',
  guitar: 'Five strings, and a sixth to buy.',
  game_console: 'One more go, and then it is light outside.',
  board_game: 'Two hours, and somebody always sulks.',
  laptop: 'For work. That is what you will tell people.',
  tablet: 'For reading in bed, among other things.',
  paperback: 'The last page is there. Somebody checked.',
  encyclopaedia: 'Everything known, up to the year it was printed.',
  bicycle: 'Every hill in the city, introduced to you by name.',
};
export const goodLine = (g: Good): string | undefined => GOOD_LINES[g.id] ?? g.effects.map((e) => EFFECT_WORDS[e]).filter(Boolean)[0];
```

2. Open `src/ui/fame/ShopPage.tsx`. In the import from `'../../systems/goods'`, remove `EFFECT_WORDS` and add `goodLine`.
3. In the same file change `{g.effects.map((e) => EFFECT_WORDS[e]).filter(Boolean)[0]}` to `{goodLine(g)}`.

Leave the other use of `EFFECT_WORDS`, further down `goods.ts`, alone.

## Check, then send

Run each one. All must pass:

```bash
npm run typecheck
npx vitest run src/ui src/audio src/systems
npm run validate:content
```

Then start the game with `npm run dev`, open every page named in Job 1, and look at it.

```bash
git add src/ui src/audio/AudioSettings.tsx src/systems/goods.ts
git status
git commit -m "Banners on every page, Settings in panels, shop lines of their own"
git push -u origin feat/page-banners
```

`git status` must list only the eight files above. Never `git add -A`. Never push to `main`.

**Stop and ask if:** text you are told to find is not there; a test fails twice; a step needs a ninth file. Never edit a
test to make it pass, except the one line in Job 1 step 2.

## Report: fill this in

- Job 1 done? Which of the eight pages did you open and look at?
- Job 2 done? Did each tick and the slider work?
- Job 3 done? Copy three shop lines from the screen.
- The last lines of each of the three checks:
- The commit id, and the output of `git status`:
- Anything you did not do, or were unsure of:
