# Germany (DE): West Berlin → Berlin

Owner decision (18 Dec 2026): the first German life is **born in West Berlin**, living through the airlift, the
Wall and 1989, then reunified Berlin as the capital. The game uses West German (FRG) history, money and laws. **East
Berlin / the GDR is a separate future country.** Narration stays in English, with German institutions and terms
(Abitur, Bundestag, Wehrpflicht, D-Mark), the same way the UK and US differ now.

Bar: `docs/COUNTRY_DEPTH_BENCHMARK.md`. Rules: `docs/CONTENT_FIDELITY.md`.

## Checklist

```
Country: DE   Main city: berlin   PR: #2 (snoah986/lifespan)
[ ] Registry entry (country, city, currency, language variant) - see "Engine work" below
[ ] Timeline: 0 / 88 events · decades 0/9 · all sourced -
[x] Leaders: national 11 (complete 1949-2026; no chancellor 1945-49) · city 21 (1945-2026; one open 3-week gap in 1953)
      verification pass: done, 108/116 facts confirmed first time, 0 wrong, 8 dates + 2 missing acting holders fixed
[ ] Laws: 0 / 20
[ ] CPI 0/82 · earnings 0/82 · house price 0/11 · rent 0/11 · FX 0/10 (RM→DM 1948, DM→EUR 1999/2002)
[ ] Migration in/out rules 0 · illegal-entry rules N
[ ] Education stages 0 · finance 0 · qualifications 0/7
[ ] Justice systems 0/6 · media regimes 0/5, hooks 0/11 · sports 0/4
[ ] Neighbourhoods 0/30 (West Berlin districts by class; East districts open from 1990) · names by decade N · occupations N
[ ] Shared events checked for UK/US-only wording · country events 0/40
[ ] Fidelity: verification pass per pack · low-confidence share % · unknowns listed
[ ] npm run validate:content clean · npm test clean · observe run shows no blank text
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

## Next packs, in order

1. Destatis CPI and average earnings (yearly series; Bundesbank for exchange rates).
2. Laws (≥20): Basic Law 1949, currency reform 1948, Wehrpflicht 1956/2011, abortion law 1976/1995, Hartz IV
   2005, minimum wage 2015 and others, from gesetze-im-internet.de and the Bundestag.
3. Berlin timeline (≥88 events, ≥6 per decade).
4. Education (Grundschule → Gymnasium/Realschule/Hauptschule → Abitur), justice, media, sports (football,
   handball, athletics, boxing), neighbourhoods, names.
