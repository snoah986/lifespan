# LIFESPAN

A multi-generational life simulation — BitLife's simple, event-driven surface with Football Manager's depth underneath —
set in real London and New York from 1945 into a simulated future. Built for Windows (Lenovo Legion Go, docked).

- Design: `docs/DESIGN.md` · Decisions: `docs/DECISIONS.md` · Rules for AI assistants: `AGENTS.md`
- Writing content: `content/README.md`

## Playing it

- **On the Legion Go (installed, auto-updating):** download `LIFESPAN-Setup-<version>.exe` from the repository's
  **Releases** page and run it. The installed game checks GitHub Releases in the background, downloads new versions
  quietly and installs them when you close the game (or straight away from Settings → Updates → "Restart to update").
  It's unsigned, so Windows SmartScreen will ask once ("More info" → "Run anyway"). Saves live in
  `%APPDATA%\lifespan\saves` and survive updates and uninstalls.
- **Portable (no install, no auto-update):** Actions tab → `windows-build` → latest green run → `LIFESPAN-windows`
  artifact → `LIFESPAN-<version>-portable.exe`.
- **In a browser while developing:** `npm run dev`, then open http://localhost:5173 (saves go to browser storage).
- **As a desktop app from source:** `npm start`.

Controls: arrows / D-pad / left stick move, Enter / A chooses, Esc / B goes back, 1–5 pick a choice,
[ ] or LB/RB switch side tabs.
On the conveyor: ← / A-key / pad B reject, → / D-key / pad A accept, X pass, P / Start pause; hold Esc / B to walk off.

## Releasing an update

1. Bump `"version"` in `package.json` (e.g. `0.1.0` → `0.1.1`) and commit.
2. Tag and push: `git tag v0.1.1 && git push origin v0.1.1`.
3. The `windows-build` workflow builds the installer and publishes the GitHub Release (installer, `latest.yml`,
   `.blockmap`) with the built-in `GITHUB_TOKEN`. Installed copies pick it up within a few hours, or at next launch.

## Development

```bash
npm install
npm run typecheck         # TypeScript (simulation core without DOM types, then UI + Electron)
npm test                  # unit tests (Vitest) — includes whole lives played headlessly
npm run validate:content  # check every pack in content/ — lists file:line for each problem
npm run schemas           # regenerate docs/schemas/*.schema.json after changing a contract
npm run observe -- --lives 200             # simulate many lives and print balance numbers
npm run observe -- --lives 1 --chronicle   # print one life's Chronicle
npm run dist:win          # build the Windows installer + portable .exe into release/ (no publishing)
npm run release:win       # build and publish a GitHub Release (needs GH_TOKEN; normally done by CI on a v* tag)
```

Status: milestone 1 is complete and much of milestones 2–3 is in. A full London or New York life plays from creation to
death to the Chronicle — the street view, the Desk, the School/Career/Property/World tabs, interactive schooling, the
crime, fame, politics and intelligence paths, business and markets, the justice ledger and the World State. The event
deck is 700+ cards across every life stage. Open work is tracked in `docs/DESIGN.md` §17.
