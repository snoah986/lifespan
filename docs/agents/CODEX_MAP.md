# Codex: finish the 3D map of London

Branch `codex/london-map`, from `origin/claude/pensive-ptolemy-tp1kae`. Read `AGENTS.md`, `docs/LIVING_CITY.md` and
`src/world/map/README.md` first. This whole job is yours: until it is merged, Claude will not touch the files listed below.

The owner's request, in short: real, recognisable London streets, with a GTA 4 mood and heavy GTA 4 driving, on an original
Legion Go (16 GB shared). The full map of 30 districts, reached by A-roads and Thames crossings. **A clean loading screen
between six sectors instead of one endless streamed map.** The first thing they asked for was recognisable streets.

## What is already there, and works

| File | What it does |
|---|---|
| `tools/map/fetch.ts`, `osm.ts`, `shape.ts` | Bakes OpenStreetMap into 250 m squares in `src/world/map/london/` |
| `src/world/map/chunk.ts` | Square format, metres to latitude and back |
| `src/world/map/sectors.ts` | Six sectors, all 30 districts, 13 barriers, `wayThrough`, `patchAt`, `isOpen`, `hasStreets` |
| `src/world/map/net.ts` | Road net with junctions (`netOf`) and the quickest way by road (`route`) |
| `src/world/map/landmarks.ts`, `src/render/city3d/map/landmarks.ts` | Wembley Arch (2004 on) and the Twin Towers (to 2002) |
| `src/render/city3d/map/square.ts` | One square as meshes: bay-windowed rows, shops, flats, stadium, trees, lamps, parked cars |
| `src/render/city3d/map/surface.ts`, `mood.ts` | Photographed surfaces, sky, sun, haze, wet roads, lamps at night |
| `src/render/city3d/map/stream.ts` | Builds the squares near you and drops the rest |
| `src/ui/city/map.html` | Preview: `/city/map.html?at=51.5587,-0.2909&look=197&hour=22&sky=rain&year=2020` |

Baked so far: Hanger Lane, Wembley, Neasden (west) and Staples Corner, Henlys Corner, Finchley (north). That is one unbroken
drive along the North Circular, about 11 km. **None of it is in the game yet:** "Go outside" still opens the old made-up
street in `src/render/city3d/scene.ts`.

## Do these in order. Push after each one

### 1. Walk and drive in it
- New `src/render/city3d/map/play.ts`. Do not bend `scene.ts` to fit: it assumes straight roads on a grid. Keep `scene.ts`
  as the street for every district that has no baked streets, and for Berlin and New York.
- Collision against building outlines, lamps, tree trunks and parked cars. Closest edge, push out, keep the sideways speed.
- Car: forward and sideways speed are separate. Tyres can only take so much, less in the wet and less on the handbrake, so
  the back can step out. Long braking, body roll and dive on springs. Heavy, but always catchable on a gamepad.
- Get in and out of your own car (`state.player.assets.vehicle`, `licenceReason` in `src/systems/ordinary/driving.ts`).
- Traffic and people follow `netOf`, keep left, stop for what is in front, and obey one-way streets.
- Camera close behind the shoulder on foot, lower and longer in a car, never inside a wall.
- Bottom-left round map that turns with you, with the GPS line from `route`.

### 2. Real doors
- New pure `src/world/map/places.ts`: give each of the district's places (`districtPlan(...).places`, ids unchanged) a real
  baked building of a fitting kind near the district's middle, steady for the life of the save. Door on the wall nearest a road.
- Home, work, haunts and neighbours must keep working exactly as in `src/ui/city/OutPage.tsx`.

### 3. Sectors and loading barriers
- New `src/ui/city/RealStage.tsx` with a Scene Transition Manager. Driving or walking into a barrier's box on its A-road:
  1. keeps the scene state: on foot or in a car, car model, colour, dents, speed, fuel, wanted level, hour, weather;
  2. fades to a dark loading screen with the destination district and the road name;
  3. disposes the old sector completely (scene, squares, textures, road net), then loads the new sector's squares;
  4. puts you on the matching road, facing out of the barrier, at the speed you had.
- Money and life stats stay in `GameState`. **Never copy them into the scene and back**, or an old number can overwrite a new one.
- Fuel and where the car was left are new: one optional field in `CityLife` (`src/systems/city/state.ts`), so old saves load.
- There are no police in 3D yet, so wanted level is always 0. Carry it, do not pretend it works.
- Inside a sector you still only build the squares nearby. A whole sector at once would be over a gigabyte of shapes.
- Other streets that cross into the next sector are closed off. Where nothing is baked, say so and turn the player round.

### 4. The rest of London
- Bake along the routes first, then round each district: Ealing Broadway (51.5150,-0.3000), then central, inner south, east,
  the rest of north, outer south. Command, with a saved copy so a rebake never asks the site twice:

  ```
  npx tsx tools/map/fetch.ts london 51.5150 -0.3000 1100 osm-cache/ealing.json
  ```

  Keep `osm-cache/` out of git. The free servers often answer 504 or nothing: wait 20 seconds and retry, never hammer them.
  Add each patch to `STREETS` in `sectors.ts`. A barrier opens by itself once both districts beside it have streets.
- Barrier positions other than `a406_staples` are approximate. Snap each to its real road with `netOf(...).nearest`.
- Squares are about 5 KB each. Report the total size; stop and ask if `src/world/map/london` would pass 40 MB.
- Landmarks people steer by, in the right years only, with a source: Tower Bridge, Battersea Power Station, the BT Tower
  (from 1965), Canary Wharf (from 1991), the Westway, Alexandra Palace, Crystal Palace mast.

### 5. The flat map in the game (`src/ui/map/MapMode.tsx`)
- Clicking a district shows which A-roads and crossings lead to it (`wayThrough`), with two buttons: **Taxi there** (costs
  real money through the shared action flow) and **Set waypoint** (GPS to the next barrier).
- A district with no baked streets says so plainly. No button that does nothing.

## Known faults to fix as you go
- Flyovers and railways are drawn flat (`bridge` is in the data, height is not).
- Older years show today's street layout, apart from Wembley's landmarks and rebuilt towers.
- Side walls of big blocks are plain, and Olympic Way needs its shops and flags.
- `slowest square` is about 100 ms on software drawing. Spread it over frames or use a worker if it stutters.

## Rules that matter most here
- `src/world/` stays pure: no three.js, no DOM. No `Math.random` or `Date.now`. The game never goes online; baking is a tool.
- "Map data © OpenStreetMap contributors" stays on screen wherever the map is shown. No real business names.
- Pedestrians always get out of the way for now. Fighting, theft and police chases come later, as their own job.
- Budget: 50 frames a second at 1080p on the original Legion Go. **You cannot measure that, so do not claim it.** Report
  triangles, draw calls and megabytes, and say the frame rate still needs testing on the device.
- Do not touch: `src/systems/youthJustice.ts`, `src/systems/localJustice.ts`, `src/paths/`, `src/engine/`, `docs/DECISIONS.md`.
- Before each push: `npm run typecheck`, `npm run validate:content`, `npx vitest run src/world src/render src/systems/city`.

## Done means
Somebody starts in Wembley, walks out of their own front door, gets in their car, drives round the North Circular through the
barrier, and parks in Finchley, with their life saved correctly afterwards. Say what is unfinished in plain words.
