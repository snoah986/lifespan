# Country depth benchmark

The bar every new country has to clear before it ships, and before work starts on the next one. It was measured
from what the UK and London actually have on this branch on 18 Dec 2026. Every figure below was counted from the
files, not estimated.

How it's used:
- **Floor** is the UK figure today. A new country has to reach at least this in every row.
- **Survey target** is extra depth that `docs/SCREEN_SURVEY.md` asks for and the UK doesn't have yet. It applies to
  the UK as well, so country work and survey work rise together.
- Each country gets a filled-in copy of the checklist (§4) in `docs/countries/<code>.md`, linked from its PR.
- How the content gets researched and checked is in `docs/CONTENT_FIDELITY.md`. A country that meets the counts but
  breaks those rules doesn't pass.

## 1. Engine prerequisite (do this once, before any new country)

The game only knows two countries, and they are hard-coded into it:

| Where | Today |
| --- | --- |
| `src/world/historyTypes.ts` | `COUNTRIES = ['UK', 'US']`, `CITIES = ['london', 'new_york']` |
| Engine and UI | **187** direct `=== 'UK'` / `'us'` / `'london'` style checks across **53** files (tests excluded) |
| `src/data/names.ts` | `givenName(region: 'uk' \| 'us', …)` has only two name tables |
| `src/data/london.ts`, `locations.ts` | Neighbourhood lists as code constants, one per city |
| Text | `{{uk:…\|us:…}}` handles two kinds of English only |

Before country #3 can exist, these need to move into a **country registry**: one data pack per country that the
engine reads, with no country names inside the code. That includes the language/dialect variants used in text.
Without it, every new country means changing 53 files by hand, and adding 20 countries would mean doing that 20 times.
**This is a code task and gates everything below.**

**Progress (phase 1 done, 18 Dec 2026):** `src/world/countries.ts` now holds the registry: a country profile (name,
language variant, currency, locale, home city, law and justice jurisdictions, immigration agency) and a city profile
(name, country, travel hub, event hub, neighbourhoods, picker tagline). Both are `Record<Country | City, …>`, so adding
a code to `COUNTRIES` / `CITIES` makes the compiler list every field still missing. Character creation, emigration,
law activation, currency, city names, neighbourhoods, travel hubs and the new-life city picker all read from it.
Hard-coded checks are down from 187 to **130**. `src/world/countries.test.ts` has a ratchet test that fails if the
count goes back up.

**Phase 2 (done, 18 Dec 2026):** about 115 UK-vs-US wording and data branches now go through
`byRegion(region, { uk: …, us: … })` or `byCountry(country, { UK: …, US: … })`. Both are typed `Record<Region | Country, …>`,
so adding a language variant or country makes the compiler flag **every** place that still needs its wording
(courts, Sandhurst, HMRC/IRS, school and exam names, law ranks, paper and club names, alliances, syndicate names,
football eras). National and city leaders in the news come from the registry (`leader`). Name tables, law ranks and
pro clubs are `Record<Region, …>`. Hard-coded checks are down from 187 to **32**, and the ratchet is set at 32.

