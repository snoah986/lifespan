# Living city: plan, inventory and who owns what

Owner's instruction, 26 Dec 2026: a complete life sim with a living city and playable scenes. This is the shared plan for
Claude, Codex and Freebuff. The base branch for everybody is `origin/claude/pensive-ptolemy-tp1kae`.

## 1. What already exists (extend it, never build a second one)

| Asked for | Already here | Still missing |
|---|---|---|
| One world state, typed actions | `GameState`; `contracts/actions.ts` + `engine/actions.ts` (`resolveAction`, follow-ups, history, inbox) | A director that paces, and scenes that report through it |
| NPC memory, gossip, schedules | `npc/gossip.ts`, `npc/reappearance.ts`, `systems/npcMemory.ts` | Memory clean-up; people seen in the street |
| Map and districts | `world/areas.ts`, `world/streets.ts`, `ui/map` | Streets you can walk; journeys; commuting; lateness |
| History by decade | content packs, `render/streetView` (2D) | The same place in 3D across decades |
| Community, regular haunts | neighbours in `systems/ordinary/street.ts` | Regular places, causes, their effect on a district |
| Heirlooms | `systems/heirlooms.ts` (owners and events kept) | Repairs, damage, archived papers |
| Old crimes coming back | `systems/echoes/` | Things found by a later character |
| Economy | `systems/economy.ts`, `world/cityEconomy.ts` | Goods in short supply, fads, storage, night markets |
| Adoption, pregnancy | `systems/ordinary/adoption.ts`, `systems/family.ts` | Partner wishes, names, one clear family page |
| Health | `systems/health.ts`, `npc/heredity.ts` | 50 injuries, 20 illnesses, treatment and recovery |
| Street crime | `paths/street*.ts`, `postcodeFeuds.ts`, `knife.ts`, `world/crews.ts` | Founding a gang, vouching, group chats, chases, chat as evidence |
| Music | `systems/studio.ts`, `paths/musicExit.ts` | The release sequence, contracts, shows |
| Phone | `systems/phoneSocialShop.ts` | Replies, group chats, stories |
| Law, government, war | `law*.ts`, `lawmaking.ts`, `war.ts`, `rulerEvents.ts` | Country game (Claude, planned in `COUNTRY_GAME.md`) |

## 2. Conflicts found, and what we do

- **App names one letter away from real ones** break rule 7 and decision #24 (parody names only). We keep the parody names already
  in the game. Real public institutions stay real. Shops get parody names.
- **"Two dimensions" in decision #1** against a third-person view: the newer instruction wins. `three` is added for the city only;
  menus, minigames and portraits are unchanged. Recorded as decision #87.
- **"You rebuild them" (Claude does minigames)** against "Freebuff owns individual minigames": Freebuff now takes the ones it is
  given by name, and Claude checks each against the standard.
- **50 frames a second on a Legion Go** can only be proved on the owner's device. We measure our own frame cost and say so.
- **35% phone search** is a made-up tuning number and is written down as one.

## 3. Who owns which files

**Claude**: `src/contracts/*`, `src/engine/*`, `src/world/places.ts`, `src/systems/city/*`, `src/render/city3d/*` (except `props/`),
`src/ui/city/*`, `src/systems/law*`, `lawmaking.ts`, `rulerEvents.ts`, `war.ts`, `src/world/business.ts`, `economy.ts`, big-job pages,
heirlooms, echoes, `Play.tsx`, `game.ts`.

**Codex**: `src/systems/career*.ts`, `CareerPage.tsx`, `workStories.ts`, `src/paths/street*`, `postcodeFeuds.ts`, `knife.ts`,
`src/world/crews.ts`, `phoneSocialShop.ts`, `studio.ts`, `StudioPanel.tsx`, `family.ts`, `adoption.ts`, `health.ts`, `HealthPage.tsx`,
`ServicePage.tsx`, `uniform.ts`, London region packs, country packs.

**Freebuff**: `src/render/city3d/props/*` and the minigame folders named in its own prompt. Nothing else.

