# Freebuff: make the street furniture look right for its year

The game now has a 3D street you walk and drive through. You are making eight small objects on it look better.
Do the three jobs in order. Copy the way the worked example does it. Do not improve or tidy anything else.

**The only file you may change:** `src/render/city3d/props/index.ts`

## Start

```bash
git fetch origin
git checkout -b feat/street-props origin/claude/pensive-ptolemy-tp1kae
npm ci
npx vitest run src/render/city3d/props
npm run dev
```

The test must say `8 passed` before you change anything. If it does not, or `git status` lists files you did not change,
**stop and report it**. Do not delete or undo anything.

`npm run dev` prints an address such as `http://localhost:5173/`. Add `city/props.html` to the end of it and open that in
a browser. You see three rows: British, American, German. Eight objects in each row, in this order: lamp, postbox, bench,
bin, phone, busstop, hydrant, planter. The buttons change the year. Drag to turn them. Refresh after every edit.

## How an object is made

Each object is one function in `PROPS`. It is given `year`, `style` (`'british'`, `'american'` or `'german'`) and `lit`, and returns
`melt([ ...pieces ])`. There are only three kinds of piece. Sizes are metres. `y` is the **middle** of the piece, so a
piece 1 metre tall standing on the ground has `y` 0.5. The front faces `+z`.

| Piece | What you write |
|---|---|
| Box | `box(width, height, depth, x, y, z, '#colour')` |
| Pole, drum or cone | `tube(topRadius, bottomRadius, height, x, y, z, '#colour', sides)` |
| Ball | `ball(radius, x, y, z, '#colour', squash)` where squash 0.5 is half as tall |

**Worked example.** This is the whole of a better bin. Replace the `bin:` entry with it now, refresh, and look:

```ts
  bin: ({ year, style }) => {
    // Until the mid-1970s: a ribbed metal dustbin with a lid and a handle.
    if (year < 1975) return melt([
      tube(0.26, 0.22, 0.72, 0, 0.36, 0, '#8d9492', 14),
      ...[0.18, 0.36, 0.54].map((y) => tube(0.265, 0.265, 0.03, 0, y, 0, '#737a78', 14)),
      tube(0.1, 0.29, 0.09, 0, 0.77, 0, '#9ba29f', 14),
      box(0.16, 0.04, 0.03, 0, 0.84, 0, '#5d6462'),
    ]);
    // After that: a post-mounted litter bin, in the colour that country's councils like.
    const body = style === 'german' ? '#d9742b' : style === 'american' ? '#2f5d46' : '#23272c';
    return melt([
      tube(0.24, 0.21, 0.82, 0, 0.45, 0, body, 14),
      tube(0.19, 0.19, 0.05, 0, 0.03, 0, '#3a4147', 14),
      tube(0.265, 0.265, 0.05, 0, 0.88, 0, '#c9b16a', 14),
      box(0.3, 0.12, 0.03, 0, 0.7, 0.23, '#e9e4d6'),
    ]);
  },
```

Right: it reads as a bin from across the road. Wrong: it floats, sinks into the ground, or has forty tiny pieces.

## Job 1: the lamp (`lamp`)

Keep the overall height as it is now (about 4.6 before 1965, 6 after). Three looks:

1. `year < 1965`: a green or black iron post: wide foot, thin pole, short crossbar near the top, a glass lantern
   with a small pointed cap. Glass must use the `glow` colour that is already there.
2. `year` 1965 to 2005: a plain grey concrete or steel column with one arm reaching out over the road (`+z`).
3. `year > 2005`: slim dark steel, a flat thin lamp head.

In looks 2 and 3 the arm must still reach `z` 1.5, because the light is drawn there.

## Job 2: the phone and the bus stop (`phone`, `busstop`)

1. `phone`, `'british'`: red box, small panes. Make the panes by laying thin red bars over the glass box: three across and
   two down on the front, back and both sides. Leave the domed roof.
2. `phone`, `'american'`: a silver booth with a blue band at the top. `'german'`: a yellow booth. **No company names or logos.**
3. `phone`, `year > 2016`: a dark screen on a stand, as now, with a small shelf under the screen.
4. `busstop`, `year < 1975`: a pole with a flag sign at the top and a small timetable frame at eye height (`y` 1.45).
5. `busstop`, later: the shelter as now, plus a glass side panel at one end, a pole with a sign, and a seat that is
   clearly a seat. The open side stays facing `+z`.

## Job 3: bench, planter, postbox, hydrant

1. `bench`: separate slats, not one plank: three for the seat, two for the back. Iron ends before 1985, plain steel after.
2. `planter`: a wooden trough before 1985, a round stone-coloured tub after, with five or six low flowers.
3. `postbox`, `'british'`: a slightly wider black foot, a cap that overhangs, and a small white notice under the slot.
   `'american'`: rounded top, made with a `ball` squashed to 0.5. `'german'`: a yellow wall box on one post.
4. `hydrant`: `'american'` gets two side caps and a top nut. The others stay a black bollard, with one pale ring near the top.

## Never

- No new files, pictures, packages, lights or `Math.random()`.
- No new names in `PROP_KINDS`. Do not rename anything.
- No letters, logos or real brands.
- Do not change the test to make it pass. If it says "too tall", "too wide" or "too many triangles", change your object.

## Finish each job

```bash
npx vitest run src/render/city3d/props
npm run typecheck
git add src/render/city3d/props/index.ts
git commit -m "Street props: <which ones>"
git push -u origin feat/street-props
```

Push after **every** job, not only at the end. Take one screenshot of the preview at 1955 and one at 2020.

## Stop and ask when

- a check fails twice for the same reason;
- you think another file has to change;
- the preview is blank after an edit (undo your last edit first, then look at the red text in the browser console).

## Report: fill this in

```
Branch and last commit:
Job 1 done? Test result line:
Job 2 done? Test result line:
Job 3 done? Test result line:
Files changed (git diff --stat origin/claude/pensive-ptolemy-tp1kae):
Anything that looks wrong to you in the preview:
Anything you did not finish:
```