**What's left (32), on purpose for now.** Each needs a design decision for the new country, not a mechanical swap:
- *Country-only history and systems:* UK national service 1945–60 and the US Vietnam draft (`paths.ts`), royalty
  (UK only), UK tuition fees and county awards (`university.ts`), US college-scout and background-check rules,
  politics offices (`PoliticsCountry = 'UK' | 'US'`). A new country gets none of these until its own equivalents are
  researched and added (for example Germany's Wehrpflicht 1956–2011).
- *Early-return wording:* about 6 functions return US wording first and fall through to UK wording
  (`schooling.ts`, `university.ts`, `jobMarket.ts`). These get converted when the third language variant is added.
- *Per-city art and data:* skyline colours (`ui/frame/universePaint.ts`), football tier places, street palette,
  neighbourhood pressures (`world/neighbourhoods.ts`), US parent occupations (`creation.ts`), the hub labels.
- *Minigame currency symbol* (`evidence_builder`): it should come from the minigame input contract (a contract change).
- *Currencies:* `Currency = 'GBP' | 'USD'` in `src/engine/money.ts` (a contract). `UNITS_PER_MAJOR` was added so fees no
  longer hard-code 4800/100. New currencies come with the first new country.



## 2. Content benchmark (per country, plus one main city)

Figures come from `content/` and `src/data/`. The US/New York column is there for comparison: it's already thinner
than the UK in several places.

| # | Area | Pack / file | UK / London today | US / NY today | **Floor per new country** |
| --- | --- | --- | --- | --- | --- |
| 1 | City history timeline, 1945–2026 | `content/history/<city>_1945_2026.json` | **88 events**, every decade covered (6–14 per decade), 11 categories; all sourced, with divergence rules (61 fixed / 63 conditional across both cities) | 36 | **88 events**, ≥6 in every decade, ≥8 categories, every one with `sources`, `confidence` and `divergence` |
| 2 | Heads of government | `content/history/<country>_<office>.json` | 21 Prime Ministers, 1945–today | 15 Presidents + 12 Mayors | **Complete, no gaps**, for each national leader office since 1945 (plus head of state if separate) |
| 3 | City leaders | same | none (London Mayor not covered) | 12 NYC mayors | Main-city leaders since 1945 where the office exists |
| 4 | Laws | `content/laws/*.json` | **19 UK laws** | 21 | **≥20 laws**, each with enacted date, tags, sources and game effect |
| 5 | Prices (CPI) | `content/economics/<c>_cpi.json` | **82 yearly points** (1945–2026) | 12 | **Yearly, 1945–2026** (82 points). Gaps only where no official series exists, and marked |
| 6 | Earnings | `<c>_average_weekly_earnings.json` | **82 yearly points** | 18 | **Yearly, 1945–2026** |
| 7 | House prices | `<city>_house_price.json` | 11 points (≈ every 5–10 yrs), early years `low` confidence | 11 | ≥11 points; yearly from wherever an official index starts |
| 8 | Rents | `<city>_weekly_rent.json` | 11 points | 11 | ≥11 points |
| 9 | Exchange rate | `usd_per_gbp.json` | 10 points vs USD | — | ≥10 points vs USD (or the old currency → euro etc., with the changeover date) |
| 10 | Migration rules | `content/migration/*.json` | 8 rules for UK + US (routes, sponsor, years to settle/citizenship, conviction bar) | (shared) | Rules for entering **and** leaving each era for that country; **plus illegal-entry rules** (Survey: World) |
| 11 | Education system | `content/education/<c>_education.json` | 4 stages, 15 finance rules, 4 course groups | 5 stages, 11 finance | All real stages with local names, era changes, fees/grants |
| 12 | Qualifications | `content/qualifications/*.json` | 7 mappings | 7 | ≥7 mappings to the game's levels |
| 13 | Justice system | `content/justice/<c>_justice_system.json` | 6 systems (courts, sentencing, records…) | 6 | All 6, era-correct (including death penalty / abolition dates where relevant) |
| 14 | Media rules | `content/media/<c>_media_rules.json` | 7 regimes, 11 timeline hooks | 5 / 11 | ≥5 regimes, ≥11 hooks |
| 15 | Sports pathways | `content/sports/<c>_sports_pathways.json` | 4 sports (football, athletics, boxing, rugby) | 4 | **4 of the country's own top sports** |
| 16 | Neighbourhoods | `src/data/london.ts` → registry | **30** (12 working / 10 middle / 8 upper) | similar | **30**, split by class, real places |
| 17 | Names | `src/data/names.ts` → registry | Given names by sex **and birth decade**, plus surnames reflecting migration | same | Given names by sex and decade from official registers where they exist; surnames that reflect the real mix |
| 18 | Period occupations (parents, NPCs) | `src/data/london.ts` | By class and sex | — | By class and sex, era-correct |
| 19 | Office holders feeding events | `anchor` fields | every PM anchored | — | every leader anchored |
| 20 | Language | `{{uk:…\|us:…}}` | 2 variants | — | Its own variant (terms, money words, school names), translated UI later |

### Shared content that has to work for every country

The life-event packs (about 1,300 events in `content/events/`: 772 in JSON, plus roughly 500 entries in the YAML packs) are mostly written so any country can use them. Only 10
files use `{{uk:|us:}}` wording. For each new country:
- check every event that mentions UK/US-only institutions (NHS, GCSE, council flat, 401k) and give it a local
  version or gate it to its country;
- **≥40 country-specific everyday events** (culture, institutions, slang), around half the UK's 88 city timeline.

## 3. Survey targets (new depth, applies to the UK too)

From `docs/SCREEN_SURVEY.md`. None of this exists yet, for any country. Each one becomes a new row in §2 once its
pack format is designed:

| Survey item | New per-country data needed |
| --- | --- |
| Housing listings | Housing types, era rent/price by neighbourhood, landlord law, council/social housing rules, eviction law |
| Bills and debt | Bill types and era costs, overdraft/credit card/payday availability by era, lending law, bankruptcy law |
| Payslip | Income tax, social insurance and pension rules by year |
| Jobs: +40 deep / +70 light | Local job titles, ladders, era pay scales, unions and strike history, employment law |
| Healthcare | System by era (NHS, insurance, mixed), costs, waiting times, treatments available by year |
| Era dating and activities | Era-specific venues, holidays, cultural moments, how people met |
| Crime and record | Offences and sentences by era, when convictions are spent, background checks |
| Moving country | Flights/visas by era, illegal routes, deportation rules |
| History bending | For each big event: what can change it, and the economic/law links (the `divergence` field) |

## 4. Per-country checklist (copy into `docs/countries/<code>.md`)

```
Country: ____   Main city: ____   PR: ____
[ ] Registry entry (country, city, currency, language variant) - no code edits needed
[ ] Timeline: __ / 88 events · decades covered __/9 · categories __ · all sourced Y/N
[ ] Leaders: national __ (complete Y/N) · city __
[ ] Laws: __ / 20
[ ] CPI __/82 · earnings __/82 · house price __/11 · rent __/11 · FX __/10
[ ] Migration in/out rules __ · illegal-entry rules Y/N
[ ] Education stages __ · finance __ · qualifications __/7
[ ] Justice systems __/6 · media regimes __/5, hooks __/11 · sports __/4
[ ] Neighbourhoods __/30 (by class) · names by decade Y/N · occupations Y/N
[ ] Shared events checked for UK/US-only wording · country events __/40
[ ] Fidelity: verification pass done · low-confidence share __% · unknowns listed
[ ] npm run validate:content clean · npm test clean · observe run shows no blank text
```

## 5. Order

Big economies first (Survey World Q1): **Germany, France, Japan, China, Canada, Australia, Italy, Spain, Brazil,
India**, then 10 more to be chosen. One at a time: each country passes §4 before the next one starts.

Progress (Dec 2026): **Germany** meets every §4 line and Berlin is playable. Rent and house prices are sourced only
from 2014/2015; earlier years are modelled. See `docs/countries/de.md`.
