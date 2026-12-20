# Handoffs
## main is red
## For A
## For B
### Business redesign — A-BZ-01 systems API (19 Dec 2026)
Systems implementation is on branch `codex/business-redesign` in its own worktree. The UI lane can use:
- `businessLocationOptions(sim, city?)` for neighbourhood choices on the current dated city map. Each item has `city`, `neighbourhood`, `rent` (`lower | typical | higher`) and `customerFlow` (`quiet | steady | busy`).
- `foundBusiness(sim, name, sector, capital, neighbourhood?)` to start in a selected current-city neighbourhood. The optional location defaults to the player's neighbourhood; invalid/off-map names are rejected.
- `businessMonthlyProjection(sim, companyId)` for an RNG-free preview with `revenue`, `costs`, `profit`, `rent` as `Money`, plus `city`, `neighbourhood`, `customerFlow`, and `rentLevel`. Its calculation is shared with the monthly business tick (supplier disruptions are only rolled during the tick).
- `BusinessCompany.businessType` (`local | franchise | startup | property | large_company`) and `neighbourhood` are saved; older saves get safe inferred/default values during load.

`tickBusinesses` remains the single monthly business tick. This slice changes the core business ledger and event-created business records only; no UI, minigame, or minigame bridge files were changed. Verification: focused business suite 16/16; full suite 156 files / 1,300 tests passed; typecheck, content validation, build, and 200-life observer passed. Observer: 42.5% ever married; 0 missing text; 679/892 content events fired. Build retains the existing large-chunk warning.
## For C
## For the owner
