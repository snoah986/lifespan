# Sources — UK mortality by cause and decade (C-S-03)

Researcher pass, session 2026-12-19. Each entry: what the source is, what it contains, what decade/cause/age it covers, and the ICD breaks that affect comparability. No figures are written into a pack yet — this file records sources only. A pack is written only after the contract proposal (new pack kind "mortality") is approved and `npm run schemas` has run.

## Target contract (from the engine, src/systems/health.ts:33-42)

`pickCause` selects from eight causes by weighted draw, weights being a function of age and year:

- heart disease — "of heart disease", minAge 30, weight rises above age 45, higher before 1990
- cancer — "of cancer", minAge 25, weight rises above age 50
- stroke — "after a stroke", minAge 40, weight rises above age 65
- pneumonia — "of pneumonia", minAge 0, weight rises above age 75, bump before 1960
- dementia — "with dementia", minAge 70, weight rises above age 80
- road accident — "in a road accident", minAge 5, weight higher below age 30
- fall — "after a fall at home", minAge 0, flat low weight
- other — "of complications after an illness", minAge 0, weight high under age 5, low otherwise

So the data we need is **share of deaths by cause, per age band, per decade** — not age-standardised death rates. Age bands from the engine's weight cutoffs: 0–4, 5–14, 15–29, 30–44, 45–64, 65–74, 75–84, 85+ (the engine uses minAge and age thresholds like `a > 45`, `a > 50`, `a > 65`, `a > 75`, `a > 80`, `a < 30`, `a < 5`). Decades: 1950s to 2010s (the engine's era factor runs from 1945; 1940s can be added later if a source supports it). Geography: England & Wales (or UK where a source is UK-wide) — state which in each pack.

## Sources opened this session

### 1. ONS — Top 10 causes of death by sex and age, England and Wales, 1915–2015

