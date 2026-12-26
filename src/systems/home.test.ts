import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { yearOfDay } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { applyEffects } from '../engine/events';
import { Game } from '../engine/game';
import { continueAsHeir } from '../engine/heir';
import { serialiseState } from '../engine/state';
import { multiply, zero } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { City } from '../world/historyTypes';
import { portfolioView, tickProperties } from '../world/property';
import { FURNITURE, buyFurniture, furnitureBlocker, furnitureFor, moveFurniture, resaleValue, sellFurniture, wearFurniture } from './furniture';
import { haveRound, houseWarming, improveHome, knockNextDoor, marksHere, neighboursOf, takeLodger, tickHomeLife, warmingOffer, worksFor } from './homeLife';
import { dwellingPrice, dwellingRent, listings, yieldBp } from './homeMarket';
import { buyToLet, buyToLive, letQuote, liveQuote, moveIntoOwned, rentListing, sellPresentHome } from './homeMoves';
import { movePlayerHome } from './homeRelocate';
import { comfortOf, household, homeOf, placeOf, roomsOf, settleHome } from './homeState';
import { purchasePlan, rentHome, takeMortgage, tickHousing } from './housing';
import { ordOf } from './ordinary/kit';
import { applicantsFor, chooseTenant, giveNotice, raiseRent, repairNow } from './lettings';
import { householdAccount } from './finance';

const content = loadContentDir('content');

function life(seed: string, year: number, opts: { city?: City; age?: number; weeks?: number; level?: 0 | 1 | 2 } = {}): Game {
  const g = Game.start(createLifeState(seed, { year, city: opts.city ?? 'london' }, content), content);
  const s = g.state;
  const age = opts.age ?? 32;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  if (age >= 18) {
    s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
    s.player.job = { careerId: 'office_clerk', level: opts.level ?? 2, startDay: s.day, levelSince: s.day, performance: 0.6, mastery: 0, intensity: 'standard', monthsPoor: 0 };
  }
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), opts.weeks ?? 40);
  s.queue = [];
  return g;
}
const month = (g: Game, n = 1): void => {
  for (let i = 0; i < n; i++) { g.state.day += 31; tickProperties(g.sim); tickHousing(g.sim, 31 / 7); }
};
const find = (g: Game, tenure: 'rent' | 'sale', kind?: string) => listings(g.sim).find((l) => l.tenure === tenure && !l.letOnly && (!kind || l.dwelling.kind === kind))!;
const reload = (g: Game): Game => Game.load(g.save(), content);

