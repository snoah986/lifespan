# C-PT-05 — Sourced data for A-PT-02, A-PT-03, A-PT-06 and A-PT-09

Status: RESEARCHER + VERIFIER PASS DONE (19 Dec 2026; verifier re-check passed on all 15 corrected items).
Scope: raising of the participation age and youth age rules; youth and apprentice wages by era; youth justice
disposals by era (UK, US/New York, Germany); per-district rents and characteristics by era for London, New York
and Berlin.

Conventions:
- Every figure has a source id from §6 and a confidence (`high`, `medium`, `low`).
- `high` = primary/official source opened in this session and the figure is stated directly.
- `medium` = official source opened, but the figure is an asking/ad-hoc series, a secondary table, or a conversion.
- `low` = modelled backcast or an anchor from a secondary/older source; do not present as an exact historical fact.
- Money: UK pence/old pence, US cents, Berlin EUR per m² per month. No decimals in content packs; this file keeps
  the source decimals so Agent A can convert once.
- **ASSUMED (A-PT-09):** official district-level rent data exists only for the 2020s. Older-era district values in
  §5.4 are a low-confidence model: take the 2024/25 district anchor and scale it by the citywide rent curve already
  in `content/economics/` (London, New York) or by the Berlin Mietspiegel anchors. Do not label the result as a
  measured historical rent.

---

## 1. Raising of the participation age and youth age rules (A-PT-02)

| Item | Fact | Source | Confidence |
|------|------|--------|------------|
| England school leaving age 1947 | Raised from 14 to 15 on 1 April 1947 (Education Act 1944 s.35; postponed from 1945). | S14, S15 | high |
| England school leaving age 1973 | Raised from 15 to 16; first cohort affected reached 15 in academic year 1972/73 (DES Circular 8/71: order expressed to come into operation on 1 September 1972; commonly described as 1973). | S14, S16, S53 | medium |
| England participation age 2013 | Education and Skills Act 2008 Part 1 commenced 28 June 2013 with a transitory provision: duty applies until the first anniversary of ceasing compulsory school age (end of academic year in which the young person turns 17). | S1, S2 | high |
| England participation age 2015 | Full duty to age 18 from the 2015/16 academic year (pupils leaving Year 11 in summer 2014 or later must continue until at least their 18th birthday). | S3, S4 | high |
| England options 16–18 | Full-time education; apprenticeship; or 20+ hours/week work or volunteering combined with part-time education/training. | S3 | high |
| England school leaving date | Can leave school on the last Friday in June if 16 by the end of the summer holidays; the duty then runs to 18. | S3 | high |
| UK National Minimum Wage entitlement | Must be at least school leaving age to get NMW; 21+ for National Living Wage. | S5 | high |
| New York age of criminal responsibility | Raised from 16 to 18: 17 from 1 Oct 2018, 18 from 1 Oct 2019 (Raise the Age, enacted 10 Apr 2017). | S6, S7 | high |
| New York court split from 1 Oct 2019 | 16–17-year-olds charged with Penal Law misdemeanours: Juvenile Delinquents in Family Court. Felonies: Adolescent Offenders starting in Youth Part of Supreme/County Court. Vehicle & Traffic Law misdemeanours remain adult local criminal court. | S6 | high |
| New York juvenile age | Juvenile Delinquent: over 7 and under 18 (effective 1 Oct 2019); Family Court; no adult jail; no criminal record. | S8 | high |
| New York Youthful Offender | Eligible at least 14 and under 19; court decides at sentencing; avoids permanent criminal record. | S8 | high |
| Germany age of criminal responsibility | Under 14 at the time of the act is not culpable (StGB §19). | S9 | high |
| Germany juvenile / young adult | Juvenile = 14 to under 18 at the time of the act; Heranwachsender (young adult) = 18 to under 21 (JGG §1(2)). | S10 | high |
| Germany young adults | JGG §§4–8, 9 no.1, 10, 11, 13–32 apply to a young adult if maturity at the time of the act was that of a juvenile, or the act is a youth offence by nature/circumstances/motive; max youth sentence 10 years (15 for murder in special severity). | S11 | high |
| Germany statutory minimum wage | Introduced 1 Jan 2015 at €8.50/hour; does not apply to under-18s or apprentices (vocational trainees). | S12, S13 | high |

Implementation note for A-PT-02: the leaving-age gate should read the era rule, not a fixed 16: 1947–1972 = 15;
1973–2012 = 16; 2013–2014 = 16 plus participation to end of academic year turning 17; 2015+ = 16 plus
participation to 18. The "Leaving Age" card must fire after GCSE results in summer of Year 11, not on the 16th
birthday.

---

## 2. Youth and apprentice wages by era (A-PT-06)

### 2.1 UK statutory rates (hourly, GBP)

| Effective | 21+ / adult | 18–20 | Under 18 | Apprentice | Source | Confidence |
|-----------|-------------|-------|----------|------------|--------|------------|
| 1 Apr 1999 | £3.60 (22+) | £3.00 | n/a (below school leaving age) | n/a | S17 | high |
| 1 Oct 2004 | — | — | 16–17 rate introduced | — | S17 | high |
| 1 Oct 2010 | — | — | — | Apprentice rate introduced | S17 | high |
| Apr 2019 | £8.21 (25+) | £6.15 | £4.35 | £3.90 | S5 | high |
| Apr 2020 | £8.72 (25+) | £6.45 | £4.55 | £4.15 | S5 | high |
| Apr 2021 | £8.91 (25+) | £6.56 | £4.62 | £4.30 | S5 | high |
| Apr 2022 | £9.50 (25+) | £6.83 | £4.81 | £4.81 | S5 | high |
| Apr 2023 | £10.42 (25+) | £7.49 | £5.28 | £5.28 | S5 | high |
| Apr 2024 | £11.44 (21+) | £8.60 | £6.40 | £6.40 | S5 | high |
| Apr 2025 | £12.21 (21+) | £10.00 | £7.55 | £7.55 | S5 | high |
| Apr 2026 | £12.71 (21+) | £10.85 | £8.00 | £8.00 | S5 | high |
| Apr 2027 | £13.21 (21+) | £11.27 | £8.31 | £8.31 | S5 | high |

Notes:
- 1999–2018 full annual table is in S17; the rows above are the exact cells read in this pass. Use S17 for
  intermediate years; do not interpolate between 1999 and 2019 without reading the table.
