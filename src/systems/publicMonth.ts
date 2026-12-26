/** One month of being known (or not): who has heard, what the papers do with it, the apps, the money, the phone bill. */
import type { Sim } from '../engine/sim';
import type { Card } from '../engine/state';
import { fameLayerMonthly } from './fameLayer';
import { goodsMonthly } from './goods';
import { marketMonthly } from './market';
import { pressMonthly } from './pressLayer';
import { moneyMonthly } from './publicMoney';
import { socialMonthly } from './socialLife';
import { phoneCasesMonthly } from './phoneCases';
import './phoneSocialShop';

export function publicMonthly(sim: Sim): Card[] {
  if (sim.state.ended) return [];
  fameLayerMonthly(sim);
  socialMonthly(sim);
  moneyMonthly(sim);
  marketMonthly(sim);
  goodsMonthly(sim);
  return [...phoneCasesMonthly(sim), ...pressMonthly(sim)];
}