describe('one market for prices and rents', () => {
  it('lists homes to rent and to buy in several areas, at round prices, letting for 4 to 6% a year, in every city', () => {
    for (const [city, year] of [['london', 1948], ['london', 2020], ['new_york', 1975], ['new_york', 2015], ['berlin', 1965], ['berlin', 2022]] as const) {
      const g = life(`market-${city}-${year}`, year, { city });
      const all = listings(g.sim);
      expect(all.filter((l) => l.tenure === 'rent').length).toBeGreaterThanOrEqual(6);
      expect(all.filter((l) => l.tenure === 'sale').length).toBeGreaterThanOrEqual(8);
      expect(new Set(all.map((l) => l.dwelling.area)).size).toBeGreaterThanOrEqual(4);
      expect(new Set(all.map((l) => `${l.dwelling.address}${l.dwelling.area}`)).size).toBe(all.length);
      for (const l of all) {
        expect(l.dwelling.address).toMatch(/\d/);
        expect(l.price.units).toBe(dwellingPrice(g.sim, l.dwelling).units);
        expect(l.rentWeekly.units).toBe(dwellingRent(g.sim, l.dwelling).units);
        const gross = (Number(l.rentWeekly.units) * 52) / Number(l.price.units);
        expect(gross).toBeGreaterThan(0.039);
        expect(gross).toBeLessThan(0.061);
        expect(yieldBp(g.sim, l.dwelling)).toBeGreaterThanOrEqual(400);
      }
    }
  });

  it('prices £ homes in whole hundreds or better, never in pennies', () => {
    const g = life('round', 2041 - 20);
    for (const l of listings(g.sim).filter((x) => x.tenure === 'sale')) expect(l.price.units % (4800n * 500n)).toBe(0n);
  });

  it('adds four commuter towns and fills them into an older cached London market', () => {
    const g = life('london-region-listings', 2020);
    const full = listings(g.sim);
    const regional = full.filter((listing) => ['Dartford', 'Basildon', 'Watford', 'Luton'].includes(listing.dwelling.area));
    expect(regional).toHaveLength(8);
    expect(regional.every((listing) => listing.dwelling.kind === 'house')).toBe(true);
    expect(new Set(regional.map((listing) => listing.dwelling.area)).size).toBe(4);
    homeOf(g.sim).market = { city: 'london', month: full[0]!.untilMonth - 3, items: full.filter((listing) => listing.slot < 19), taken: [] };
    expect(listings(g.sim).filter((listing) => ['Dartford', 'Basildon', 'Watford', 'Luton'].includes(listing.dwelling.area))).toHaveLength(8);
  });

  it('charges train fare only when a London worker lives in a commuter town', () => {
    const g = life('london-region-fare', 2020);
    g.state.player.neighbourhood = 'Ealing';
    expect(householdAccount(g.sim).out.find((line) => line.label === 'Train to work')?.weekly.units ?? 0n).toBe(0n);
    g.state.player.neighbourhood = 'Dartford';
    expect(householdAccount(g.sim).out.find((line) => line.label === 'Train to work')?.weekly.units ?? 0n).toBeGreaterThan(0n);
    g.state.player.job = undefined;
    expect(householdAccount(g.sim).out.find((line) => line.label === 'Train to work')?.weekly.units ?? 0n).toBe(0n);
  });

  it('stays put for the month, survives a save, changes with time, and never moves another roll', () => {
    const a = life('stay', 1990);
    // The text stream words the post; every stream that decides anything has to stand still.
    const streams = () => JSON.stringify({ ...a.state.rng, text: undefined });
    const before = streams();
    const first = listings(a.sim).map((l) => l.id);
    expect(listings(a.sim).map((l) => l.id)).toEqual(first);
    month(a);
    const kept = listings(a.sim).map((l) => `${l.id}:${l.price.units}`);
    expect(listings(reload(a).sim).map((l) => `${l.id}:${l.price.units}`)).toEqual(kept);
    expect(kept.filter((k) => first.includes(k.split(':')[0]!)).length).toBeGreaterThan(5);
    month(a, 4);
    expect(listings(a.sim).filter((l) => first.includes(l.id))).toHaveLength(0);
    expect(streams()).toBe(before);
  });
});

describe('where you live', () => {
  it('gives a child their own room in the family home, and only that to furnish', () => {
    const g = life('child', 1968, { age: 9, weeks: 3 });
    const place = placeOf(g.state);
    expect(place.status).toBe('family');
    expect(place.dwelling.address).toMatch(/\d/);
    const rooms = roomsOf(place, g.state);
    const mine = rooms.find((r) => r.mine)!;
    expect(mine.label).toBe('Your room');
    expect(furnitureBlocker(g.sim, rooms.find((r) => r.type === 'living')!, FURNITURE['settee']!)).toMatch(/only your own room/i);
    expect(furnitureFor(g.sim, mine).every((m) => m.kids)).toBe(true);
    expect(buyFurniture(g.sim, mine.id, 'poster').ok).toBe(true);
    expect(purchasePlan(g.sim).canBuy).toBe(false);
  });

  it('tells the truth in care, in a rented room, in prison and in uniform', () => {
    const care = life('care', 1962, { age: 10 });
    for (const n of Object.values(care.state.npcs)) if (n.relation) n.deathDay = care.state.day - 10;
    expect(placeOf(care.state).status).toBe('care');
    expect(placeOf(care.state).furnish).toBe('none');
    const room = life('lodging', 1962, { age: 30 });
    expect(placeOf(room.state).status).toBe('room');
    expect(roomsOf(placeOf(room.state), room.state)).toHaveLength(1);
    room.state.player.paths.crime.busy = 'prison';
    expect(placeOf(room.state).title).toBe('A cell');
    const soldier = life('soldier', 1962, { age: 30 });
    soldier.state.player.paths.military.active = true;
    expect(placeOf(soldier.state).status).toBe('barracks');
  });

  it('gives the rooms of the home signed for: one in a bedsit, several in a house', () => {
    const g = life('rooms', 1990, { weeks: 3000 });
    expect(rentListing(g.sim, find(g, 'rent', 'bedsit').id).ok).toBe(true);
    expect(roomsOf(placeOf(g.state), g.state).filter((r) => r.type !== 'bath')).toHaveLength(1);
    expect(rentListing(g.sim, find(g, 'rent', 'house').id).ok).toBe(true);
    expect(roomsOf(placeOf(g.state), g.state).length).toBeGreaterThanOrEqual(6);
    expect(g.state.home!.past).toHaveLength(1);
  });

  it('finds a hostel after an eviction, and a flat some months later', () => {
    const g = life('evicted', 1990);
    expect(rentHome(g.sim).ok).toBe(true);
    delete g.state.player.job;
    for (let i = 0; i < 5; i++) { g.state.player.money = zero('GBP'); month(g); }
    expect(g.state.player.assets!.housing.history!.evictions).toBe(1);
    expect(placeOf(g.state).dwelling.hostel).toBe(true);
    month(g, 10);
    expect(placeOf(g.state).status).toBe('council');
    expect(placeOf(g.state).dwelling.kind).toBe('one_bed');
  });
});

