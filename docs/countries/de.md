# Germany (DE): West Berlin → Berlin

Owner decision (18 Dec 2026): the first German life is **born in West Berlin**, living through the airlift, the
Wall and 1989, then reunified Berlin as the capital. The game uses West German (FRG) history, money and laws. **East
Berlin / the GDR is a separate future country.** Narration stays in English, with German institutions and terms
(Abitur, Bundestag, Wehrpflicht, D-Mark), the same way the UK and US differ now.

Bar: `docs/COUNTRY_DEPTH_BENCHMARK.md`. Rules: `docs/CONTENT_FIDELITY.md`.

## Checklist

```
Country: DE   Main city: berlin   PR: #2 (snoah986/lifespan)
[x] Registry entry: country, city, currency (RM → DM → €), wording variant 'de', offices, names, Berlin map
[x] Timeline: 94 / 88 events · decades 9/9 (8–14 each) · all sourced · verified (corrections applied)
[x] Leaders: national 11 · city 21 · verified
[x] Laws: 29 / 20 (federal + Berlin, 1948–2024) · verified; conditional laws anchored to chancellors
[x] CPI 79/82 (from 1948) · earnings 82/82 · FX DM/$ 1948–98, $/€ 1999–2026 · verified
    rent 23 points (Mietspiegel 2014–2023 sourced, rest modelled) · house price 27 points (Gutachterausschuss
    2015–2024 sourced, rest modelled) · source IBB Wohnungsmarktbericht 2025 Tabellenband
[x] Migration in rules 7 eras (1955–2026) · verified · illegal-entry rules: none yet
[x] Education stages 7 · finance 7 points (Hörergeld, Honnef, BAföG eras) · qualifications 10 · verified
[x] Justice systems 4 · media regimes 8, hooks 9 · sports 2 (football, handball) · verified
[x] Neighbourhoods 26 (24 West + 2 East from 1990) · names by decade · parents' occupations by class and sex
[x] Shared events checked for UK/US-only wording (one fixed) · country events 40/40
[x] Fidelity: verification pass per pack · low-confidence share 2.0% of sourced items · unknowns listed below
[x] npm run validate:content clean · npm test clean · observer: 30 Berlin lives, 0 unresolved placeholders
[x] playable = true
```

## Done so far

| Pack | File | Holders | Sources | Status |
| --- | --- | --- | --- | --- |
| Federal Chancellors 1949–2026 | `content/history/de_chancellors.json` | 11, including Scheel (acting, 1974) | German chancellor list (exact dates), English office table, Federal Chancellery official list (names and years) | **Verified** |
| Berlin city heads 1945–2026 | `content/history/berlin_mayors.json` | 21, including acting holders Friedensburg (1947) and Amrehn (1957) | German list of Berlin mayors (exact dates, acting holders), English list | **Verified** |

### What the cross-checks found (log)

- **English Wikipedia contradicts itself on Stobbe:** it lists his start as 2 May 1978, but its own entry ends
  Schütz on 2 May 1977, and the German list says Stobbe served 1977–1981. The pack uses 1977 and marks it `medium`.
- **Erhard and Kiesinger** start dates differ by one day between two tables on the same Wikipedia page
  (15 vs 16 Oct 1963, 30 Nov vs 1 Dec 1966). The pack uses the office table and marks them `medium` until verified.
- **1957 gap, wrong at first:** the research pass said no source named an acting Governing Mayor after Suhr died.
  The verifier found Franz Amrehn (CDU, acting, 30 Aug–3 Oct 1957) in the German list of mayors, and he's now in.
  The process worked as intended: the gap had been left open, not filled with a guess.
- **Verification pass (separate agent, 18 Dec 2026):** 108 of 116 facts confirmed first time, 0 wrong. 8 dates were
  contested because the English lists use resignation dates where the German lists use the date the successor took
  office (Adenauer/Erhard 1963, Erhard/Kiesinger 1966, Ostrowski 1946–47, Schroeder 1947, Schreiber 1953). The packs
  now use the German dates, with the difference noted. Two acting holders were added (Friedensburg Apr–May 1947,
  Amrehn 1957). One gap stays open: 29 Sep–22 Oct 1953 (Reuter died, Schreiber not yet elected; no source names an
  acting holder).
- **Erhard's party:** the sources note he may never have formally joined the CDU. He's listed as CDU, the party he
  governed for, and the source note says so.
- **1948:** Ferdinand Friedensburg deputised for Louise Schroeder (14 Aug–1 Dec 1948). This is folded into her entry
  and noted.

## Engine work this country needs (what the compiler reports)

Adding `'DE'` to `COUNTRIES` and `'berlin'` to `CITIES` produces exactly **16 type errors**, each one a
`byCountry(...)` call with no German value, plus the registry entries themselves:

| Where | Needs a German value for |
| --- | --- |
| `src/world/countries.ts` | Country profile (currency, locale `de-DE`, home city, law and justice jurisdictions, immigration agency, leader `de_chancellor`) and city profile (neighbourhoods, hubs, tagline, leader `berlin_mayor`) |
| `src/paths/powerCards.ts` (5) | No-confidence or impeachment equivalents (constructive vote of no confidence, Art. 67 GG), and similar |
| `src/systems/royalty.ts` (3), `src/paths/politics.ts` (2) | Decision: no German royalty or politics path at first (politics offices need research) |
| `src/engine/schooling.ts` (2) | Bat-and-ball sport, school wording |
| `src/paths/syndicate.ts`, `src/paths/fraud.ts` | Syndicate names, the financial-crime regulator (BaFin / public prosecutor) |

Then adding the language variant `'de'` to `Region` flags about 110 `byRegion` wording spots (courts, schools, exams,
military, taxes). Every German term needs a source too.

**Currency (contract change):** `Currency` needs Reichsmark (1945–20 Jun 1948), Deutsche Mark (from the 1948 currency
reform) and euro (book money 1999, cash 2002), and the currency has to depend on the date, which the registry
doesn't support yet. Exchange rates need Bundesbank sources.

**West Berlin specifics to research before writing systems:** West Berlin residents were exempt from
Bundeswehr conscription until 1990 (a known reason young West Germans moved there; to be sourced); the
Allied status of Berlin; the 1948–49 airlift; transit to West Germany; the Wall 1961–1989.

## What is done (Dec 2026)

| Area | Where | Notes |
| --- | --- | --- |
| Economics | `content/economics/de_*.json`, `dem_per_usd.json`, `usd_per_eur.json` | CPI rebased to 2023 = 100 from three Destatis series; earnings from SGB VI Anlage 1; Bundesbank FX. |
| Laws | `content/laws/de_laws_1.json` | 29 laws. Engine fix: a conditional law with no `breaksIf` used to count as diverged, so these never took effect. |
| Timeline | `content/history/berlin_1945_2026.json` | 94 events; global events copied for DE so Berlin lives see them. |
| Systems | `content/{education,qualifications,justice,media,sports,migration}/de_*.json` | Verified; 15 corrections applied (BZRG dates and clocks, SFB radio/TV, NetzDG → DDG, BAföG 1970s mix, nursing titles, naturalisation before 1991). |
| Events | `content/events/berlin_life_1.json` | 40 events; each historical detail checked against the timeline's sources before verification. |
| Engine | `src/paths/paths.ts`, `src/engine/university.ts`, `src/engine/schooling.ts`, `src/world/neighbourhoods.ts` | Call-up only after 3 Oct 1990 and before the 1 Jul 2011 suspension (West Berlin exemption), with civilian service; German grades; BAföG-era funding labels; Berlin's own neighbourhood pressures; East districts from 1990. |
| Housing | `src/systems/housing.ts` | Lenders now apply an affordability test (all countries); Berlin's earnings-based price fallback had exposed doomed mortgages. |

## Open items and known unknowns

- **Rent and house prices:** sourced only from 2014 (rent, Berliner Mietspiegel city average) and 2015 (price, the
  Gutachterausschuss mean for converted flats built up to 1919), both from the IBB Wohnungsmarktbericht 2025 Tabellenband.
  The flat sizes (60 m² rented, 70 m² bought) are modelled. Earlier years hold rent and prices at their 2014/2015
  share of average earnings, so West Berlin's rent control on older flats (into the late 1980s), the 1990s–2000s slump and
  the 2010s boom are not in the curve. The independent check judged 2000–2010 flat prices likely 1.3–1.8× too high;
  no sourced series was found to correct them. Owner-occupied flats exist only from the WEG (in Berlin 10 Aug 1951). Rent is what a sitting tenant pays: new lets cost about twice as much (IBB median asking rent
  2025: €15.78/m²), which the game does not yet separate.
- **Bank rate:** no DE series (nor UK/US); mortgages use the shared 5% fallback plus the macro cycle.
- **Not sourced yet:** Berlin's switch-over year from the teaching Staatsexamen to the Master of Education; the year of
  BAföG's 1970s grant-plus-loan change (modelled at 1976); pre-1991 naturalisation periods (discretionary; 15 years used
  as a stand-in, low confidence); call-up shares and service lengths by year (modelled 45% and 9 months).
- **More East Berlin districts** need sourced class descriptions before they are added.
- **Qualifications vs player records:** players' qualification ids are generic (`level1`…), set in
  `src/engine/schooling.ts`, and never match pack credential ids, so credential-based migration checks cannot match.
  This affects every country.
