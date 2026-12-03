# LIFESPAN

A multi-generational life simulation — BitLife's simple, event-driven surface with Football Manager's depth underneath —
set in real London and New York from 1945 into a simulated future. Built for Windows (Lenovo Legion Go, docked).

- Design: `docs/DESIGN.md` · Decisions: `docs/DECISIONS.md` · Rules for AI assistants: `AGENTS.md`
- Writing content: `content/README.md`

## Playing it

- **On the Legion Go:** open the repository's Actions tab → `windows-build` → latest green run → download the
  `LIFESPAN-windows-portable` artifact, unzip, and run `LIFESPAN-<version>-portable.exe`. It's unsigned, so Windows
  SmartScreen will ask once ("More info" → "Run anyway"). Saves live in `%APPDATA%\lifespan\saves`.
- **In a browser while developing:** `npm run dev`, then open http://localhost:5173 (saves go to browser storage).
- **As a desktop app from source:** `npm start`.

Controls: arrows / D-pad / left stick move, Enter / A chooses, Esc / B goes back, 1–5 pick a choice,
[ ] or LB/RB switch side tabs.
On the conveyor: ← / A-key / pad B reject, → / D-key / pad A accept, X pass, P / Start pause; hold Esc / B to walk off.

## Development

```bash
npm install
npm run typecheck         # TypeScript (simulation core without DOM types, then UI + Electron)
npm test                  # unit tests (Vitest) — includes whole lives played headlessly
npm run validate:content  # check every pack in content/ — lists file:line for each problem
npm run schemas           # regenerate docs/schemas/*.schema.json after changing a contract
npm run observe -- --lives 200             # simulate many lives and print balance numbers
npm run observe -- --lives 1 --chronicle   # print one life's Chronicle
npm run dist:win          # build the Windows portable .exe (on Windows, or let CI do it)
```

Status: Milestone 1 — one full London life is playable end to end (creation → life → death → Chronicle). Factory workers can
play their shifts on the conveyor ("Work a shift"). Still to come in M1: the street view, the Desk, and ~130 more events. See `docs/DESIGN.md` §17.