describe('furniture', () => {
  it('costs money, goes in the room, helps, wears, moves house and sells for less', () => {
    const g = life('sofa', 1975, { weeks: 200 });
    rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    const plain = comfortOf(g.state).score;
    const cash = g.state.player.money.units;
    expect(buyFurniture(g.sim, 'living', 'settee').ok).toBe(true);
    const item = g.state.home!.furniture.find((f) => f.model === 'settee')!;
    expect(cash - g.state.player.money.units).toBe(item.paid.units);
    expect(comfortOf(g.state).score).toBeGreaterThan(plain);
    expect(resaleValue(g.sim, item).units).toBeLessThan(item.paid.units);
    for (let i = 0; i < 60; i++) wearFurniture(g.sim);
    expect(item.condition).toBeLessThan(80);
    expect(rentListing(g.sim, find(g, 'rent', 'two_bed').id).ok).toBe(true);
    expect(item.room).toBe('living');
    const again = reload(g);
    expect(again.state.home!.furniture.map((f) => f.id)).toEqual(g.state.home!.furniture.map((f) => f.id));
    const held = g.state.player.money.units;
    expect(sellFurniture(g.sim, item.id).ok).toBe(true);
    expect(g.state.player.money.units).toBeGreaterThan(held);
  });

  it('sells what the year had, and one thing takes one place', () => {
    const old = life('shop-1950', 1950, { weeks: 200 });
    rentListing(old.sim, find(old, 'rent', 'one_bed').id);
    const living = roomsOf(placeOf(old.state), old.state).find((r) => r.id === 'living')!;
    const ids = furnitureFor(old.sim, living).map((m) => m.id);
    expect(ids).toContain('wireless');
    expect(ids).not.toContain('flat_tv');
    buyFurniture(old.sim, 'living', 'wireless');
    buyFurniture(old.sim, 'living', 'bush_tv');
    const screens = old.state.home!.furniture.filter((f) => f.room === 'living' && FURNITURE[f.model]!.slot === 'screen');
    expect(screens.map((f) => f.model)).toEqual(['bush_tv']);
    const wireless = old.state.home!.furniture.find((f) => f.model === 'wireless')!;
    expect(wireless.room).toBe('kitchen');
    expect(moveFurniture(old.sim, wireless.id, 'living').ok).toBe(true);
    expect(old.state.home!.furniture.filter((f) => f.room === 'living' && FURNITURE[f.model]!.slot === 'screen')).toHaveLength(1);
    old.state.player.money = zero('GBP');
    expect(furnitureBlocker(old.sim, living, FURNITURE['dining_table']!)).toMatch(/short/);
  });
});

