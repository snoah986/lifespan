/**
 * What a country pays somebody it locked up for nothing. Researched 26 December 2026.
 *
 * - Germany: StrEG §7(3), a fixed sum for each day (gesetze-im-internet.de/streg/__7.html): 10 marks at first, 20 marks
 *   from 1987 or 1988 (sources differ), 11 euros from 2002, 25 euros from 2009, 75 euros now
 *   (dserver.bundestag.de/btd/19/170/1917035.pdf, bundestag.de WD 7-173/19). The act is of 1971. Confidence: high for
 *   the amounts; medium for the change to 75 being in late 2020. Later reform plans are not modelled.
 * - United Kingdom: Criminal Justice Act 1988 s.133, a right to apply; s.133A (from 1 December 2008) caps it at £500,000,
 *   or £1 million after ten years or more inside (legislation.gov.uk/ukpga/1988/33/section/133A). Confidence: high.
 *   Before 1988 payments were at the minister's discretion: medium. What is paid under the cap is ASSUMED.
 * - New York: Court of Claims Act §8-b, “such sum of money as the court determines will fairly and reasonably compensate”,
 *   no yearly figure (nysenate.gov/legislation/laws/CTC/8-B). Confidence: high; its start in 1984: medium. The sums paid
 *   here are ASSUMED.
 */
import { yearOfDay } from '../../engine/calendar';
import { DEM, GBP, money, type Money } from '../../engine/money';
import type { Sim } from '../../engine/sim';
import { byCountry } from '../../world/countries';
import { weeks } from '../ordinary/kit';

export interface Award { amount?: Money; law: string }

export function awardFor(sim: Sim, days: number): Award {
  const s = sim.state;
  const year = yearOfDay(s.day);
  const years = days / 365.25;
  const own = (m: Money): Money => (m.currency === s.player.money.currency ? m : sim.economy.convert(m, s.player.money.currency, s.day));
  return byCountry<() => Award>(s.country, {
    UK: () => {
      if (year < 1988) return { amount: own(weeks(sim, Math.min(260, 20 + years * 25))), law: 'It is called an ex gratia payment, which is Latin for not admitting anything.' };
      const fair = own(weeks(sim, 40 + years * 90));
      const cap = own(money('GBP', (years >= 10 ? 1_000_000n : 500_000n) * GBP.POUND));
      return year >= 2009 && fair.units > cap.units ? { amount: cap, law: 'It is the most the law allows. Somebody decided what the most should be.' } : { amount: fair, law: 'An assessor goes through your life with a ruler, and takes something off for what you would have spent on food.' };
    },
    US: () => (year < 1984 ? { law: 'There is no law here that pays you for it. A clerk says he is sorry, and seems to be.' } : { amount: own(weeks(sim, 60 + years * 160)), law: 'The Court of Claims asks for four boxes of paper, and then settles it in a corridor.' }),
    DE: () => {
      if (year < 1971) return { amount: own(weeks(sim, years * 12)), law: 'A small sum, for lost wages. The rest, says the letter, cannot be measured.' };
      const daily = year < 1988 ? DEM.PFENNIG * 1000n : year < 2002 ? DEM.PFENNIG * 2000n : DEM.EURO_CENT * (year < 2009 ? 1100n : year < 2021 ? 2500n : 7500n);
      const words = year < 1988 ? 'ten marks' : year < 2002 ? 'twenty marks' : year < 2009 ? 'eleven euros' : year < 2021 ? 'twenty-five euros' : 'seventy-five euros';
      return { amount: own(money('DEM', daily * BigInt(Math.max(1, Math.round(days))))), law: `It is ${words} for each day, and they have counted the days.` };
    },
  })();
}