- Apprentice rule: apprentice rate applies if under 19, or 19+ in the first year; after that the age rate applies
  (S5, S18).
- 16–17 rate introduced 1 Oct 2004; apprentice rate introduced 1 Oct 2010; adult threshold moved 22→21 in Oct 2010,
  NLW 25+ from Apr 2016, 23+ from Apr 2021, 21+ from Apr 2024 (S5, S17).

### 2.2 UK pre-statutory earnings anchors (weekly, full-time)

| Year | Age 16 | Age 17 | Age 18 | Source | Confidence |
|------|--------|--------|--------|--------|------------|
| Apr 1979 | £34.70 | £40.80 | £49.80 | S19 | high |
| Apr 1980 | £41.90 | £49.60 | £60.70 | S19 | high |
| Apr 1981 | £47.50 | £55.40 | £66.90 | S19 | high |
| Apr 1982 | £50.10 | £59.50 | £71.80 | S19 | high |
| Apr 1983 | £52.60 | £61.40 | £76.40 | S19 | high |
| Apr 1984 | £55.00 | £63.70 | £78.80 | S19 | high |
| Apr 1985 | £60.20 | £70.00 | £83.30 | S19 | high |
| Apr 1986 | £66.80 | £74.50 | £91.50 | S19 | high |
| Apr 1987 | £73.40 | £81.10 | £96.00 | S19 | high |
| Apr 1988 | £79.70 | £92.50 | £107.20 | S19 | high |

Relative earnings before 1979 (S20, high; table covers 1975–1980 only): male age 16 was 53%, 48%, —, 50%,
52%, 53% of adult male (21+) average gross weekly earnings; under-18 male was 58%, 54%, 55%, 54%, 56%, 55%; under-21
male was 68%, 67%, 68%, 68%, 69%, 68%. For 1945–1960, male "juvenile" (under 21) average earnings were 38–45% of
adult male earnings; female juvenile (under 18) 56–67% (S21, high). Use these ratios with the adult earnings
series for pre-1979 youth wages; mark the result low confidence.

### 2.3 New York State minimum wage (hourly, USD)

| Effective | Rate | Source | Confidence |
|-----------|------|--------|------------|
| Before 1960 | Industry-specific rates | S22 | high |
| 1 Oct 1960 | $1.00 | S22 | high |
| 1 Jan 1967 | $1.50 | S22 | high |
| 1 Jul 1970 | $1.85 | S22 | high |
| 1 Jan 1976 | $2.30 | S22 | high |
| 1 Jan 1981 | $3.35 | S22 | high |
| 1 Apr 1991 | $4.25 | S22 | high |
| 31 Mar 2000 | $5.15 | S22 | high |
| 24 Jul 2009 | $7.25 | S22 | high |
| 31 Dec 2013 | $8.00 | S22 | high |
| 31 Dec 2015 | $9.00 | S22 | high |
| 1 Jan 2024 (NYC) | $16.00 | S22 | high |
| 1 Jan 2025 (NYC) | $16.50 | S22 | high |
| 1 Jan 2026 (NYC) | $17.00 | S22 | high |

Notes: from 31 Dec 2016 rates vary by location, industry and (in NYC) employer size (S22). NYC 2024–2026
figures are the "All Employers" basic rates. No separate youth subminimum was found in the NY DOL table; use the
general rate for 16+ and the federal/state child-labour limits for under-16s (not researched here).

### 2.4 Germany apprentice pay anchors (monthly, gross)

| Year | Average | Source | Confidence |
|------|---------|--------|------------|
| 1989 | 694 DM/month (average tariff apprentice pay, West Germany) | S23 | medium |
| 1992 | 920 DM/month (average tariff apprentice pay, old Länder) | S24 | medium |
| 2005 | €623/month (West Germany average tariff apprentice pay) | S25 | medium |
| 2009 | €679/month (West Germany average tariff apprentice pay) | S26 | medium |
| 2010 | €688/month (West Germany average tariff apprentice pay) | S27 | medium |

Notes: Germany had no general statutory minimum wage before 1 Jan 2015; apprentices are excluded from the
statutory minimum (S12, S13). Apprentice pay is set by collective agreements and varies by sector and region;
the figures above are tariff averages, not actual earnings. For 1945–1988 and 1993–2004, use the nearest anchor
and mark low confidence.

---

## 3. Youth justice disposals by era (A-PT-03)

### 3.1 England and Wales

| Era | Framework / disposals | Source | Confidence |
|-----|-----------------------|--------|------------|
| 1948–1997 | Criminal Justice Act 1948 and subsequent sentencing/prison reform markers; doli incapax for under-14s until abolished by Crime and Disorder Act 1998. | S29, S30 | medium |
| 1998–2001 | Crime and Disorder Act 1998: youth offending teams, prevention aim, reprimands and final warnings, Detention and Training Orders (DTO), abolition of doli incapax. | S29, S30 | high |
| 2002–2008 | Referral orders (Youth Justice and Criminal Evidence Act 1999) rolled out nationally April 2002: first-time guilty plea, ages 10–17, youth offender panel contract. | S31, S32 | high |
| 2009–2012 | Youth Rehabilitation Order (YRO) from 30 Nov 2009 (Criminal Justice and Immigration Act 2008 Part 1). | S33, S34 | high |
| 2013–2026 | Legal Aid, Sentencing and Punishment of Offenders Act 2012; current YJB statistics report youth cautions and youth conditional cautions alongside court sentences (referral orders, YRO, DTO, community sentences, fines/discharges). Exact replacement date for reprimands/final warnings not re-verified in this pass. | S35, S36 | medium (replacement date low) |

Recent disposals (England and Wales, year ending March 2025, ages 10–17):
- Around 13,300 children received a caution or sentence, down 3% on the previous year and down 65% on ten years
  earlier (S36, high).
- Around 9,400 community sentences (72% of all sentences); just under 3,000 other sentences (23%), including
  absolute/conditional discharges and fines (S36, high).
- Children serving a DTO were 23% of the children's custody population, down from 54% ten years earlier; s.250
  (formerly s.91) sentences were 17% (S36, high).
- Around 8,100 child first-time entrants, the lowest on record (S36, high).
- 2022/23 comparison: around 5,000 youth cautions; around 540 immediate custodial sentences (5% of sentences);
  around 8,300 community sentences (70%); just under 3,100 other sentences (26%) (S35, high).