describe('buying a home', () => {
  it('holds the lender’s multiple, as many lets as the money allows, and gives the reason in figures', () => {
    const g = life('buy', 2015, { weeks: 60 });
    const dear = listings(g.sim).find((l) => l.dwelling.kind === 'big_house')!;
    const why = liveQuote(g.sim, dear, 'mortgage').blockers.join(' ');
    expect(why).toMatch(/4.5× household income|short/);
    expect(buyToLive(g.sim, dear.id, 'mortgage').ok).toBe(false);
    g.state.player.money = multiply(g.state.player.money, 200);
    const flat = find(g, 'sale', 'one_bed');
    const quote = liveQuote(g.sim, flat, 'mortgage');
    const plan = purchasePlan(g.sim, { price: flat.price });
    expect(quote.loan.units).toBeLessThanOrEqual(plan.maxLoan.units);
    expect(buyToLive(g.sim, flat.id, 'mortgage').ok).toBe(true);
    expect(placeOf(g.state).dwelling.address).toBe(flat.dwelling.address);
    expect(g.state.player.neighbourhood).toBe(flat.dwelling.area);
    expect(listings(g.sim).some((l) => l.id === flat.id)).toBe(false);
    const next = find(g, 'sale');
    expect(letQuote(g.sim, next, 'cash').blockers).toHaveLength(0);
    month(g);
    expect(letQuote(g.sim, find(g, 'sale'), 'cash').blockers).toHaveLength(0);
  });

  it('will not sign for anybody under eighteen or behind bars', () => {
    const g = life('minor', 2015, { age: 16, weeks: 9000 });
    expect(rentListing(g.sim, find(g, 'rent').id).message).toMatch(/18/);
    const inside = life('inside', 2015, { weeks: 9000 });
    inside.state.player.paths.crime.busy = 'prison';
    expect(buyToLive(inside.sim, find(inside, 'sale').id, 'cash').message).toMatch(/in here/);
  });

  it('keeps the books straight when one home is sold for another', () => {
    const g = life('trade', 2005, { weeks: 2500 });
    buyToLive(g.sim, find(g, 'sale', 'one_bed').id, 'cash');
    month(g);
    const before = g.state.player.money.units + g.state.player.assets!.housing.homeValue.units;
    const next = find(g, 'sale', 'two_bed');
    const q = liveQuote(g.sim, next, 'cash');
    expect(q.blockers).toEqual([]);
    buyToLive(g.sim, next.id, 'cash');
    const after = g.state.player.money.units + g.state.player.assets!.housing.homeValue.units;
    expect(after).toBeLessThan(before);
    expect(Number(after)).toBeGreaterThan(Number(before) * 0.94);
    month(g);
    expect(sellPresentHome(g.sim).ok).toBe(true);
    expect(g.state.player.assets!.housing.tenure).toBe('renting');
    expect(placeOf(g.state).status).toBe('room');
  });
});

