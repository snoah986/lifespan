/**
 * The one door other systems use to change where the player lives: moving in with somebody, moving away for work, or
 * settling in after an emigration. It closes the present home properly (deposit back, or sold, or kept to let), moves the
 * furniture and writes the new address. The Home page has its own buttons; this is for stories that move people.
 */
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { formatMoney, multiply, sub, zero } from '../engine/money';
import type { Sim } from '../engine/sim';
import { neighbourhoodsOf } from '../world/countries';
import { dealDwelling, dwellingRent, inPurse, rentText } from './homeMarket';
import { leaveHome, placeWords, signingBlock, type Leave, type Outcome } from './homeMoves';
import { bedroomsNeeded, homeOf, setDwelling, settleHome } from './homeState';
import type { DwellingKind } from './homeTypes';
import { inArrears } from './housing';
import { streamFor } from './lettings';

export interface NewHome {
  /** Neighbourhood in the present city. Left out: an ordinary one for the player's class. */
  area?: string;
  /** Left out: big enough for the household. */
  kind?: DwellingKind;
  /** What happens to a home the player owns. `sell` (default) or `keep` it, to let. */
  leave?: Leave;
  /** Feed line for the move, e.g. "You move in with Ruth." Left out: a plain one. */
  why?: string;
}

/**
 * Move the player into a rented home in the city they are now in. For a move abroad, change the city and the currency
 * first (the `emigrate` effect does), then call this: a home owned in the old country is sold, never carried over.
 * When four weeks' rent cannot be found, it is a furnished room without a deposit. Nothing changes when it refuses.
 */
export function movePlayerHome(sim: Sim, to: NewHome = {}): Outcome {
  const s = sim.state;
  const stop = signingBlock(sim);
  if (stop) return { ok: false, message: stop };
  const year = yearOfDay(s.day);
  const areas = neighbourhoodsOf(s.city, year);
  if (to.area && !Object.values(areas).flat().includes(to.area)) return { ok: false, message: `There is no ${to.area} to move to here.` };
  const housing = s.player.assets!.housing;
  if (housing.tenure !== 'renting' && inArrears(sim)) return { ok: false, message: 'The lender wants the arrears cleared before you go anywhere.' };

  const usual = areas[s.player.socialClass];
  const area = to.area ?? streamFor(sim, `relocate:${s.day}`).pick(usual.length ? usual : Object.values(areas).flat());
  settleHome(sim);
  const home = homeOf(sim);
  const words = leaveHome(sim, to.leave ?? 'sell');
  s.player.neighbourhood = area;
  const rooms = bedroomsNeeded(s);
  const kind = to.kind ?? (rooms > 2 ? 'house' : rooms > 1 ? 'two_bed' : 'one_bed');
  const deal = (k: DwellingKind) => dealDwelling(s.seed, `relocate:${s.day}:${home.seq}`, { city: s.city, area, kind: k, year, tenure: 'rent', plain: true });
  let dwelling = deal(kind);
  let rentWeekly = inPurse(sim, dwellingRent(sim, dwelling));
  let deposit = multiply(rentWeekly, 4);
  if (s.player.money.units < deposit.units) {
    dwelling = deal('room');
    rentWeekly = inPurse(sim, dwellingRent(sim, dwelling));
    deposit = zero(rentWeekly.currency);
  }
  s.player.money = sub(s.player.money, deposit);
  housing.tenancy = { kind: 'private', rentWeekly, depositHeld: deposit, arrearsWeeks: 0, arrearsOwed: zero(deposit.currency), startedDay: s.day, neighbourhood: area };
  setDwelling(sim, dwelling, 'private');
  const rent = rentText(rentWeekly, s.city, s.day);
  const text = `${to.why ? `${to.why} ` : ''}A ${placeWords(dwelling, s.day)}, at ${rent}.`;
  log(sim, { kind: 'milestone', title: 'Moved house', text, significance: 3, eventId: 'home_moved' });
  return { ok: true, message: `${text}${deposit.units > 0n ? ` ${formatMoney(deposit, { date: s.day })} is held as a deposit.` : ''}${words}` };
}
