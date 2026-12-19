# Sources — UK fertility by decade (C-M2-02)

Researcher-pass notes only. No fertility pack is written: the `fertility` pack kind is a proposal in `docs/agents/PROPOSALS.md` (needs owner approval and `npm run schemas` first).

## Sources opened this session

### 1. ONS — Total Fertility Rate, England and Wales, 1938 to 2020 (data table)

- Title: "Births in England and Wales: summary tables" / figure "Total Fertility Rate, England and Wales, 1938 to 2020".
- URL: https://www.ons.gov.uk/generator?format=csv&uri=/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/bulletins/birthsummarytablesenglandandwales/2020/82f4d84f
- Unit on the page: "Total fertility rate (number of children per woman)". Page note: "The total fertility rate is the average number of live children that a group of women would bear if they experienced the age-specific fertility rates of the calendar year throughout their childbearing lifespan."
- Values read directly from the table (sample, one year per decade plus turning points):
  - 1945: 2.04 · 1947: 2.68 · 1950: 2.18
  - 1960: 2.68 · 1964: 2.93 (highest in the series read) · 1970: 2.40
  - 1980: 1.88 · 1990: 1.84 · 2000: 1.65 · 2001: 1.63 (lowest to 2002) · 2010: 1.94 · 2012: 1.94 · 2020: 1.58
- Coverage: England and Wales, single years 1938–2020. Good enough to build decadal points (e.g. a single year per decade or a decade mean) once a schema exists.

### 2. ONS — Births in England and Wales: 2024 (refreshed populations)

- URL: https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/bulletins/birthsummarytablesenglandandwales/2024refreshedpopulations
- Key quotes read on the page: "In 2024, the total fertility rate (TFR) was 1.41 children per woman for England and Wales compared to 1.42 in 2023. The 2024 TFR represents the lowest value on record for the 3rd year in a row."; "The total fertility rate (TFR) for England and Wales has been in decline since 2010"; correction note "the start of total fertility rate (TFR) decline was corrected from 2012 to 2010".
- Coverage: 2024 (and 2023 comparison), plus a 1939–2024 series in Figure 1. Useful to extend the series past 2020.

### 3. ONS — Age-specific fertility rates (from the 2020 summary tables and the 2023 tables)

- URL (2020 age-specific CSV): https://www.ons.gov.uk/generator?format=csv&uri=/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/bulletins/birthsummarytablesenglandandwales/2020/6747a9c8
- Unit: "Live births per 1,000 women in age group". Columns: Under 20, 20 to 24, 25 to 29, 30 to 34, 35 to 39, 40 and over. (The example rows visible in the search result were not opened in full this session; the age-band columns and unit are from the search extract. Re-open the CSV in the verifier pass if age-specific points are used.)
- A 1964–2023 age-specific table also exists (search extract URL: https://www.ons.gov.uk/generator?format=csv&uri=/peoplepopulationandcommunity/birthsdeathsandmarriages/livebirths/bulletins/birthsummarytablesenglandandwales/2023/e90082e9).

## Gaps and caveats

- Figures are England and Wales, not the whole UK (Scotland and Northern Ireland have separate series). State the geography on every point, as the C-S-03 mortality notes do.
- ONS revised population estimates in 2025; back-series figures for years before 2021 may differ between the 2020 table (opened here) and the 2024/2025 bulletins. A pack should use one consistent vintage and note it.
- The 2024 and 2025 bulletins are the latest; 2025 TFR 1.39 (search extract from the 2025 final-rates bulletin, not opened in full). Re-open in the verifier pass if a 2025 point is added.

## Verifier pass

Not run: no pack exists yet (blocked on the `fertility` pack-kind proposal). The counts will be written here when a pack is made.