describe('homes you let', () => {
  function landlord(seed: string, year = 2005, city: City = 'london'): Game {
    const g = life(seed, year, { weeks: 4000, city });
    expect(buyToLet(g.sim, find(g, 'sale', 'one_bed').id, 'cash').ok).toBe(true);
    return g;
  }

  it('offers buy-to-let only where and when it existed, with a quarter down in Britain', () => {
    const early = life('btl-1985', 1985, { weeks: 4000 });
    expect(letQuote(early.sim, find(early, 'sale'), 'btl').blockers.join()).toMatch(/late 1990s/);
    expect(letQuote(early.sim, find(early, 'sale'), 'cash').blockers).toEqual([]);
    const late = life('btl-2005', 2005, { weeks: 4000 });
    const l = find(late, 'sale', 'one_bed');
    const q = letQuote(late.sim, l, 'btl');
    expect(q.blockers).toEqual([]);
    expect(Number(q.deposit.units)).toBeGreaterThanOrEqual(Number(l.price.units) * 0.249);
    // The rent covers the interest one and a quarter times.
    expect(Number(l.rentWeekly.units) * 52).toBeGreaterThanOrEqual(Number(q.monthly.units) * 12 * 1.24);
    expect(letQuote(life('btl-de', 1985, { city: 'berlin', weeks: 4000 }).sim, find(life('btl-de', 1985, { city: 'berlin', weeks: 4000 }), 'sale'), 'btl').blockers).toEqual([]);
  });

  it('lends a bankrupt nothing to buy a home to let, in any country, until the file is clear', () => {
    for (const [city, year] of [['london', 2005], ['new_york', 2005], ['berlin', 1995]] as const) {
      const g = life(`btl-bankrupt-${city}`, year, { city, weeks: 4000 });
      const l = find(g, 'sale', 'one_bed');
      const clear = g.state.day + 6 * 365;
      ordOf(g.sim).bankruptcy = { day: g.state.day, until: g.state.day + 365, clear };
      for (const how of ['btl', 'mortgage'] as const) {
        expect(letQuote(g.sim, l, how).blockers.join(' ')).toMatch(/bankruptcy/);
        expect(buyToLet(g.sim, l.id, how)).toMatchObject({ ok: false, message: expect.stringMatching(/bankruptcy/) });
        // Past the bankruptcy itself, but still on file.
        g.state.ordinary!.bankruptcy!.until = g.state.day - 1;
        expect(letQuote(g.sim, l, how).blockers.join(' ')).toMatch(/bankruptcy/);
        g.state.ordinary!.bankruptcy!.until = g.state.day + 365;
      }
      expect(letQuote(g.sim, l, 'cash').blockers).toEqual([]);
      g.state.ordinary!.bankruptcy!.clear = g.state.day - 1;
      expect(letQuote(g.sim, l, 'btl').blockers).toEqual([]);
      expect(g.state.property?.owned ?? []).toHaveLength(0);
    }
  });

  it('lets to a named person who pays by the month, and keeps the record', () => {
    const g = landlord('tenant');
    const id = g.state.property!.owned[0]!.id;
    const people = applicantsFor(g.sim, id);
    expect(people).toHaveLength(3);
    const steady = people.findIndex((p) => p.pays === 'steady');
    expect(chooseTenant(g.sim, id, Math.max(0, steady)).ok).toBe(true);
    const tenant = g.state.home!.lets[id]!.tenant!;
    expect(g.state.npcs[tenant.npcId]!.firstName).toBe(people[Math.max(0, steady)]!.firstName);
    const cash = g.state.player.money.units;
    g.state.day += 31;
    tickProperties(g.sim);
    const got = g.state.player.money.units - cash;
    const row = portfolioView(g.sim).rows[0]!;
    expect(tenant.monthsPaid + tenant.monthsMissed).toBe(1);
    if (tenant.monthsPaid) expect(Number(got) / Number(row.net.units)).toBeCloseTo(52 / 12, 1);
    const twin = reload(g);
    month(g, 24);
    month(twin, 24);
    expect(JSON.stringify(twin.state.home, big)).toBe(JSON.stringify(g.state.home, big));
  });

  it('has tenants who miss rent, ask for repairs, leave, and are never deleted', () => {
    let missed = 0; let repairs = 0; let turned = 0;
    for (let i = 0; i < 8; i++) {
      const g = landlord(`years-${i}`);
      const id = g.state.property!.owned[0]!.id;
      chooseTenant(g.sim, id, i % 3);
      const first = g.state.home!.lets[id]!.tenant!.npcId;
      for (let m = 0; m < 96; m++) {
        month(g);
        const t = g.state.home!.lets[id]!.tenant;
        missed = Math.max(missed, t?.monthsMissed ?? 0);
        if (t?.repair) { repairs += 1; if (m % 2) expect(repairNow(g.sim, id).ok).toBe(true); }
      }
      turned += g.state.home!.lets[id]!.tenants - 1;
      expect(g.state.npcs[first]).toBeDefined();
    }
    expect(missed).toBeGreaterThan(0);
    expect(repairs).toBeGreaterThan(0);
    expect(turned).toBeGreaterThan(0);
  });

  it('lets you live in a home you own: notice first, then the keys, then no rent to anybody', () => {
    const g = landlord('move-in');
    expect(rentListing(g.sim, find(g, 'rent', 'one_bed').id).ok).toBe(true);
    const id = g.state.property!.owned[0]!.id;
    const address = g.state.home!.lets[id]!.dwelling.address;
    chooseTenant(g.sim, id, 0);
    expect(moveIntoOwned(g.sim, id).message).toMatch(/notice/i);
    expect(giveNotice(g.sim, id, true).ok).toBe(true);
    month(g, 3);
    expect(g.state.home!.lets[id]!.tenant).toBeUndefined();
    expect(moveIntoOwned(g.sim, id).ok).toBe(true);
    expect(placeOf(g.state)).toMatchObject({ status: 'own' });
    expect(placeOf(g.state).dwelling.address).toBe(address);
    expect(g.state.player.assets!.housing).toMatchObject({ tenure: 'owned' });
    expect(g.state.player.assets!.housing.tenancy).toBeUndefined();
    expect(g.state.property!.owned).toHaveLength(0);
    // And back out again, keeping it.
    expect(rentListing(g.sim, find(g, 'rent').id, 'keep').ok).toBe(true);
    expect(g.state.property!.owned).toHaveLength(1);
    expect(Object.values(g.state.home!.lets)[0]!.dwelling.address).toBe(address);
  });

  it('caps a rent rise and allows one a year', () => {
    const g = landlord('rise');
    const p = g.state.property!.owned[0]!;
    chooseTenant(g.sim, p.id, 0);
    expect(raiseRent(g.sim, p.id).message).toMatch(/once a year/i);
    g.state.day += 370;
    p.rentWeekly = multiply(p.rentWeekly, 0.5);
    const low = Number(p.rentWeekly.units);
    expect(raiseRent(g.sim, p.id).ok).toBe(true);
    expect(Number(p.rentWeekly.units) / low).toBeLessThanOrEqual(1.26);
  });

  it('pays down a loan borrowed on income, month by month', () => {
    const g = life('repay', 1988, { weeks: 700 });
    const l = find(g, 'sale', 'bedsit');
    const q = letQuote(g.sim, l, 'mortgage');
    expect(q.blockers).toEqual([]);
    buyToLet(g.sim, l.id, 'mortgage');
    const p = g.state.property!.owned[0]!;
    const owed = p.mortgage.units;
    expect(owed).toBeGreaterThan(0n);
    month(g, 24);
    expect(p.mortgage.units).toBeLessThan(owed);
    expect(p.mortgage.units).toBeGreaterThan((owed * 80n) / 100n);
  });

  it('stops a bankrupt player borrowing for a rental home but still permits a cash purchase', () => {
    const g = life('bankrupt-buy-to-let', 2018);
    ordOf(g.sim).bankruptcy = { day: g.state.day, until: g.state.day + 365, clear: g.state.day + 6 * 365 };
    const listing = find(g, 'sale', 'one_bed');

    expect(letQuote(g.sim, listing, 'btl').blockers.join(' ')).toMatch(/No lender will touch you/i);
    expect(letQuote(g.sim, listing, 'mortgage').blockers.join(' ')).toMatch(/No lender will touch you/i);
    expect(buyToLet(g.sim, listing.id, 'btl')).toMatchObject({ ok: false, message: expect.stringMatching(/No lender will touch you/i) });
    expect(letQuote(g.sim, listing, 'cash').blockers.join(' ')).not.toMatch(/No lender will touch you/i);
  });
});

