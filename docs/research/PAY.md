# Pay, interest rates, homes and football wages

What the figures in `src/data/pay.ts`, `src/systems/footballPay.ts` and `content/economics/*_bank_rate.json` rest on.
Everything here was read from search extracts, not from the pages themselves, unless it says otherwise. Anything marked
**modelled** has no source and is a judgement.

## Jobs

Pay is a multiple of the game's own average weekly earnings for that country and year, so it moves with the economy.

| Job (experienced) | UK | US |
|---|---|---|
| Lawyer | £56,977 | $151,160 |
| Doctor | £78,796 | over $239,200 (capped at the bottom of that in the game) |
| Programmer | £56,914 | $133,080 |
| Nurse | £42,300 | $93,600 |
| Teacher (secondary) | £47,632–49,492 | $64,580 |
| Electrician | £39,647 | $62,350 |
| Bus driver | £36,340 | $57,440 |
| Shop assistant | modelled | $34,580 |
| Mechanic | modelled | $49,670 |
| Civil engineer | modelled | $100,840 |
| Reporter | modelled | $62,200 |
| Office clerk | modelled | $45,010 |
| Assembler | modelled | $44,650 |
| Estate agent | modelled | $73,220 (broker; the game's agent is lower) |

- UK: ASHE 2024–25 as repeated by thesalaryhub.co.uk, uknetpay.co.uk, careermetrics.co.uk and gerajobs.com.
- US: Bureau of Labor Statistics, May 2024 and May 2025.
- Germany: Entgeltatlas monthly medians (all €4,013; IT €5,907; doctor €7,450; shop €2,976; clerk €4,022; mechanic
  €3,755). Other German jobs modelled.
- **Modelled:** first and last rungs everywhere; how each job stood in 1950 and 1977; the London and New York premium.

## Offices

MP £93,904 (IPSA, 2025–26), Prime Minister around £160,000 (LBC), Congress $174,000, President $400,000 (NTU, CRS),
Mayor of New York $258,750 and City Council $148,500 (city and press reports), Governor $250,000 (Ballotpedia),
Bundestag €11,833.47 a month (Bundestag). Ministers, chancellor, state and district seats, and all earlier years:
**modelled** at the same multiple of average pay.

## Football

- England: £20 a week in 1961; about £64 in 1969; about £25,000 a year in 1984–85; £33,868 a week in 2010–11
  (sportingintelligence); about £60,000–£86,560 a week average and £66,500 median now (SalarySport, SalaryLeaks);
  Erling Haaland’s £525,000 shows where the ceiling is.
- Germany: €38,821–42,118 a week average now; the best about ten times that.
- United States: average $649,199 and median $339,876 in 2025 (MLS Players Association via ESPN and SI).
- The best players’ multiple by year, lower divisions and American basketball are **modelled**.

## Interest and homes

Bank rates carry their own sources in the packs. Mortgage rates over the bank rate are **modelled**. After 2025 homes
follow average earnings, moved by booms, crashes and the pay effects of laws; the size of those moves is **modelled**.

## The forty-four later jobs

Everything in `src/data/moreCareers.ts` is **modelled**: each wage was set beside the sourced jobs above, not looked up.

## The rungs of the big jobs

What each rung adds to its grade in `src/data/bigJobs/` (senior posts, directors, heads of a service) is **modelled**.