DTO duration is not confirmed in this pass; do not hard-code a 4-month–2-year range until the sentencing statute is checked.

### 3.2 New York / United States

| Era | Framework / disposals | Source | Confidence |
|-----|-----------------------|--------|------------|
| Before 1 Oct 2018 | 16-year-olds criminally responsible as adults. Under 16, children over 7 were generally Juvenile Delinquents in Family Court; 13–15-year-olds alleged to have committed specified serious offences were Juvenile Offenders (not Juvenile Delinquents). | S6, S8 | high |
| 1 Oct 2018 | Raise the Age takes effect for 16-year-olds: misdemeanours to Family Court; felonies as Adolescent Offenders in Youth Part. | S6, S7 | high |
| 1 Oct 2019 | Raise the Age takes effect for 17-year-olds; age of criminal responsibility 18. | S6, S7 | high |
| 2019–2026 | Juvenile Delinquents (over 7, under 18): Family Court, supervision/treatment/placement via local social services or NYS OCFS, confidential, no criminal record. Adolescent Offenders: Youth Part, can be removed to Family Court. Youthful Offender status: 14–18 at sentencing, avoids permanent criminal record. | S8 | high |

### 3.3 Germany

| Era | Framework / disposals | Source | Confidence |
|-----|-----------------------|--------|------------|
| Current JGG | Under 14: not culpable (StGB §19). Juveniles 14–17: JGG applies. Young adults 18–20: general criminal law, but JGG may apply under §105 if maturity or offence is juvenile. | S9, S10, S11 | high |
| JGG sanctions | Erziehungsmaßregeln (§9): instructions/Weisungen and help with upbringing under §12; Zuchtmittel (§13): warning, conditions, Jugendarrest; Jugendstrafe (§17) where educational measures or Zuchtmittel are insufficient or guilt is serious; suspension on probation (§21). | S37, S38, S54, S55, S56 | high |
| Jugendarrest | Freizeitarrest (1–2 weekends), Kurzarrest (short arrest, 2 days = 1 weekend), Dauerarrest 1–4 weeks. | S38 | high |
| Diversion | §45 JGG: prosecutor may drop proceedings if educational measure already done/started, or propose a judicial warning/instruction/condition; no formal judgment. | S39 | high |
| Jugendgerichtshilfe | Youth court assistance reports on development and environment; JGG requires their participation (not opened in this pass — verify §38 before pack use). | — | low |

---

## 4. Per-district rents and characteristics (A-PT-09)

### 4.1 London — 2024/25 private rents by borough (monthly, GBP, median)

Source S40 (ONS ad hoc release, Oct 2024–Sep 2025, worksheet 2). Confidence medium: official ONS/VOA data, but
the release warns the sample/methodology is not comparable with official ONS private rent statistics and quality
changes are not adjusted. Use as the 2020s anchor.

| Borough | 1-bed median | 2-bed median |
|---------|--------------|--------------|
| Barking and Dagenham | 1350 | 1700 |
| Barnet | 1475 | 1750 |
| Bexley | 1250 | 1600 |
| Brent | 1650 | 2000 |
| Bromley | 1300 | 1600 |
| Camden | 1950 | 2600 |
| City of London | 2350 | 3100 |
| Croydon | 1250 | 1550 |
| Ealing | 1553 | 1938 |
| Enfield | 1350 | 1650 |
| Greenwich | 1600 | 1900 |
| Hackney | 2000 | 2400 |
| Hammersmith and Fulham | 1850 | 2250 |
| Haringey | 1650 | 1950 |
| Harrow | 1400 | 1700 |
| Havering | 1250 | 1550 |
| Hillingdon | 1300 | 1640 |
| Hounslow | 1475 | 1800 |
| Islington | 2000 | 2500 |
| Kensington and Chelsea | 2492 | 3400 |
| Kingston upon Thames | 1398 | 1700 |
| Lambeth | 1800 | 2200 |
| Lewisham | 1450 | 1750 |
| Merton | 1550 | 1790 |
| Newham | 1650 | 1950 |
| Redbridge | 1350 | 1700 |
| Richmond upon Thames | 1550 | 2050 |
| Southwark | 1750 | 2150 |
| Sutton | 1250 | 1550 |
| Tower Hamlets | 1850 | 2300 |
| Waltham Forest | 1365 | 1700 |
| Wandsworth | 1800 | 2290 |
| Westminster | 2578 | 3497 |

Mapping the game's 30 London neighbourhoods (`src/data/london.ts`) to boroughs:

| Class | Neighbourhood | Borough | 1-bed | 2-bed |
|-------|---------------|---------|-------|-------|
| working | Bermondsey | Southwark | 1750 | 2150 |
| working | Bethnal Green | Tower Hamlets | 1850 | 2300 |
| working | Deptford | Lewisham | 1450 | 1750 |
| working | Walworth | Southwark | 1750 | 2150 |
| working | Hackney | Hackney | 2000 | 2400 |
| working | Stepney | Tower Hamlets | 1850 | 2300 |
| working | Peckham | Southwark | 1750 | 2150 |
| working | Battersea | Wandsworth | 1800 | 2290 |
| working | Brixton | Lambeth | 1800 | 2200 |
| working | Poplar | Tower Hamlets | 1850 | 2300 |
| working | Camberwell | Southwark | 1750 | 2150 |
| working | Tottenham | Haringey | 1650 | 1950 |
| middle | Lewisham | Lewisham | 1450 | 1750 |
| middle | Walthamstow | Waltham Forest | 1365 | 1700 |
| middle | Ealing | Ealing | 1553 | 1938 |
| middle | Croydon | Croydon | 1250 | 1550 |
| middle | Wood Green | Haringey | 1650 | 1950 |
| middle | Streatham | Lambeth | 1800 | 2200 |
| middle | Finchley | Barnet | 1475 | 1750 |
| middle | Catford | Lewisham | 1450 | 1750 |
| middle | Eltham | Greenwich | 1600 | 1900 |
| middle | Wembley | Brent | 1650 | 2000 |
| upper | Hampstead | Camden | 1950 | 2600 |
| upper | Chelsea | Kensington and Chelsea | 2492 | 3400 |
| upper | Kensington | Kensington and Chelsea | 2492 | 3400 |
| upper | Dulwich | Southwark | 1750 | 2150 |
| upper | Richmond | Richmond upon Thames | 1550 | 2050 |
| upper | Highgate | Haringey (also Camden) | 1650 | 1950 |
| upper | Blackheath | Lewisham (also Greenwich) | 1450 | 1750 |
| upper | Barnes | Richmond upon Thames | 1550 | 2050 |

