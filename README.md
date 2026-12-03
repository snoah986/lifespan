# LIFESPAN

A multi-generational life simulation — BitLife's simple, event-driven surface with Football Manager's depth underneath —
set in real London and New York from 1945 into a simulated future. Built for Windows (Lenovo Legion Go, docked).

- Design: `docs/DESIGN.md` · Decisions: `docs/DECISIONS.md` · Rules for AI assistants: `AGENTS.md`
- Writing content: `content/README.md`

## Development

```bash
npm install
npm run typecheck         # TypeScript
npm test                  # unit tests (Vitest)
npm run validate:content  # check every pack in content/ — lists file:line for each problem
npm run schemas           # regenerate docs/schemas/*.schema.json after changing a contract
```

Status: Milestone 1, step 0 complete (shared contracts, content loader, CI). The playable app is not built yet.
