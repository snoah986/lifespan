# LIFESPAN

**Live one whole life, from birth to death, in a real city. Then carry on as your child.**

LIFESPAN is a life simulation for Windows. On the surface you read a card and make a choice. Underneath, every
person, job, home, law and street is simulated month by month, and the world remembers what you did.

![A life in progress: London, August 1996](docs/images/feed.jpg)

## What you can do

- **Be born in London, New York or Berlin**, in 1950 or later, and live through real history into an imagined future.
- **Live an ordinary life or a strange one:** school, work, love, children, homes and money, or crime, politics, fame,
  football, business, the forces, spying, the courts and the Crown.
- **Know people who remember.** Friends, rivals and family age, hold grudges, return favours and die.
- **Change history.** Wars, laws and elections follow the real record until something you do bends them.
- **Leave something behind.** Write a will, pass on heirlooms and debts, and play on as your heir.

| | |
|---|---|
| ![A decision card](docs/images/decision.jpg) **Decisions** come as cards, in the right period | ![The New York map](docs/images/map.jpg) **The city** by district: rent, work and who lives there |
| ![Your circle](docs/images/people.jpg) **Your circle**, and how each person feels about you | ![The Chronicle](docs/images/chronicle.jpg) **The Chronicle** tells the whole life after death |

## Play it

You need [Git](https://git-scm.com/download/win) and [Node.js 22 or newer](https://nodejs.org). Open **PowerShell** and
paste this one line. It works from any folder: the first time it downloads the game into `lifespan-game` in your user
folder, and after that it updates it and starts it.

```powershell
cd $HOME; if (!(Test-Path lifespan-game)) { git clone https://github.com/snoah986/lifespan.git lifespan-game }; cd lifespan-game; git pull; npm install; npm start
```

Prefer a normal `.exe`? If you're signed in to GitHub, open the latest green
[windows-build run](https://github.com/snoah986/lifespan/actions/workflows/windows-build.yml), download the
`LIFESPAN-windows` artifact and run the portable or setup file inside. It isn't signed, so Windows asks once: choose
"More info", then "Run anyway".

**Controls:** arrows, D-pad or left stick to move · Enter or A to choose · Esc or B to go back · 1–5 to pick a choice ·
`[` `]` or LB/RB to switch tabs. Mouse works everywhere.

## Recent updates

**22 December 2026**
- Dynasties: wills, children and grandchildren who are real people, heirlooms with a history, and debts, grudges and
  family standing that pass to your heir.
- Contacts and leverage, links between generations, and a sealed file for each ancestor. The rules are in; their
  screens come next.
- Your start-up now appears on the Business page, and the Evening Courier no longer prints tomorrow's front page.

**20 December 2026**
- War campaigns with goals and peace deals, and real wars that your choices can change.
- Military and spy careers, judges and appeals, your own political party, and coups.
- An economy for each city, with new Military, Spy, War, Politics party and court screens.
- A new grouped menu, with Shop, Phone and Social pages.

Still in development: expect rough edges. Known problems are in the
[playtest bug list](docs/PLAYTEST_VIDEO_BUGS.md), and planned work is on the [task board](docs/agents/BOARD.md).

## Development

```bash
npm ci                    # install the exact pinned packages
npm run typecheck         # TypeScript (simulation core without DOM types, then UI + Electron)
npm test                  # unit tests (Vitest) — includes whole lives played headlessly
npm run validate:content  # check every pack in content/ — lists file:line for each problem
npm run schemas           # regenerate docs/schemas/*.schema.json after changing a contract
npm run observe -- --lives 200             # simulate many lives and print balance numbers
npm run observe -- --lives 1 --chronicle   # print one life's Chronicle
npm run dist:win          # build the Windows installer + portable .exe into release/ (no publishing)
npm run release:win       # build and publish a GitHub Release (needs GH_TOKEN; normally done by CI on a v* tag)
```

### Releasing an update

1. Bump `"version"` in `package.json` (e.g. `0.1.0` → `0.1.1`) and commit.
2. Tag and push: `git tag v0.1.1 && git push origin v0.1.1`.
3. The `windows-build` workflow builds the installer and publishes the GitHub Release (installer, `latest.yml`,
   `.blockmap`) with the built-in `GITHUB_TOKEN`. Installed copies pick it up within a few hours, or at next launch.

## Find your way around

| Where | What |
|---|---|
| [`docs/DESIGN.md`](docs/DESIGN.md) | How the game is meant to work |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Decisions already made |
| [`content/README.md`](content/README.md) | How to write events, history and laws |
| [`AGENTS.md`](AGENTS.md) | Rules for everyone, human or AI, who works on the code |
| `src/engine`, `src/world`, `src/systems` | The simulation, which runs without the interface |
| `src/ui`, `src/minigames` | The screens and the minigames |

No AI runs inside the game and it needs no connection to play: all text comes from the content packs in `content/`.