describe('movePlayerHome, for other systems', () => {
  it('moves the household within the city, selling or keeping the old place', () => {
    const g = life('relocate', 2005, { weeks: 4000 });
    buyToLive(g.sim, find(g, 'sale', 'one_bed').id, 'cash');
    buyFurniture(g.sim, 'living', 'piano');
    const old = placeOf(g.state).dwelling;
    expect(movePlayerHome(g.sim, { area: 'Atlantis' }).ok).toBe(false);
    expect(placeOf(g.state).dwelling.id).toBe(old.id);
    const out = movePlayerHome(g.sim, { area: 'Hackney', kind: 'two_bed', leave: 'keep', why: 'You move in with Ruth.' });
    expect(out.ok).toBe(true);
    expect(placeOf(g.state)).toMatchObject({ status: 'rented', dwelling: { area: 'Hackney', kind: 'two_bed' } });
    expect(g.state.player.neighbourhood).toBe('Hackney');
    expect(g.state.home!.lets[g.state.property!.owned[0]!.id]!.dwelling.address).toBe(old.address);
    expect(g.state.home!.furniture.some((f) => f.model === 'piano')).toBe(true);
    const id = g.state.home!.dwelling!.id;
    expect(reload(g).state.home!.dwelling!.id).toBe(id);
  });

  it('houses somebody who has emigrated, sells what they owned, and finds a room for the penniless', () => {
    const g = life('abroad', 2005, { weeks: 4000 });
    buyToLive(g.sim, find(g, 'sale', 'one_bed').id, 'cash');
    const { sim } = g;
    applyEffects(sim, [{ type: 'emigrate', city: 'new_york' }], {});
    expect(g.state.city).toBe('new_york');
    expect(movePlayerHome(sim).ok).toBe(true);
    const place = placeOf(g.state);
    expect(place).toMatchObject({ status: 'rented', dwelling: { city: 'new_york' } });
    expect(place.dwelling.area).toBe(g.state.player.neighbourhood);
    expect(g.state.player.assets!.housing.tenancy!.rentWeekly.currency).toBe(g.state.player.money.currency);
    expect(g.state.log.some((f) => f.title === 'The old home is sold')).toBe(true);
    const poor = life('abroad-poor', 2005);
    poor.state.player.money = zero('GBP');
    expect(movePlayerHome(poor.sim).ok).toBe(true);
    expect(placeOf(poor.state).dwelling.kind).toBe('room');
    expect(poor.state.player.money.units).toBe(0n);
    poor.state.player.birthDay = poor.state.day - 12 * 366;
    expect(movePlayerHome(poor.sim).ok).toBe(false);
  });
});