`game.ts`, `state.ts`, `Play.tsx` and `src/ui/frame/sections.ts` are shared. Codex may add one import, one call or one optional field
at a time, never reorder or reformat, and says so in its report.

## 4. Milestones

1. **Out of the front door.** Streets you can walk and drive; journeys with real times; lateness that costs jobs; regular places
   whose people turn up for you; causes that change a district. (Claude)
2. **Threads and typed actions.** Up to three story threads from real events, a box to type what you want to do. (Claude)
3. **The two-minute warning.** Urgent scenes caused by the world. (Claude; Codex supplies street causes)
4. **What the last life left.** Finds, archived papers, damage and repairs on inherited things. (Claude)
5. **Goods, shortages and fads**, with the Business game. (Claude)
6. **Work life; street life; health; family; music.** (Codex, one branch each)
7. **London region; army life; ten countries.** (Codex)
8. **The street through the decades.** Cars, shopfronts, street furniture. (Claude, Freebuff)
9. **One universe, for good.** Every law passed, war fought, business built, cold case left open and district changed stays with the
   universe and reaches every later life or rival family started in it. `citylife.shut` and `citylife.good` are already stored that
   way (by place, not by person). (Claude; owner's message of 26 Dec 2026)
10. **The future you caused.** After the present day each decade is shaped by what was really done: a watched state, a waterfront
   rebuilt for floods, an automated boom. Extends the future simulation that exists. (Claude; same message)

## 5. How a scene works

The simulation writes a `SceneBrief` (`src/contracts/city.ts`). The scene plays it and returns a `SceneResult`. A system turns the
result into typed effects. Skipping uses the same sums with an ordinary result for that person, so it is neither easier nor harder.

## 5. Where the playable street is (for anyone building on it)

Built: `src/render/city3d/scene.ts` (`mountCity(host, brief, events, options)`), `src/ui/city/CityStage.tsx` (full screen,
prompts, pause), `src/ui/city/OutPage.tsx` (Explore, Out and about), `src/systems/city/brief.ts` (`strollBrief`,
`dashBrief`). Controls: arrows or WASD, Shift, Space, E for a door or a person, Esc to pause, or a gamepad. There is no `Q`
menu and no age check in the scene yet; both belong here, not in a second scene. Looks: `/city/preview.html` and
`/city/props.html` on the dev server.

To use it from another system: ask for `dashBrief(sim, weather, {...})`, show `CityStage`, and take the `SceneResult`.
Do not write another street renderer.

Measured: about 100 draw calls, 430,000 triangles, under 0.04 ms a step for the rules. Not measured: a Legion Go.

## 6. The real London streets

A London district now opens on its real streets (`src/render/city3d/map/`), drawn by the same `mountCity`. Other cities, and any
district with no squares baked, still get the street made up by `districtPlan`. Nothing about the map is saved, so old lives load.

| File | What it does |
|---|---|
| `live.ts` | `LiveMap`: puts each place of the district on a real building, loads streets as you move, finds the pumps |
| `ground.ts` | Roads, walls and what is clear to stand on |
| `square.ts`, `character.ts` | Draws a 250 m square; what each part of London is built of |
| `stream.ts` | Builds squares a few milliseconds a frame |
| `roadTraffic.ts`, `walkers.ts` | Drivers who keep left and give way; people on the pavements |
| `dressing.ts` | Doors with their names, park gates, petrol forecourts |

Coordinates inside the scene are metres from `live.center`; the files are in metres from the middle of the city.

**Fuel.** The tank on the vehicle is the only stored value. The fill button shows only with your own car stopped at the pump, and
what you have driven comes out of the tank first.

**To look at it:** `/city/live.html` on the dev server, then `show({ district: 'Hackney', year: 1985 })`. Pictures taken from it and
from the game are in `docs/images/city-review/`.

**Not done:** the map is today's, so older years show some newer buildings. The three petrol stations open from 2026. Real streets
have no traffic lights. Water can be walked on. The barriers between the six sectors are not built, and streets stop where the
baked squares stop. It is a stylised London, not a photograph. The frame rate on a Legion Go has not been measured.