London era anchors (all GBP per week unless stated):

| Era | Anchor | Source | Confidence |
|-----|--------|--------|------------|
| 1970 | Greater London average local-authority unrebated rent £3.09/week (Hammersmith and Fulham £4.14). | S41 | high |
| 1980–81 | Council composite average rents by borough: low Hammersmith and Fulham £8.76, high Croydon £9.73; Kensington and Chelsea £9.17, Hackney £9.31, Lewisham £8.89, Greenwich £9.23, Wandsworth £9.42, Camden £8.86, Westminster £8.95. | S42 | high |
| 1983–86 | Registered unfurnished private tenancies average: Westminster £41.88 (1983) → £49.32 (1986); Camden £31.28 → £37.48; Haringey £16.28 → £21.82. | S43 | high |
| 1994–95 | Council average weekly rents: high Redbridge £63.75, Harrow £62.97, Westminster £61.43, Kensington and Chelsea £60.28; low Barking £33.15, Havering £36.91, Tower Hamlets £37.71, Newham £39.88. | S44 | high |
| 1945–2026 citywide | Existing `content/economics/london_weekly_rent.json` curve (1945–2026; pre-2015 low-confidence backcast). | S45 | low/medium |

Characteristic note: council rents were compressed across boroughs in 1980–81 and 1994–95, while registered
private rents already showed a large inner-London premium (Westminster/Camden vs Haringey). The 2024/25 private
market shows the same inner/outer spread (Kensington and Chelsea 2-bed £3,400 vs Barking and Dagenham £1,700).
Do not apply the 2024/25 private relativities unchanged to 1950–1980 council housing; use the era anchors above
and mark modelled values low.

### 4.2 New York — 2021 and 2023 median monthly rent by borough (USD)

Source S46 (NYC HPD, 2023 NYCHVS Selected Initial Findings, Table 6: Median Monthly Contract Rent by Borough, Type of Housing). Confidence high:
official survey, median contract rent for renter-occupied units. Citywide median 2023 = $1,641 (2021 = $1,500).

| Borough | 2021 | 2023 | Nominal change |
|---------|------|------|----------------|
| Bronx | $1,200 | $1,280 | +7% |
| Brooklyn | $1,593 | $1,650 | +4% |
| Manhattan | $1,898 | $2,148 | +13% |
| Queens | $1,625 | $1,740 | +7% |
| Staten Island | $1,545 | $1,600 | +4% |

Mapping the game's 24 New York neighbourhoods (`src/data/locations.ts`) to boroughs:

| Class | Neighbourhood | Borough | 2023 median |
|-------|---------------|---------|-------------|
| working | East Harlem | Manhattan | $2,148 |
| working | Brownsville | Brooklyn | $1,650 |
| working | Bedford-Stuyvesant | Brooklyn | $1,650 |
| working | Lower East Side | Manhattan | $2,148 |
| working | South Bronx | Bronx | $1,280 |
| working | Sunset Park | Brooklyn | $1,650 |
| working | Red Hook | Brooklyn | $1,650 |
| working | Crown Heights | Brooklyn | $1,650 |
| middle | Astoria | Queens | $1,740 |
| middle | Jackson Heights | Queens | $1,740 |
| middle | Forest Hills | Queens | $1,740 |
| middle | Bay Ridge | Brooklyn | $1,650 |
| middle | Park Slope | Brooklyn | $1,650 |
| middle | Flushing | Queens | $1,740 |
| middle | Rego Park | Queens | $1,740 |
| middle | Washington Heights | Manhattan | $2,148 |
| upper | Upper East Side | Manhattan | $2,148 |
| upper | Brooklyn Heights | Brooklyn | $1,650 |
| upper | Riverdale | Bronx | $1,280 |
| upper | Carnegie Hill | Manhattan | $2,148 |
| upper | Cobble Hill | Brooklyn | $1,650 |
| upper | Upper West Side | Manhattan | $2,148 |
| upper | Tribeca | Manhattan | $2,148 |
| upper | Sutton Place | Manhattan | $2,148 |

Era note: the NYCHVS is a borough-level survey; it does not give neighbourhood-level rents. Using borough
medians for every neighbourhood inside a borough flattens within-borough differences (e.g. Park Slope vs
Brownsville, both Brooklyn). Mark neighbourhood-level values low confidence and keep the borough median as the
medium/high anchor. Citywide 1945–2026 curve: `content/economics/new_york_weekly_rent.json` (S47; pre-2000 low).

### 4.3 Berlin — 2024 rents by Bezirk

Sources: S48 (IBB Wohnungsmarktbericht 2024, Tab. 25, asking/offer rents net cold, median EUR/m²/month) and
S49 (BBU Marktmonitor 2024, average existing-contract rents net cold, 30 June 2024). Confidence medium: IBB
Tab. 25 is an asking-rent offer sample, not contract rents; BBU covers member landlords only (about 45% of the
rental market). Berlin Mietspiegel 2024 median = €7.21/m² (S50, high).

| Bezirk | IBB 2024 offer median €/m² | IBB 80% range | BBU 2024 existing €/m² |
|--------|----------------------------|---------------|------------------------|
| Mitte | 19.91 | 9.39–29.84 | — |
| Friedrichshain-Kreuzberg | 19.42 | 8.79–28.57 | — |
| Pankow | 17.00 | 9.20–26.58 | — |
| Charlottenburg-Wilmersdorf | 19.39 | 10.00–28.30 | 7.37 |
| Spandau | 12.00 | 7.26–20.71 | — |
| Steglitz-Zehlendorf | 14.59 | 8.66–22.62 | 7.59 |
| Tempelhof-Schöneberg | 14.67 | 7.95–25.51 | — |
| Neukölln | 14.50 | 7.40–23.81 | — |
| Treptow-Köpenick | 14.45 | 8.24–22.00 | — |
| Marzahn-Hellersdorf | 11.38 | 6.42–18.44 | 6.21 |
| Lichtenberg | 15.15 | 7.27–23.64 | 6.64 |
| Reinickendorf | 12.15 | 7.40–21.44 | 6.68 |
| Berlin overall | 15.74 | 7.88–25.84 | 6.85 |

Mapping the game's 26 Berlin neighbourhoods (`src/data/berlin.ts`) to Bezirke:

| Class | Neighbourhood | Bezirk | IBB offer €/m² | BBU existing €/m² |
|-------|---------------|--------|----------------|-------------------|
| working | Kreuzberg | Friedrichshain-Kreuzberg | 19.42 | — |
| working | Wedding | Mitte | 19.91 | — |
| working | Moabit | Mitte | 19.91 | — |
| working | Neukölln | Neukölln | 14.50 | — |
| working | Märkisches Viertel | Reinickendorf | 12.15 | 6.68 |
| working | Gesundbrunnen | Mitte | 19.91 | — |
| working | Rixdorf | Neukölln | 14.50 | — |
| working | Siemensstadt | Spandau | 12.00 | — |
| working | Prenzlauer Berg | Pankow | 17.00 | — |
| working | Friedrichshain | Friedrichshain-Kreuzberg | 19.42 | — |
| middle | Schöneberg | Tempelhof-Schöneberg | 14.67 | — |
| middle | Steglitz | Steglitz-Zehlendorf | 14.59 | 7.59 |
| middle | Tempelhof | Tempelhof-Schöneberg | 14.67 | — |
| middle | Mariendorf | Tempelhof-Schöneberg | 14.67 | — |
| middle | Friedenau | Tempelhof-Schöneberg | 14.67 | — |
| middle | Lichterfelde | Steglitz-Zehlendorf | 14.59 | 7.59 |
| middle | Spandau | Spandau | 12.00 | — |
| middle | Reinickendorf | Reinickendorf | 12.15 | 6.68 |
| upper | Dahlem | Steglitz-Zehlendorf | 14.59 | 7.59 |
| upper | Grunewald | Charlottenburg-Wilmersdorf | 19.39 | 7.37 |
| upper | Zehlendorf | Steglitz-Zehlendorf | 14.59 | 7.59 |
| upper | Frohnau | Reinickendorf | 12.15 | 6.68 |
| upper | Westend | Charlottenburg-Wilmersdorf | 19.39 | 7.37 |
| upper | Wannsee | Steglitz-Zehlendorf | 14.59 | 7.59 |
| upper | Charlottenburg | Charlottenburg-Wilmersdorf | 19.39 | 7.37 |
| upper | Wilmersdorf | Charlottenburg-Wilmersdorf | 19.39 | 7.37 |