- URL: https://static.ons.gov.uk/visual/2017/09/Top-10-data-download.xlsx
- Title: "Top 10 causes of death by sex and age, England and Wales, 1915-2015" (ONS, downloaded 2017; National Statistics, OGL).
- What it contains: for each quinquennial/selected year from 1915 to 2015, the top-10 ranked underlying causes of death, with rank, ICD code (for that period's revision), underlying cause name, number of deaths (N) and percentage of all deaths (%) — split by sex and by age band. Page text read this session shows Males, age bands 1–4, 5–9, 10–14 (and the table continues for older bands and for Females in the spreadsheet, which was truncated in the read).
- Coverage for C-S-03: this is the single best-fit source for "share of deaths by cause per age band per decade". It gives percentage directly (so per_10000_deaths = percentage × 100), by age band, by sex, for selected years across 1915–2015. Decade points can be taken from the years present (1945, 1955, 1965, 1975, 1985, 1995, 2005, plus 2015-ish). The spreadsheet itself must be opened in the verifier pass to read the exact cells for each cause/age/year — the page text read this session only shows the top of the Males table (1–4, 5–9, 10–14) and the header structure.
- ICD breaks (from the ONS page): ICD-1 1901–1910, ICD-2 1911–1920, ICD-3 1921–1930, ICD-4 1931–1939, ICD-5 1940–1949, ICD-6 1950–1957, ICD-7 1958–1967, ICD-8 1968–1978, ICD-9 1979–2000, ICD-10 2001–present. Causes are not directly comparable across revisions — this is stated on the ONS page ("causes of death are not directly comparable across different versions of the ICD"). Each decade point must be annotated with the ICD revision in force.
- ICD→engine-cause mapping notes (to be confirmed against the actual spreadsheet cells in verifier pass):
  - heart disease: ONS cause names vary by revision (e.g. "Bronchopneumonia" is respiratory, not heart; "Ischaemic heart disease" appears under ICD-8/9/10; "Diseases of the circulatory system" is the broad ICD chapter I00–I99 used by ONS from ICD-8/9 onward). For the engine's "heart disease" we want the acute ischaemic/coronary end, not the whole circulatory chapter. Confirm exactly which ONS rows map.
  - cancer: ONS "Malignant neoplasm" rows (ICD-8 code 191/193, ICD-9 C71/C74/C91/C49, ICD-10 C-codes) — cancer as a group is ICD-10 C00–D48 (ONS 1983–2013 uses this).
  - stroke: ONS cerebrovascular rows (ICD-8/9 430–438 range, ICD-10 I60–I69). BHF calls this CBVD; ONS "cerebrovascular diseases" in leading causes.
  - pneumonia: ONS respiratory rows — "Bronchopneumonia", "Lobar pneumonia", "Pneumonia (type not stated)", ICD-10 J12/J18/J00–J99 respiratory chapter. Note ONS 1983–2013 warns that changes in pneumonia coding rules affect apparent trends ("Some of the decreases and increases in ASMRs between 1983 and 2001 are as a result of changes in the rules for coding cause of death to pneumonia").
  - dementia: appears in ONS leading causes only in later years (ICD-10 F01/F03/G30; ONS 2024/2025 bulletins list "Dementia and Alzheimer's disease" as leading cause). Likely absent or under a different name in early decades — a gap to record per decade.
  - road accident: NOT in the ONS top-10 by-age cause table reliably for all years (road injury deaths are classified under external causes, ICD-8/9 E800–E848-ish / V01–V99, ICD-10 V01–V99). For the engine's "road accident" share, use DfT road fatalities (see source 4) divided by all-cause deaths for the same age band — that's a derived share, not a cause-of-death table row. Record as derived, with both sources cited.
  - fall: ONS external causes / "Accidental injury by fall" rows appear in the top-10 for younger ages in some decades (e.g. 1945 1–4 row: "Accidental injury by fall, crushing, etc."). Falls as a share for older ages may not be in the top-10 in all decades — a gap to record.
  - other: the residual = 100% minus the sum of the above seven. Record the residual explicitly.

### 2. ONS — Mortality in the United Kingdom: 1983–2013 (article)

- URL: https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/deaths/articles/mortalityintheunitedkingdom/19832013
- Title: "Mortality in the United Kingdom: 1983–2013" (ONS, released 11 December 2014; accredited official statistics).
- What it contains: age-standardised mortality rates (ASMRs) per 100,000 for UK and constituent countries, 1983–2013; deaths by three broad disease groups — cancers (ICD-10 C00–D48), circulatory diseases (I00–I99), respiratory diseases (J00–J99); deaths by age group (percentage distribution of all deaths by age group for selected years); total deaths; infant mortality. Figure 4 gives the percentage distribution of all deaths by age group for selected years (UK) — useful as a cross-check for the age-band denominator, but it is UK-wide and age-standardised, not England & Wales by cause.
- Coverage for C-S-03: from 1983 only, and only broad groups (cancer / circulatory / respiratory), not the engine's finer causes. Useful as a cross-check and for the post-1983 circulatory-vs-cancer shift ("Cancer was the most common broad disease group in 2013 … a change from a decade earlier, where circulatory diseases were the most common cause of death"). ICD-10 coding from 2001 (page note 5: "From January 2001 information on cause of death in England and Wales has been coded to ICD-10 … replaces ICD-9, which has been in use since 1979"). For 1979–2000, ICD-9 applies.
- Not used for per-cause per-age-band shares directly; used as a cross-check only.

### 3. BHF — Heart and Circulatory Disease Statistics compendium (2019 and 2023 editions)

- 2019 URL: https://www.bhf.org.uk/-/media/files/for-professionals/research/heart-statistics/bhf-statistics-compendium-2019-final.pdf?rev=cfa930cd90ca4a69be58261960480195
- 2023 URL: https://www.bhf.org.uk/-/media/files/for-professionals/research/heart-statistics/bhf-statistics-compendium-2023.pdf
- Title: "Heart and Circulatory Disease Statistics 2019" / "2023" (BHF, in collaboration with University of Birmingham IHR for 2019; BHF analysis of official UK mortality data). The 2023 compendium lists source as "England and Wales pre-2013: ONS archive and 2024 correspondence; 2013 onwards: ONS Nomis Mortality Statistics (nomisweb.co.uk/datasets/mortsa)".
- What it contains: age-standardised death rates (ASDR, per 100,000) for all heart & circulatory diseases (CVD), coronary heart disease (CHD), and stroke (CBVD), all ages and under-75, by UK nation and England/Wales/Scotland/NI, from 1969 (stroke from 1969; CHD from 1971 in some tables) and number-of-deaths tables (1.9/1.11/1.13 in 2023) from 1961. The 2019 edition has T1.7 (stroke ASDR all ages, 1969–2017) and T1.5 (CHD ASDR, 1971–2017).
- Coverage for C-S-03: these are ASDRs and counts, NOT share-of-deaths. They are useful for the heart/stroke engine causes because they give the long trend (1961 onward for counts; 1969/1971 onward for rates) and the UK/nation split. To get a share, divide the count by total deaths for the same age band and year — but BHF counts are all-ages (and under-75), not by the engine's age bands, except where the compendium breaks down by age (T1.1/T1.2 in 2019 are deaths by cause by gender and age for a single year, 2017 — not by decade). So BHF provides the heart/stroke trend and counts, but not the per-age-band per-decade share on its own. The ONS top-10 spreadsheet (source 1) is the primary source for share; BHF is a cross-check for heart/stroke counts and trends.
- ICD→engine-cause mapping: BHF "CHD" = ischaemic heart disease (ICD-10 I20–I25; "also known as ischaemic heart disease (IHD)"). BHF "stroke (CBVD)" = cerebrovascular disease, ICD-10 I60–I69. BHF "all CVD" = I00–I99 plus some conditions coded elsewhere (glossary notes congenital heart disease and vascular dementia are coded outside I00–99). For the engine's "heart disease", CHD is the closest match, not all CVD — note this.
- ICD breaks affecting BHF series: BHF series are age-standardised and recoded to a consistent definition across years where possible, but the underlying ONS cause coding still moves ICD-5/6/7/8/9/10 across 1945–2020. The BHF compendium's own notes should be checked for where series are break-adjusted.

### 4. DfT — Reported Road Casualties Great Britain (RRCGB) annual reports, RAS40007 time series

- 2012 complete report URL: https://assets.publishing.service.gov.uk/media/5a75b7ee40f0b67b3d5c8ae5/rrcgb-2012-complete.pdf
- 2014 report URL: https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/448037/rrcgb-2014.pdf
- 2015 report URL: https://assets.publishing.service.gov.uk/media/5a815b4fe5277a2e8ab538da/rrcgb-2015.pdf
- Title: "Reported Road Casualties Great Britain: <year>" (DfT; National Statistics; source STATS19 police reports).
- What it contains: annual road fatalities (killed) for Great Britain from 1949 onward (the RRCGB head table RAS40007 "Reported road accidents and casualties, Great Britain, 1950–<year>" gives killed numbers by year from 1950; the 2012 complete report gives fatalities by year back to 1946 in a long table). Also fatalities by road user (car occupant, pedestrian, motorcyclist, pedal cyclist, other) and by severity. The "Facts on road fatalities" DfT note (2015) gives GB fatalities: 9,169 in 1941, 4,886 in 1979, 1,713 in 2013; "since records began in 1926, reported road fatalities have fallen by almost 80 per cent".
- Coverage for C-S-03: this is the source for the engine's "road accident" cause. It gives fatalities by year (and by road user), Great Britain, from 1949/1950. To get a share of deaths by age band, we need road fatalities for the engine's age bands — RRCGB gives fatalities by road user, not by the engine's age bands in the headline table, so age-band road-death shares are a GAP unless a DfT table breaks road fatalities by age (some DfT tables do give age of casualty; this must be checked in verifier pass and recorded as present or gap per decade). The headline road-death count per year, divided by all-cause deaths for the same year and age band, gives the road-accident share — but that requires the all-cause age-band denominator from ONS source 1 or 5.
- Geography: Great Britain (not Northern Ireland). Note the difference from England & Wales / UK when combining with ONS sources.
- ICD note: road deaths are not in the ONS cause-of-death ICD tables as a single "road accident" row in the same way — they are external causes (ICD-10 V01–V99; ICD-9 E800–E848 / V-series). The engine's "road accident" is better sourced from DfT than from the ONS cause table.

### 5. ONS — Deaths registered in England and Wales (Series DR) reference tables + Nomis MORTSA

- Series DR URL: https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/deaths/datasets/deathsregisteredinenglandandwalesseriesdrreferencetables
- 2025 edition XLSX: https://ons.gov.uk/file?uri=/peoplepopulationandcommunity/birthsdeathsandmarriages/deaths/datasets/deathsregisteredinenglandandwalesseriesdrreferencetables/2025/annualdeathregistrations2025.xlsx
- Nomis MORTSA URL: https://nomisweb.co.uk/datasets/mortsa
- Title: "Deaths registered in England and Wales" (ONS Series DR; 2025 edition released 25 September 2026; National Statistics; OGL). Nomis MORTSA is the underlying ONS dataset (mortality statistics by year, age, sex, underlying cause, area).
- What it contains: annual deaths by age, sex, selected underlying cause; both numbers of deaths and mortality rates over time; single-year-of-age tables (England & Wales from 1963, UK from 1974). The lead bulletin (e.g. 2024, 2025) gives leading causes by ICD-10 chapter: 2024 leading causes — dementia & Alzheimer's 68,273 (12.1%); ischaemic heart diseases 54,097 (9.6%); chronic lower respiratory 31,087 (5.5%); cerebrovascular 29,207 (5.2%); malignant neoplasms next. 2025: dementia & Alzheimer's 72,272 (12.7%).
- Coverage for C-S-03: this is the modern ongoing source for the denominator (total deaths by age band, by year) and for cause breakdown by ICD-10 chapter from 2001 onward. For the engine's causes, the ICD-10 chapter mapping is: heart disease → I00–I99 (circulatory; for the engine's "heart disease" prefer ischaemic heart disease I20–I25); cancer → C00–D48 (neoplasms); stroke → I60–I69 (cerebrovascular); pneumonia → J12–J18 (within J00–J99 respiratory); dementia → F01/F03/G30 (Alzheimer's). Note the ONS leading-cause bulletins use these ICD-10 chapter labels.
- ICD breaks: ICD-10 from 2001; ICD-9 1979–2000; ICD-8 1968–1978; ICD-7 1958–1967; ICD-6 1950–1957; ICD-5 1940–1949. Series DR tables per year reflect the coding in force that year. The combined dataset (Series DR reference tables) was restructured in 2022 (merged previous death summary / deaths by single year of age / series DR tables into one).
- For decadal shares pre-2001, the ONS top-10 spreadsheet (source 1) is the cleaner per-age-band per-cause source; Series DR / Nomis is the ongoing modern source and the denominator source for road-accident shares.

### 6. ONS — Annual deaths and mortality rates, 1938 to 2020 (provisional) — ad hoc FOI response

- URL: https://www.ons.gov.uk/aboutus/transparencyandgovernance/freedomofinformationfoi/deathsintheukfrom1990to2020
- Title: "Deaths in the UK from 1990 to 2020" (ONS FOI response, released 5 February 2021; points to the ad hoc dataset "Annual deaths and mortality rates, 1938 to 2020 (provisional)" released 12 January 2021).
- What it contains: crude mortality rate (per 100,000) and age-standardised mortality rate (per 100,000) for England and Wales, by year, 1990–2020 (with the underlying dataset going back to 1938). The FOI page gives the full table 1990–2020 (deaths, population in thousands, crude rate, ASMR).
- Coverage for C-S-03: this is all-cause only (crude and ASMR), not by cause. Useful as a denominator cross-check and for the all-cause trend, but not a cause-by-cause source. Note: 2020 data is provisional (stated on the page). Geography: England & Wales (the ONS FOI response states ONS is responsible for England & Wales; NRS and NISRA for Scotland and NI).
- ICD note: ASMR in this series is age-standardised; for C-S-03 we want shares, so this is a cross-check only.

## ICD revision breaks (1945–2020) — summary table for annotation

Each decade point in a mortality pack must state the ICD revision in force for that year, because cause names/codes change across revisions. From ONS source 1 page:

| Period | ICD revision | Effect for C-S-03 |
|---|---|---|
| 1945–1949 | ICD-5 | Baseline decade for the engine's era factor start (1945). Cause names pre-date modern ICD groupings. |
| 1950–1957 | ICD-6 | First WHO ICD; cause comparability changes vs ICD-5. |
| 1958–1967 | ICD-7 | |
| 1968–1978 | ICD-8 | CHD/circulatory groupings become more standardised; BHF heart series starts 1969. |
| 1979–2000 | ICD-9 | |
| 2001–present | ICD-10 | ONS leading-cause chapters (C00–D48 cancer, I00–I99 circulatory, J00–J99 respiratory, I60–I69 stroke, F01/F03/G30 dementia). |

Across these revisions, the same engine cause may be coded under different ONS rows. Each pack point's `sources` must cite the ONS top-10 spreadsheet cell (or the series DR table) for that exact year, and the `note` field must state the ICD revision in force and any recoding assumption (e.g. "heart disease = ischaemic heart disease I20–I25 under ICD-10; for ICD-8/9 years mapped to the closest circulatory-cause row available").

## Gaps (record as gaps, never fill with estimates)

- Road accident age-band shares: DfT RRCGB gives road fatalities by year and road user from 1949/1950 (Great Britain), but the headline table does not give road fatalities by the engine's age bands. If a DfT age-of-casualty table exists for a given decade, record it as present; otherwise record road-accident share as a GAP per age band / decade, citing DfT for the total and ONS for the denominator, and do not invent an age split.
- Dementia pre-2001: dementia as a distinct leading cause is an ICD-10-era phenomenon in ONS leading-cause tables (F01/F03/G30). In early decades it may be absent or coded under senility/other. Record as a gap or as "not separately reported" per decade, with the ICD revision noted — never invent a dementia share for 1950s–1970s.
- Pneumonia coding-rule breaks: ONS 1983–2013 explicitly warns that changes in pneumonia coding rules affect apparent pneumonia trends between 1983 and 2001. Annotate pneumonia points with this caveat.
- Heart disease vs circulatory chapter vs CHD: the engine's "heart disease" most closely matches CHD (ischaemic heart disease), not the whole circulatory chapter (I00–I99) and not all CVD. This mapping choice must be stated in each heart-disease pack and kept consistent across decades. BHF's all-CVD series is wider than the engine's "heart disease".
- Cancer group vs site-specific: ONS top-10 gives site-specific malignant neoplasm rows (brain, leukaemia, etc.) in some age bands, and cancer as a group in others. For the engine's "cancer" cause, the group (C00–D48, or the sum of malignant neoplasm rows in earlier ICDs) is the match. Decide and state the rule per decade.
- Geography mixing: ONS top-10 is England & Wales; BHF heart/stroke series is UK (and by nation); DfT road fatalities are Great Britain. State the geography in each pack and do not mix GB road deaths with England & Wales all-cause denominator without noting it.

## Confidence judgments (for when packs are written)

- ONS top-10 spreadsheet (source 1): HIGH confidence for the years/cells it directly covers, once each cell is opened and read in the verifier pass; MEDIUM where a cause must be mapped across ICD revisions or aggregated from site-specific rows; LOW where a mapping is uncertain (e.g. dementia pre-2001, falls in older ages where not in top-10).
- BHF compendium (source 3): HIGH for the heart/stroke counts and ASDR trends it publishes (it is a published analysis of ONS data with cited sources); MEDIUM for using it to derive a share (requires an external denominator).
- DfT RRCGB (source 4): HIGH for total road fatalities by year (National Statistics, STATS19); MEDIUM/LOW for age-band splits depending on whether an age-of-casualty table is available for that decade.
- ONS Series DR / Nomis (source 5): HIGH for modern (2001+) cause-by-chapter breakdown and for the all-cause denominator; MEDIUM for earlier years when reading across ICD revisions.
- ONS 1938–2020 ad hoc / FOI (source 6): HIGH for all-cause crude/ASMR by year; not a cause source.

## What still needs to happen before a pack is written

1. Owner approves the proposal in this doc (new pack kind "mortality" + metric "share_of_deaths_per_10000" + unit "per_10000_deaths") and `npm run schemas` runs to add `docs/schemas/pack.mortality.schema.json`.
2. Verifier pass: re-open each source URL (spreadsheet cells, BHF tables, DfT tables, ONS leading-cause bulletins) in this session and confirm each chosen figure. Mark each figure CONFIRMED / WRONG / DOESN'T SAY / UNREACHABLE. Fix or remove non-CONFIRMED.
3. Write the first mortality pack (likely `content/mortality/uk_stroke_65_74.json` or similar) against the new schema, with `sources` (title + URL opened this session) and `confidence` on every point, ICD revision in `note`, gaps left as gaps.
4. 10 random owner spot-check items in the PR body, per the two-pass rule.

## Sources list (title — URL — opened this session)

- ONS, "Top 10 causes of death by sex and age, England and Wales, 1915-2015" — https://static.ons.gov.uk/visual/2017/09/Top-10-data-download.xlsx — opened 2026-12-19.
- ONS, "Mortality in the United Kingdom: 1983-2013" — https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/deaths/articles/mortalityintheunitedkingdom/19832013 — opened 2026-12-19.
- BHF, "Heart and Circulatory Disease Statistics 2019" — https://www.bhf.org.uk/-/media/files/for-professionals/research/heart-statistics/bhf-statistics-compendium-2019-final.pdf?rev=cfa930cd90ca4a69be58261960480195 — opened 2026-12-19.
- BHF, "Heart and Circulatory Disease Statistics 2023" — https://www.bhf.org.uk/-/media/files/for-professionals/research/heart-statistics/bhf-statistics-compendium-2023.pdf — opened 2026-12-19.
- DfT, "Reported Road Casualties Great Britain: 2012" (complete report, includes RAS40007 long series) — https://assets.publishing.service.gov.uk/media/5a75b7ee40f0b67b3d5c8ae5/rrcgb-2012-complete.pdf — opened 2026-12-19.
- DfT, "Reported Road Casualties Great Britain: 2014" — https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/448037/rrcgb-2014.pdf — opened 2026-12-19.
- ONS, "Deaths registered in England and Wales" (Series DR reference tables, 2025 edition) — https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/deaths/datasets/deathsregisteredinenglandandwalesseriesdrreferencetables — opened 2026-12-19.
- Nomis, "Mortality statistics - underlying cause, sex and age" (ONS underlying dataset) — https://nomisweb.co.uk/datasets/mortsa — opened 2026-12-19.
- ONS, "Deaths in the UK from 1990 to 2020" (FOI response pointing to "Annual deaths and mortality rates, 1938 to 2020 (provisional)") — https://www.ons.gov.uk/aboutus/transparencyandgovernance/freedomofinformationfoi/deathsintheukfrom1990to2020 — opened 2026-12-19.

## Engine contract (re-stated for the pack designer)

From `src/systems/health.ts`, function `pickCause(rng, age, year)` at lines 33–42:

```
const CAUSES: { cause: string; minAge: number; weight: (age: number, year: number) => number }[] = [
  { cause: 'of heart disease',  minAge: 30, weight: (a, y) => (a > 45 ? 3 : 0.5) * (y < 1990 ? 1.4 : 0.9) },
  { cause: 'of cancer',         minAge: 25, weight: (a) => (a > 50 ? 3 : 1) },
  { cause: 'after a stroke',    minAge: 40, weight: (a) => (a > 65 ? 2 : 0.6) },
  { cause: 'of pneumonia',      minAge: 0,  weight: (a, y) => (a > 75 ? 1.5 : 0.3) + (y < 1960 ? 0.5 : 0) },
  { cause: 'with dementia',     minAge: 70, weight: (a) => (a > 80 ? 2 : 0.5) },
  { cause: 'in a road accident', minAge: 5, weight: (a) => (a < 30 ? 1.5 : 0.3) },
  { cause: 'after a fall at home', minAge: 0, weight: () => 0.3 },
  { cause: 'of complications after an illness', minAge: 0, weight: (a) => (a < 5 ? 3 : 0.4) },
];
```

`pickCause` filters to causes whose `minAge <= age`, then weighted-picks. The pack's purpose is to inform the relative shape of cause shares by decade/age (informing whether the weights above are in the right order of magnitude and trend), NOT to replace `baseAnnualMortality`/`eraFactor`, which set the absolute death probability. A mortality pack therefore holds share-of-deaths (per_10000_deaths), per cause, per age band, per decade.

