# Freebuff: finish the working vehicles

The game has a 3D street with traffic. A bus and a taxi are finished. A police car, an ambulance, a delivery van and a bin
lorry are still plain boxes. You make those four look right. Do the three jobs in order. Do not tidy or improve anything else.

**The only file you may change:** `src/render/city3d/vehicles/index.ts`

**Inside that file, change only these four entries:** `police`, `ambulance`, `delivery`, `binlorry`. Leave `bus`, `taxi`, `wheels`
and `lamps` exactly as they are.

## Start

```bash
git fetch origin
git checkout -b feat/work-vehicles origin/claude/pensive-ptolemy-tp1kae
npm ci
npx vitest run src/render/city3d/vehicles
npm run dev
```

The test must say `6 passed` before you change anything. If it does not, or `git status` lists files you did not change,
**stop and report it**. Do not delete or undo anything.

`npm run dev` prints an address such as `http://localhost:5173/`. Add `city/vehicles.html` to the end of it and open that.
You see three rows: British, American, German. In each row: bus, taxi, police, ambulance, delivery, binlorry. The buttons
change the year. Drag to turn them. Refresh after every edit. **The nose points right at the start (`+x`).**

## How a vehicle is made

`melt([ ...pieces ])`. Sizes are metres. `y` is the **middle** of a piece: a box 1 tall sitting on the road has `y` 0.5.

| Piece | What you write |
|---|---|
| Box | `box(length, height, width, x, y, z, '#colour')`: `x` is forward, `z` is sideways |
| Drum | `tube(topRadius, bottomRadius, height, x, y, z, '#colour', sides)`: always stands upright |
| Wheels | `...wheels(frontX, backX, radius, width)` |
| Lamps | `...lamps(noseX, tailX, y, width)` |

Colours already in the file: `GLASS`, `DARK`, `LAMP`, `TAIL`.

**Read the finished `taxi` first.** It is your pattern: painted body, glass box a little narrower than the body, painted roof on
top of the glass, one thin painted upright in the glass, bumpers, wheels, lamps.

- **Right:** you can name the vehicle from across a road.
- **Wrong:** a gap between the glass and the roof. A piece floating beside the vehicle. A stripe that flickers: a stripe must
  stick out by 0.01 to 0.02 on each side, so on a body 1.7 wide it is 1.73 wide.

## Job 1: `police`

Copy the whole of `taxi`, rename it `police`, then change these things only:

1. Paint. `'british'`: `#1f2a44` before 1965, white `#f1eee4` after. `'american'`: `#1b1c1f`. `'german'`: `#2f6b4f` before 2005, `#e9ecec` after.
2. Take out the taxi sign (the piece coloured `#f3e2a0`).
3. Put a blue light in its place. Before 1975: one small `tube(0.08, 0.1, 0.14, -0.35, 1.62, 0, '#3d7bd9', 10)`. After: a bar across the roof,
   `box(0.22, 0.12, 1.1, -0.35, 1.61, 0, '#3d7bd9')`. In the American one make half the bar red: two boxes 0.55 wide, one at `z` -0.275 and one at 0.275.
4. A band along both sides, `box(3.4, 0.16, 1.73, 0, 0.78, 0, colour)`. British: no band before 1965, `#e8b21e` after. American: `#f1eee4`. German: `#f1eee4` before 2005, `#2a4b8d` after.
   In the old shape (`old` is true) the body is shorter, so use `box(2.8, 0.16, 1.73, -0.55, 0.78, 0, colour)`.

## Job 2: `ambulance` and `delivery`

`ambulance`: a van with a square back.
1. Back: `box(3.3, 1.75, 1.9, -0.75, 1.45, 0, white)`. Front with the engine: `box(1.5, 0.75, 1.8, 1.65, 0.85, 0, white)`. Use `#f1eee4` for white.
2. Windscreen: a `GLASS` box between them, on top of the front: `box(0.75, 0.7, 1.7, 1.25, 1.55, 0, GLASS)`, and a white roof over it,
   `box(0.85, 0.1, 1.75, 1.25, 1.95, 0, white)`.
3. A coloured band round the back part, 0.22 high, at `y` 1.3. British: `#b3262a` before 1990, `#e8b21e` after. American: `#d9742b`. German: `#b3262a`.
4. The blue light, on the front roof: a small drum before 1975, a bar after, as in Job 1 but at `x` 1.25 and `y` 2.07.
5. A plain **green** cross (`#2f6b4f`) on each side, from two boxes. Never red: the red cross is a protected sign. It is the only sign it gets:
   `box(0.18, 0.5, 1.94, -0.75, 1.85, 0, '#2f6b4f')` and `box(0.5, 0.18, 1.94, -0.75, 1.85, 0, '#2f6b4f')`.
6. Keep the `wheels` and `lamps` lines that are there now.

`delivery`: two different vehicles.
1. Before 1985, a **milk float**: a flat bed `box(2.9, 0.2, 1.7, -0.7, 0.72, 0, '#e9e4d6')`; a small open cab at the front, 1.2 long, with a roof at `y` 2;
   a roof over the bed held by four thin posts; crates on the bed (six boxes, `#8fa7b0`); two or three white bottles per crate, made with
   `tube(0.04, 0.05, 0.2, x, y, z, '#f1eee4', 6)`. Same in all three countries.
2. From 1985, a **parcel van**: the ambulance's shape, smaller (4.4 long, 1.8 wide), no light, no cross. British `#6b4a2f`, American `#6b4a2f`, German `#e6b522`.
   One plain pale stripe. From 2030 it has no windscreen: put a smooth painted front there instead, with a thin `LAMP` strip across it.

## Job 3: `binlorry`

1. Cab at the front: 1.3 long, 1.9 high, full width, with a `GLASS` windscreen that shows at the front and both sides.
2. A big closed body behind it, from `x` 1.1 back to `x` -2.1, a bit higher than the cab. Two thin darker ribs on each side.
3. At the back, from `x` -2.1 to -2.6: a dark open mouth (`DARK`) with a sill under it and one bin (`#30343a`) standing on the sill.
4. An orange light on the cab roof, a small drum, `#e8902a`. From 1975 only.
5. British: green `#4d6b52`. American: white body, green cab. German: orange `#d9742b`.

## Never

- No new files, pictures, packages, lights or `Math.random()`.
- No new names in `VEHICLE_KINDS`. Do not rename anything.
- No letters, words, logos, badges or real companies.
- Do not change the test to make it pass. "Too long", "too wide" or "not centred" means your vehicle is wrong.

## Finish each job

```bash
npx vitest run src/render/city3d/vehicles
npm run typecheck
git add src/render/city3d/vehicles/index.ts
git commit -m "Vehicles: <which ones>"
git push -u origin feat/work-vehicles
```

Push after **every** job. Then look at the preview at **1955 and 2020**, turn them all the way round, and save one picture of each.
Compare every vehicle with the "wrong" list above **before** you say a job is done.

## Stop and ask when

- a check fails twice for the same reason;
- you think another file has to change;
- the preview is blank after an edit (undo your last edit first, then read the red text in the browser console).

## Report: fill this in

```
Branch and last commit:
Job 1 done? Test result line:
Job 2 done? Test result line:
Job 3 done? Test result line:
Files changed (git diff --stat origin/claude/pensive-ptolemy-tp1kae):
Did you turn every vehicle right round at 1955 and 2020?
Anything that looks wrong to you:
Anything you did not finish:
```