Berlin era anchors (citywide median net cold €/m²/month, Mietspiegel):
- 2017: €6.39; 2019: €6.72 (S51, medium).
- 2023: €7.16; 2024: €7.21 (S50, high).
- 2026: €7.71 (S52, high; 2026 Mietspiegel press release, after the game's last sourced year for some packs).
- 2024 offer rents (IBB) are about 2.2× the Mietspiegel median (€15.74 vs €7.21); existing-contract BBU rents
  are below the Mietspiegel median (€6.85). Keep the two concepts separate: `rent` for a sitting tenant should
  use the existing-contract/Mietspiegel level; `asking rent` for a mover should use the offer level.

### 4.4 Era backcast rule for A-PT-09 (ASSUMED, low confidence)

Use only where no era anchor exists:
1. London: `district_rent(year) = district_2024_25_anchor × (london_weekly_rent(year) / london_weekly_rent(2025))`.
   `london_weekly_rent` is in `content/economics/london_weekly_rent.json` (2025 = 52000 pence/week).
2. New York: `district_rent(year) = district_2023_anchor × (new_york_weekly_rent(year) / new_york_weekly_rent(2025))`.
   `new_york_weekly_rent` is in `content/economics/new_york_weekly_rent.json` (2025 = 215000 cents/week).
3. Berlin: `district_rent(year) = district_2024_anchor × (mietspiegel_median(year) / 7.21)`; for years before
   2017 use the 2017 anchor (€6.39) and mark low confidence.
4. For London pre-1980 and Berlin pre-1990, the citywide curves are themselves backcasts; mark the result low and
   do not show a false precision (round to the nearest £1/$1/€0.10 per unit).

---

## 5. Verifier pass

Separate verifier agent, 19 Dec 2026. Counts on the researcher draft: 228 CONFIRMED, 6 WRONG, 9 DOESN'T SAY,
0 UNREACHABLE. All 15 non-confirmed items were corrected or narrowed in this revision (relative earnings table;
pre-RTA New York juvenile age; Berlin neighbourhood count 26; Hansard volume/column citations; NYCHVS table name;
1973 order date now cited to DES Circular 8/71; 1948 detail narrowed; referral-order 12-month limit removed;
YCC pilot date removed; LASPO replacement date marked low/unverified; DTO duration removed; JGG sanctions now cited
to §§9/17/21; Berlin 2026 median now cited to the official press release). Re-check pass on the edited rows: all 15 CONFIRMED by a second verifier pass.

---

## 6. Sources

| Id | Title | Publisher | URL | Exact quote / table cell used |
|----|-------|-----------|-----|-------------------------------|
| S1 | Education and Skills Act 2008 | legislation.gov.uk | https://www.legislation.gov.uk/ukpga/2008/25 | s.1 applies to a person resident in England who has ceased compulsory school age, has not reached 18, and has not attained a level 3 qualification; s.1 in force 28.6.2013 with substitution of "the first anniversary..." by S.I. 2013/1204. |
| S2 | The Education and Skills Act 2008 (Commencement No. 9 and Transitory Provision) Order 2013 | legislation.gov.uk | https://www.legislation.gov.uk/uksi/2013/1204/made | "Provisions coming into force on 28th June 2013"; s.1 substituted so duty applies until "the first anniversary of the date on which the person ceased to be of compulsory school age". |
| S3 | School leaving age | GOV.UK | https://www.gov.uk/know-when-you-can-leave-school | "You can leave school on the last Friday in June if you'll be 16 by the end of the summer holidays. You must then do one of the following until you're 18: stay in full-time education... start an apprenticeship... spend 20 hours or more a week working or volunteering, while in part-time education or training." |
| S4 | 2010 to 2015 government policy: young people (Appendix 3: Raising the participation age) | GOV.UK | https://www.gov.uk/government/publications/2010-to-2015-government-policy-young-people/2010-to-2015-government-policy-young-people | "pupils who left year 11 in summer 2013 had to continue in education or training for at least another year until June 2014; pupils who left year 11 in summer 2014 or later have to continue until at least their 18th birthday". |
| S5 | National Minimum Wage and National Living Wage rates | GOV.UK | https://www.gov.uk/national-minimum-wage-rates | Tables: April 2026 £12.71 / £10.85 / £8 / £8; April 2027 £13.21 / £11.27 / £8.31 / £8.31; April 2025 £12.21 / £10 / £7.55 / £7.55; April 2024 £11.44 / £8.60 / £6.40 / £6.40; April 2023 £10.42 / £10.18 / £7.49 / £5.28 / £5.28; April 2022 £9.50 / £9.18 / £6.83 / £4.81 / £4.81; April 2021 £8.91 / £8.36 / £6.56 / £4.62 / £4.30; April 2020 £8.72 / £8.20 / £6.45 / £4.55 / £4.15; April 2019 £8.21 / £7.70 / £6.15 / £4.35 / £3.90. |
| S6 | Raise the Age (RTA) | New York Courts | https://www.nycourts.gov/help/criminal/raise-age-rta | "RTA changed the age of criminal responsibility to: 17, as of October 1, 2018; 18, as of October 1, 2019." Effective 10/1/2019: 16/17-year-olds charged with Penal Law misdemeanors are Juvenile Delinquents in Family Court; felonies are Adolescent Offenders starting in Youth Part of Supreme or County Court. |
| S7 | Raise the Age Overview and Implementation | NY.gov | https://www.ny.gov/sites/default/files/atoms/files/RTAWebsitePresentation.pdf | "RTA legislation was enacted on April 10, 2017 (Part WWW of Chapter 59 of the Laws of 2017)"; "October 1, 2018: law takes effect for 16-year-olds"; "October 1, 2019: law takes effect for 17-year-olds". |
| S8 | Crimes Committed by Children Between 7-18 | New York Courts | https://www.nycourts.gov/help/criminal/crimes-committed-children-between-7-18 | "A Juvenile Delinquent is a child over 7, but under 18 years of age (effective 10/1/19)... Cases involving Juvenile Delinquents are handled in Family Court. Juvenile Delinquents do not go to adult jails... do not have criminal records." Youthful Offender: "at least 14 and less than 19 years of age." |
| S9 | § 19 StGB Schuldunfähigkeit des Kindes | gesetze-im-internet.de | https://www.gesetze-im-internet.de/stgb/__19.html | "Schuldunfähig ist, wer bei Begehung der Tat noch nicht vierzehn Jahre alt ist." |
| S10 | Jugendgerichtsgesetz § 1 | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/BJNR007510953.html | "Jugendlicher ist, wer zur Zeit der Tat vierzehn, aber noch nicht achtzehn, Heranwachsender, wer zur Zeit der Tat achtzehn, aber noch nicht einundzwanzig Jahre alt ist." |
| S11 | § 105 JGG Anwendung des Jugendstrafrechts auf Heranwachsende | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__105.html | JGG §§4–8, 9 Nr. 1, 10, 11, 13–32 apply if maturity at the time of the act was that of a juvenile, or the act is a youth offence; max youth sentence 10 years (15 for murder in special severity). |
| S12 | Gesetzlicher Mindestlohn | BMAS | https://www.bmas.de/DE/Arbeit/Arbeitsrecht/Mindestlohn/Glossar/G/Gesetzlicher-Mindestlohn.html | "In Deutschland gibt es seit dem 1. Januar 2015 einen flächendeckenden allgemeinen gesetzlichen Mindestlohn"; table: 01.01.2015 8,50 Euro. |
| S13 | The minimum wage – Questions and Answers | BMAS | https://www.bmas.de/EN/Labour/Minimum-Wage/the-minimum-wage-questions-and-answers.html | "The statutory minimum wage applies to all workers over 18 years of age"; "Trainees under the Vocational Training Act" are not workers under the Minimum Wage Act. |
| S14 | Education: Historical statistics (SN04252) | House of Commons Library | https://researchbriefings.files.parliament.uk/documents/SN04252/SN04252.pdf | "The minimum school leaving age increased from 12 to 14 in 1918, to 15 in 1947 and 16 in 1972." |
| S15 | School-leaving Age, HC Deb 11 October 1945 vol 414 cc435-6W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1945/oct/11/school-leaving-age | "The intention of the Government to raise the school-leaving age to 15 on 1st April, 1947, has been publicly announced." |
| S16 | Raising of the school-leaving age | Oxford Reference | https://www.oxfordreference.com/display/10.1093/oi/authority.20110803100402286 | "The statutory minimum school-leaving age was raised from 15 to 16 in 1972, and the first cohort of pupils to be affected were those who reached the age of 15 in the academic year 1972/3." |
| S17 | National Minimum Wage statistics (CBP-7735) | House of Commons Library | https://researchbriefings.files.parliament.uk/documents/CBP-7735/CBP-7735.pdf | "The NMW was introduced on 1 April 1999 at the rate of £3.60 per hour for adults aged 22 and over, and £3.00 per hour for younger workers aged 18-21." "The 16-17 year old rate was introduced on 1 October 2004... The apprentice rate was introduced on 1 October 2010." |
| S18 | The National Minimum Wage and Living Wage: Who gets the minimum wage | GOV.UK | https://www.gov.uk/national-minimum-wage/who-gets-the-minimum-wage | "People classed as 'workers' must be at least school leaving age to get the National Minimum Wage. They must be 21 or over to get the National Living Wage." Apprentices under 19, or 19+ in first year, get apprentice rate. |
| S19 | Earnings, HC Deb 17 April 1989 vol 151 c46W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1989/apr/17/earnings | Table "Average gross weekly earnings of full-time employees whose earnings were not affected by absence—Great Britain", April 1979–1988, ages 16, 17, 18 (e.g. 1979: 34.7, 40.8, 49.8; 1988: 79.7, 92.5, 107.2). Source: New Earnings Survey. |
| S20 | Young Persons (Wages), HC Deb 13 July 1981 vol 8 cc269W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1981/jul/13/young-persons-wages | Table of average earnings by age as percentage of employees aged 21 and over, 1975–1980: under 18 = 58, 54, 55, 54, 56, 55; age 16 = 53, 48, —, 50, 52, 53; under 21 = 68, 67, 68, 68, 69, 68. |
| S21 | Earnings (Statistics), HC Deb 21 December 1981 vol 15 cc281-2W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1981/dec/21/earnings-statistics | Table "Average gross weekly earnings of full-time 'juvenile' employees... as a percentage of the corresponding figures for other employees": males 1945 38, 1947 40, 1950 42, 1957 43, 1960 45; females 1945 56, 1950 65, 1960 65. |
| S22 | History of the Minimum Wage in New York State | NYS Department of Labor | https://dol.ny.gov/history-minimum-wage-new-york-state | Table of effective dates and rates 1960–2015; "All Employers: $16.00 per hour on and after January 1, 2024; $16.50... January 1, 2025; $17.00... January 1, 2026." From 31 Dec 2016 rates vary by location, industry and employer size in NYC. |
| S23 | Ausbildungsvergütungen im Jahr 1989 | BWP (BIBB) | https://www.bwp-zeitschrift.de/dienst/publikationen/download/13974 | "Bei 694 DM pro Monat lag 1989 der Durchschnitt der tariflichen Ausbildungsvergütungen in der Bundesrepublik Deutschland." |
| S24 | Vergütungssituation in den alten Bundesländern (1992) | BIBB | https://www.bibb.de/dienst/publikationen/download/14622 | "In den alten Bundesländern lagen die tariflichen Ausbildungsvergütungen 1992 im Durchschnitt bei 920 DM pro Monat." |
| S25 | Datenbank "Ausbildungsvergütungen" (2005) | BIBB | https://www.bibb.de/dienst/dapro//daprodocs/pdf/zw2_60001.pdf | "In Westdeutschland betrugen die tariflichen Ausbildungsvergütungen im Durchschnitt über die Berufe und Ausbildungsjahre 623 € pro Monat." |
| S26 | Tarifliche Ausbildungsvergütungen 2009 | BIBB | https://www.bibb.de/dokumente/pdf/pressemitteilung_1_2010.pdf | "679 € brutto im Monat verdienten die Auszubildenden 2009 durchschnittlich in Westdeutschland." |
| S27 | Langzeitentwicklung der tariflichen Ausbildungsvergütung | BIBB | https://www.bibb.de/dienst/publikationen/download/6650 | Table 2010 West Germany: 688 € (one column; public sector/free professions etc.). |
| S29 | Crime and Disorder Act 1998 | legislation.gov.uk | https://www.legislation.gov.uk/ukpga/1998/37/contents | Contents include "Youth offending teams" (s.39), "Young offenders: non-custodial orders", "Young offenders: detention and training orders" (s.73). |
| S30 | Youth justice timeline | Beyond Youth | http://beyondyouth.s3.eu-west-2.amazonaws.com/wp-content/uploads/20240801104715/youth-justice-timeline.pdf | "1998 Crime and Disorder Act introduces the principal aim for youth justice... establishes multi-agency youth offending teams and a range of orders. Doli incapax for children under 14 is abolished." "1999 Youth Justice and Criminal Evidence Act creates referral orders... available nationwide in 2002." |
| S31 | The Introduction of Referral Orders into the Youth Justice System: Final report | Home Office / Kent Academic Repository | https://kar.kent.ac.uk/308/1/Uglow_Introduction_of_referral_2002.pdf | "The referral order was introduced in the Youth Justice and Criminal Evidence Act 1999 as a new primary sentencing disposal for 10-17 year olds pleading guilty and convicted for the first time by the courts." |
| S32 | Young Offenders, HC Deb 11 November 2003 vol 413 c410W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/2003/nov/11/young-offenders | "Referral Orders, which were introduced nationally in April 2002 and are now the main disposal for young defendants pleading guilty for the first time." |
| S33 | Criminal Justice and Immigration Act 2008 | legislation.gov.uk | https://www.legislation.gov.uk/ukpga/2008/4/contents | Contents: "Part 1 Youth rehabilitation orders". |
| S34 | Justice Committee Written Evidence, 15 July 2009 | UK Parliament | http://publications.parliament.uk/pa/cm200809/cmselect/cmjust/497/497we06.htm | "The YRO, purposes of sentencing and associated legislation is intended to be brought into effect from 30 November this year." |
| S35 | Youth Justice Statistics: 2022 to 2023 (accessible version) | GOV.UK / Youth Justice Board | https://www.gov.uk/government/statistics/youth-justice-statistics-2022-to-2023/youth-justice-statistics-2022-to-2023-accessible-version | "around 5,000 youth cautions"; "around 540 sentences to immediate custody (5% of all sentences)"; "around 8,300 community sentences... (70% of all sentences)"; "just under 3,100 other types of sentences... (26%)"; ages 10–17. |
| S36 | Youth Justice Statistics: 2024 to 2025 | GOV.UK / Youth Justice Board | https://www.gov.uk/government/statistics/youth-justice-statistics-2024-to-2025/youth-justice-statistics-2024-to-2025 | "Around 13,300 children received a caution or sentence... fall of 65% from 10 years ago"; "around 9,400 community sentences... 72% of all sentences"; "just under 3,000 other types of sentences... 23%"; "Children serving a Detention and Training Order (DTO) accounted for 23% of the children's population... down from 54% 10 years ago"; "just over 8,100 child first time entrants". |
| S37 | § 13 JGG Arten und Anwendung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__13.html | "Zuchtmittel sind 1. die Verwarnung, 2. die Erteilung von Auflagen, 3. der Jugendarrest." |
| S38 | § 16 JGG Jugendarrest | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__16.html | "Der Jugendarrest ist Freizeitarrest, Kurzarrest oder Dauerarrest"; "Der Dauerarrest beträgt mindestens eine Woche und höchstens vier Wochen." |
| S39 | § 45 JGG Absehen von der Verfolgung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__45.html | Prosecutor may drop proceedings if an educational measure has been carried out or initiated, or propose a judicial warning/instruction/condition; if the judge agrees, prosecution is dropped. |
| S40 | Private rental market in London: October 2024 to September 2025 (Ad hoc 3080) | ONS | https://www.ons.gov.uk/economy/inflationandpriceindices/adhocs/3080privaterentalmarketinlondonoctober2024toseptember2025 | Worksheet 2 "Summary of monthly rents recorded between October 2024 to September 2025 by borough and bedroom category for London"; median cells as listed in §4.1. Release warns sample/methodology not comparable with official ONS private rent statistics. |
| S41 | Council House Rents, HC Deb 10 March 1987 | Hansard | https://hansard.parliament.uk/Commons/1987-03-10/debates/972637e4-0660-4f06-a5a0-c7d2b5dead9a/CouncilHouseRents | Greater London average local authority unrebated rent 1970: 3.09 £/week; Hammersmith and Fulham 4.14. |
| S42 | Composite Average Rent, HC Deb 18 June 1984 vol 62 cc77-8W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1984/jun/18/composite-average-rent | "Composite average rents 1980–81 (before adjustment for voids) London Boroughs £ per dwelling per week": City of London 8.83, Camden 8.86, Greenwich 9.23, Hackney 9.31, Hammersmith and Fulham 8.76, Islington 9.08, Kensington and Chelsea 9.17, Lambeth 9.64, Lewisham 8.89, Southwark 9.02, Tower Hamlets 9.46, Wandsworth 9.42, Westminster 8.95, Barking and Dagenham 9.23, Barnet 9.40, Bexley 9.66, Brent 9.24, Bromley 9.53, Croydon 9.73, Ealing 9.49, Enfield 9.54, Haringey 9.19, Harrow 9.51, Havering 9.54, Hillingdon 9.50, Hounslow 9.61, Kingston-upon-Thames 9.40, Merton 9.64, Newham 9.51, Redbridge 9.00, Richmond-upon-Thames 9.11, Sutton 9.54, Waltham Forest 9.39. |
| S43 | Rents, HC Deb 22 April 1987 vol 114 c639W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1987/apr/22/rents | "Unfurnished private tenancies Average rents registered £ per week": Westminster 1983 41.88, 1984 40.59, 1985 46.28, 1986 49.32; Haringey 16.28, 18.74, 19.73, 21.82; Camden 31.28, 29.21, 30.51, 37.48. |
| S44 | Local Authority Rents, HC Deb 20 April 1994 vol 241 cc532-3W | Hansard | https://api.parliament.uk/historic-hansard/written-answers/1994/apr/20/local-authority-rents | "Average weekly rent 1994–95 (£)": Redbridge 63.75, Harrow 62.97, Westminster 61.43, Kensington and Chelsea 60.28, Kingston upon Thames 60.27; Hounslow 39.97, Newham 39.88, Tower Hamlets 37.71, Havering 36.91, Barking 33.15. |
| S45 | london_weekly_rent | LIFESPAN content pack | content/economics/london_weekly_rent.json | Weekly private rent curve 1945–2026; 2025 = 52000 pence; pre-2015 low-confidence backcast. |
| S46 | 2023 NYCHVS Selected Initial Findings | NYC Department of Housing Preservation and Development | https://www.nyc.gov/assets/hpd/downloads/pdfs/about/2023-nychvs-selected-initial-findings.pdf | "In 2023, the median monthly rent for all renter-occupied units was $1,641." Table: 2021 → 2023: Bronx $1,200 → $1,280; Brooklyn $1,593 → $1,650; Manhattan $1,898 → $2,148; Queens $1,625 → $1,740; Staten Island $1,545 → $1,600. |
| S47 | new_york_weekly_rent | LIFESPAN content pack | content/economics/new_york_weekly_rent.json | Weekly gross rent curve 1945–2026; 2025 = 215000 cents; pre-2000 low-confidence. |
| S48 | IBB Wohnungsmarktbericht 2024 — Tabellenband, Tab. 25 | Investitionsbank Berlin / Senatsverwaltung | https://www.ibb.de/media/dokumente/publikationen/berliner-wohnungsmarkt/wohnungsmarktbericht/2024/ibb-wmb_tabellenband_2024_bf.pdf | Tab. 25 "Angebotsmieten nach Bezirken 2024 (netto kalt in EUR/m²)": Mitte 19,91; Friedrichshain-Kreuzberg 19,42; Pankow 17,00; Charlottenburg-Wilmersdorf 19,39; Spandau 12,00; Steglitz-Zehlendorf 14,59; Tempelhof-Schöneberg 14,67; Neukölln 14,50; Treptow-Köpenick 14,45; Marzahn-Hellersdorf 11,38; Lichtenberg 15,15; Reinickendorf 12,15; Berlin insgesamt 15,74. |
| S49 | BBU-Marktmonitor 2024: Bestandsmieten Berlin zum 30. Juni 2024 | BBU | https://bbu.de/beitraege/bbu-marktmonitor-2024-bestandsmieten-berlin-zum-30-juni-2024 | "Nettokaltmieten im Juni 2024 von durchschnittlich 6,85 €/m²"; Marzahn-Hellersdorf 6,21; Lichtenberg 6,64; Steglitz-Zehlendorf 7,59; Charlottenburg-Wilmersdorf 7,37; Reinickendorf 6,68; Mietspiegel 2024 7,21 €/m². |
| S50 | Berliner Mietspiegel 2024 veröffentlicht | BBU | https://bbu.de/beitraege/berliner-mietspiegel-2024-veroeffentlicht | "Der neue Durchschnittswert ist mit 7,21 Euro nettokalt pro Quadratmeter berechnet worden. Gegenüber dem Mittelwert 2023 (7,16 €)..." |
| S51 | Berliner Mietspiegel 2019 | Senatsverwaltung für Stadtentwicklung und Wohnen | https://mietspiegel.berlin.de/wp-content/uploads/2026/01/mietspiegel2019.pdf | 2019 report: median 2017 6,39 €/m², 2019 6,72 €/m² (confirmed by verifier). |
| S52 | Berliner Mietspiegel 2026 veröffentlicht | Senatsverwaltung für Stadtentwicklung, Bauen und Wohnen | https://www.berlin.de/sen/sbw/presse/pressemeldungen/pressemitteilung.1674998.php | "Das durchschnittliche Mietniveau im Mietspiegel 2026 liegt bei 7,71 €/m²." |
| S53 | DES Circular 8/71 (1971) | Department of Education and Science (transcribed by education-uk.org) | http://education-uk.org/documents/des/circular8-71.html | "The order will be expressed to come into operation on 1 September 1972." |
| S54 | § 9 JGG Arten | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__9.html | "Erziehungsmaßregeln sind 1. die Erteilung von Weisungen, 2. die Anordnung, Hilfe zur Erziehung im Sinne des § 12 in Anspruch zu nehmen." |
| S55 | § 17 JGG Form und Voraussetzungen | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__17.html | Jugendstrafe is deprivation of liberty in a youth facility; imposed where educational measures/Zuchtmittel are insufficient or guilt is serious. |
| S56 | § 21 JGG Strafaussetzung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__21.html | Suspension of Jugendstrafe on probation: up to 1 year (and up to 2 years where not required for the youth's development). |