describe('older saves', () => {
  it('gives six nameless flats six addresses and one market price, keeping the bank’s share', () => {
    const g = life('six-flats', 2020, { weeks: 100 });
    const value = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 60);
    g.state.property = { manager: false, owned: Array.from({ length: 6 }, (_, i) => ({ id: `prop${i}`, kind: 'flat' as const, value, mortgage: multiply(value, 0.4), rateType: 'variable' as const, rentWeekly: multiply(value, 0.01), costsWeekly: multiply(value, 0.002), bought: g.state.day - 900 })) };
    delete g.state.home;
    const back = reload(g);
    const lets = back.state.property!.owned.map((p) => ({ p, d: back.state.home!.lets[p.id]!.dwelling }));
    expect(new Set(lets.map((x) => `${x.d.address}, ${x.d.area}`)).size).toBe(6);
    for (const { p, d } of lets) {
      expect(p.value.units).toBe(dwellingPrice(back.sim, d).units);
      expect(Number(p.mortgage.units) / Number(p.value.units)).toBeCloseTo(0.4, 2);
      expect(p.rentWeekly.units).toBe(dwellingRent(back.sim, d).units);
    }
    expect(moveIntoOwned(back.sim, 'prop3').ok).toBe(true);
    expect(back.state.property!.owned).toHaveLength(5);
    const twice = reload(back);
    expect(twice.state.home!.lets['prop0']!.dwelling.address).toBe(back.state.home!.lets['prop0']!.dwelling.address);
  });

  it('keeps the value of a house already owned and gives it an address', () => {
    const g = life('old-owner', 1998, { weeks: 3000 });
    const plan = purchasePlan(g.sim);
    takeMortgage(g.sim, { depositCash: plan.price });
    const value = g.state.player.assets!.housing.homeValue;
    delete g.state.home;
    const back = reload(g);
    const place = placeOf(back.state);
    expect(place.status).toBe('own');
    expect(place.dwelling.address).toMatch(/\d/);
    expect(Math.abs(Number(dwellingPrice(back.sim, place.dwelling).units) / Number(value.units) - 1)).toBeLessThan(0.02);
  });

  it('loads a save from before the Home page and plays on', () => {
    const g = life('plain-old', 1970, { age: 40 });
    delete g.state.home;
    const back = reload(g);
    month(back, 3);
    expect(back.state.home!.lastMonth).toBeDefined();
    expect(placeOf(back.state).dwelling.address).toMatch(/\d/);
  });
});

describe('the next generation', () => {
  it('inherits the house, the furniture and the lets, but not the parent’s list of old addresses', () => {
    const g = life('heir-home', 2005, { weeks: 6000, age: 60 });
    const child = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 30 * 366, relation: 'child', bond: 'family', context: 'family' });
    g.state.legacy.push({ id: child.id, name: child.firstName, relation: 'child', generation: 1, birthDay: child.birthDay, parentId: g.state.player.id });
    rentListing(g.sim, find(g, 'rent').id);
    buyToLive(g.sim, find(g, 'sale', 'house').id, 'cash');
    buyFurniture(g.sim, 'living', 'piano');
    const address = placeOf(g.state).dwelling.address;
    month(g);
    buyToLet(g.sim, find(g, 'sale', 'one_bed').id, 'cash');
    g.state.ended = true;
    g.state.player.deathDay = g.state.day;
    const next = Game.load(serialiseState(continueAsHeir(g.state, child.id)), content);
    expect(placeOf(next.state).dwelling.address).toBe(address);
    expect(next.state.home!.furniture.some((f) => f.model === 'piano')).toBe(true);
    expect(Object.keys(next.state.home!.lets)).toHaveLength(1);
    expect(next.state.home!.past ?? []).toHaveLength(0);
    expect(household(next.state).some((h) => h.npc.id === next.state.player.id)).toBe(false);
  });
});

describe('life at home', () => {
  it('does the place up: money out, value up, comfort up', () => {
    const g = life('works', 1980, { weeks: 3000 });
    buyToLive(g.sim, find(g, 'sale', 'house').id, 'cash');
    const d = g.state.home!.dwelling!;
    d.works = [];
    const before = dwellingPrice(g.sim, d).units;
    const score = comfortOf(g.state).score;
    expect(worksFor(g.sim, d, false).map((w) => w.id)).toContain('heating');
    expect(improveHome(g.sim, 'heating').ok).toBe(true);
    expect(g.state.player.assets!.housing.homeValue.units).toBeGreaterThan(before);
    expect(comfortOf(g.state).score).toBeGreaterThan(score);
    expect(improveHome(g.sim, 'heating').ok).toBe(false);
    // Doing a wreck up is worth doing, but is not a machine for printing money.
    for (const l of listings(g.sim).filter((x) => x.tenure === 'sale')) {
      for (const w of worksFor(g.sim, { ...l.dwelling, condition: 22, catch: 'needs_work' }, false)) expect(Number(w.adds.units)).toBeLessThanOrEqual(Number(w.cost.units) * 1.15);
    }
    // A tenant may paint, and no more.
    expect(worksFor(g.sim, { ...d, condition: 50 }, true).map((w) => w.id)).toEqual(['decorate']);
  });

  it('has neighbours, one house-warming and a lodger who pays', () => {
    const g = life('home-life', 1985, { weeks: 3000 });
    buyToLive(g.sim, find(g, 'sale', 'house').id, 'cash');
    expect(knockNextDoor(g.sim).ok).toBe(true);
    const near = neighboursOf(g.state);
    expect(near).toHaveLength(2);
    expect(near[0]!.npc.firstName).not.toBe(near[1]!.npc.firstName);
    const liked = near[0]!.npc.relationship;
    expect(haveRound(g.sim, near[0]!.npc.id).ok).toBe(true);
    expect(near[0]!.npc.relationship).toBeGreaterThan(liked);
    expect(haveRound(g.sim, near[1]!.npc.id).ok).toBe(false);
    expect(warmingOffer(g.sim)!.guests.length).toBeGreaterThanOrEqual(2);
    expect(houseWarming(g.sim).ok).toBe(true);
    expect(warmingOffer(g.sim)).toBeUndefined();
    expect(takeLodger(g.sim).ok).toBe(true);
    expect(household(g.state).map((h) => h.as)).toContain('lodger');
    month(g, 2);
    const lodger = g.state.home!.lodger;
    if (lodger) expect(lodger.monthsPaid + lodger.monthsMissed).toBe(2);
  });

  it('marks a child’s height on the door frame each year, taller each time', () => {
    const g = life('marks', 1990, { weeks: 3000 });
    createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 5 * 366, relation: 'child', bond: 'family', context: 'family' });
    buyToLive(g.sim, find(g, 'sale', 'house').id, 'cash');
    for (let i = 0; i < 4; i++) { g.state.day += 366; tickHomeLife(g.sim); }
    const marks = marksHere(g.state);
    expect(marks).toHaveLength(4);
    for (let i = 1; i < marks.length; i++) expect(marks[i]!.cm).toBeGreaterThan(marks[i - 1]!.cm);
  });

  it('settles on the home once and leaves it alone', () => {
    const g = life('settled', 1990, { weeks: 100 });
    rentHome(g.sim);
    settleHome(g.sim);
    const id = g.state.home!.dwelling!.id;
    month(g, 14);
    expect(g.state.home!.dwelling!.id).toBe(id);
    expect(yearOfDay(g.state.home!.since!)).toBe(1990);
  });
});

const big = (_: string, v: unknown): unknown => (typeof v === 'bigint' ? `${v}n` : v);
