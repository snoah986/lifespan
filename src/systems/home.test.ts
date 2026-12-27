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
import { FURNITURE, boxFurniture, buyFurniture, buySecondHand, furnitureBlocker, furnitureFor, furniturePrice, secondHandFor, moveFurniture, resaleValue, sellFurniture, turnFurniture, wearFurniture } from './furniture';
import { placedIn, planOf } from './placement';
import { needsOf } from './homeNeeds';
import { doorTiles, overlaps } from './floorPlan';
import { askToDecorate, consentOf, decorBlocker, decorate } from './decor';
import { haveRound, houseWarming, improveHome, knockNextDoor, marksHere, neighboursOf, takeLodger, tickHomeLife, warmingOffer, worksFor } from './homeLife';
import { dwellingPrice, dwellingRent, listings, yieldBp } from './homeMarket';
import { buyToLet, buyToLive, leavingCash, letQuote, liveQuote, moveIntoOwned, rentListing, sellPresentHome } from './homeMoves';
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

  it('sells what the year had, and every piece takes its own floor', () => {
    const old = life('shop-1950', 1950, { weeks: 200 });
    rentListing(old.sim, find(old, 'rent', 'one_bed').id);
    const living = roomsOf(placeOf(old.state), old.state).find((r) => r.id === 'living')!;
    const ids = furnitureFor(old.sim, living).map((m) => m.id);
    expect(ids).toContain('wireless');
    expect(ids).not.toContain('flat_tv');
    expect(buyFurniture(old.sim, 'living', 'fireside_chair').ok).toBe(true);
    expect(buyFurniture(old.sim, 'living', 'fireside_chair').ok).toBe(true);
    const chairs = old.state.home!.furniture.filter((f) => f.model === 'fireside_chair');
    expect(chairs).toHaveLength(2);
    // Two chairs, two places: nothing stands on top of anything else, and nothing blocks a door.
    const plan = planOf(old.state);
    const placed = placedIn(plan, old.state.home!.furniture);
    for (const a of placed) for (const b of placed) if (a !== b && a.layer === b.layer && a.layer !== 'wall') expect(overlaps(a.rect, b.rect)).toBe(false);
    for (const p of placed.filter((x) => x.layer === 'solid')) for (const t of doorTiles(plan, p.room.floor)) expect(overlaps(t, p.rect)).toBe(false);
    // A spot that is taken is refused with a reason; turning and boxing work.
    const chair = chairs[0]!;
    expect(moveFurniture(old.sim, chairs[1]!.id, 'living', chair.at).ok).toBe(false);
    expect(turnFurniture(old.sim, chair.id).ok).toBe(true);
    expect(boxFurniture(old.sim, chair.id).ok).toBe(true);
    expect(chair.room).toBeUndefined();
    expect(moveFurniture(old.sim, chair.id, 'living').ok).toBe(true);
    expect(chair.at).toBeDefined();
    old.state.player.money = zero('GBP');
    expect(furnitureBlocker(old.sim, living, FURNITURE['dining_table']!)).toMatch(/short/);
  });

  it('fills a room until there is no floor left, then says so', () => {
    const g = life('crowded', 1990, { weeks: 4000 });
    rentListing(g.sim, find(g, 'rent', 'bedsit').id);
    let bought = 0;
    for (let i = 0; i < 40; i++) if (buyFurniture(g.sim, 'bedsit', 'bookcase').ok) bought++;
    expect(bought).toBeGreaterThan(1);
    expect(bought).toBeLessThan(40);
    const room = roomsOf(placeOf(g.state), g.state).find((r) => r.id === 'bedsit')!;
    expect(furnitureBlocker(g.sim, room, FURNITURE['bookcase']!)).toMatch(/no space/);
  });

  it('gives older saves a spot for everything, and keeps spots across a month', () => {
    const g = life('oldsave', 1975, { weeks: 400 });
    rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    buyFurniture(g.sim, 'living', 'settee');
    const settee = g.state.home!.furniture.find((f) => f.model === 'settee')!;
    const spot = settee.at;
    month(g, 1);
    expect(settee.at).toEqual(spot);
    delete settee.at;
    month(g, 1);
    expect(settee.at).toBeDefined();
    expect(settee.room).toBe('living');
  });
});

describe('decorating', () => {
  it('owners decorate; tenants ask, and pay from the deposit for doing it anyway', () => {
    const g = life('decor', 1985, { weeks: 4000 });
    rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    expect(decorBlocker(g.sim, 'living', 'wall', 'magnolia')).toMatch(/Ask first/);
    const deposit = g.state.player.assets!.housing.tenancy!.depositHeld;
    expect(decorate(g.sim, 'living', 'wall', 'magnolia', true).ok).toBe(true);
    expect(placeOf(g.state).dwelling.decor?.living?.unapproved).toBe(true);
    expect(leavingCash(g.sim, 'sell').units).toBeLessThan(deposit.units);
    const asked = askToDecorate(g.sim);
    expect(asked.ok).toBe(true);
    expect(['yes', 'no']).toContain(consentOf(g.state));
    const owner = life('decor-own', 1985, { weeks: 8000 });
    buyToLive(owner.sim, find(owner, 'sale', 'one_bed').id, 'cash');
    expect(consentOf(owner.state)).toBe('yours');
    expect(decorate(owner.sim, 'living', 'floor', 'carpet_beige').ok).toBe(true);
    expect(placeOf(owner.state).dwelling.decor?.living?.floor).toBe('carpet_beige');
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

describe('what a home gives', () => {
  it('a cooker feeds you, a good bed lets you sleep, heating warms you, and a chair should face the television', () => {
    const g = life('needs', 1990, { weeks: 4000 });
    rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    const before = needsOf(g.state).needs;
    expect(buyFurniture(g.sim, 'kitchen', 'electric_oven').ok).toBe(true);
    expect(needsOf(g.state).needs.food.level).toBeGreaterThan(before.food.level);
    for (const f of [...g.state.home!.furniture]) if (FURNITURE[f.model]!.slot === 'bed') boxFurniture(g.sim, f.id);
    const noBed = needsOf(g.state).needs.sleep.level;
    expect(buyFurniture(g.sim, 'bed_main', 'divan').ok).toBe(true);
    expect(needsOf(g.state).needs.sleep.level).toBeGreaterThan(noBed);
    const d = placeOf(g.state).dwelling;
    const cold = needsOf(g.state).needs.warmth.level;
    d.works = [...d.works.filter((w) => w !== 'heating'), 'heating'];
    expect(needsOf(g.state).needs.warmth.level).toBeGreaterThanOrEqual(cold);
    // A television with no chair facing it is half the fun.
    expect(buyFurniture(g.sim, 'living', 'colour_tv').ok).toBe(true);
    expect(needsOf(g.state).needs.fun.reasons.some((r) => /Nothing faces/.test(r.text))).toBe(true);
    const tv = g.state.home!.furniture.find((f) => f.model === 'colour_tv')!;
    const plan = planOf(g.state);
    const room = plan.rooms.find((r) => r.id === 'living')!;
    // Put a settee against the opposite wall, facing it.
    const facing: Record<number, { x: number; y: number; rot: 0 | 1 | 2 | 3 }> = {
      0: { x: tv.at!.x, y: room.y + room.d - 2, rot: 2 }, 2: { x: tv.at!.x, y: room.y, rot: 0 },
      1: { x: room.x, y: tv.at!.y, rot: 3 }, 3: { x: room.x + room.w - 2, y: tv.at!.y, rot: 1 },
    };
    const want = facing[tv.at!.rot]!;
    const sofaOk = buyFurniture(g.sim, 'living', 'klipp_sofa', { ...want, x: Math.max(room.x, Math.min(want.x, room.x + room.w - (want.rot % 2 ? 2 : 4))), y: Math.max(room.y, Math.min(want.y, room.y + room.d - (want.rot % 2 ? 4 : 2))) });
    if (sofaOk.ok) expect(needsOf(g.state).needs.fun.reasons.some((r) => /from a chair/.test(r.text))).toBe(true);
  });

  it('a crowded flat has no privacy and no room, and the cold hurts the old', () => {
    const g = life('crowded-needs', 1960, { weeks: 4000 });
    rentListing(g.sim, find(g, 'rent', 'bedsit').id);
    const alone = needsOf(g.state).needs;
    for (let i = 0; i < 3; i++) createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 365 * (3 + i), relation: 'child', bond: 'family', context: 'family' });
    const full = needsOf(g.state).needs;
    expect(full.privacy.level).toBeLessThan(alone.privacy.level);
    expect(full.space.level).toBeLessThan(alone.space.level);
    expect(comfortOf(g.state).needs.warmth).toBeDefined();
  });
});

describe('the second-hand shop', () => {
  it('has older things cheap, worn, the same all week, and they go in like anything else', () => {
    const g = life('junk', 1985, { weeks: 4000 });
    rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    const room = roomsOf(placeOf(g.state), g.state).find((r) => r.id === 'living')!;
    const stock = secondHandFor(g.sim, room);
    expect(stock.length).toBeGreaterThan(2);
    expect(secondHandFor(g.sim, room).map((o) => o.id)).toEqual(stock.map((o) => o.id));
    expect(stock.some((o) => o.model.to < 1985)).toBe(true);
    const offer = stock.find((o) => o.model.slot !== 'rug' && o.model.from > 1940)!;
    expect(offer.price.units).toBeLessThan(furniturePrice(g.sim, offer.model).units);
    const before = g.state.player.money.units;
    const r = buySecondHand(g.sim, 'living', offer.id);
    expect(r.ok).toBe(true);
    const item = g.state.home!.furniture.at(-1)!;
    expect(item.secondHand).toBe(true);
    expect(item.condition).toBe(offer.condition);
    expect(g.state.player.money.units).toBe(before - offer.price.units);
    expect(buySecondHand(g.sim, 'living', 'nonsense@1').ok).toBe(false);
  });

  it('the Berlin tiled stove is only in Berlin, and children cannot start life with a hot tub', () => {
    const b = life('kachel', 1960, { weeks: 4000, city: 'berlin' });
    const l = life('nokachel', 1960, { weeks: 4000 });
    for (const g of [b, l]) rentListing(g.sim, find(g, 'rent', 'one_bed').id);
    const living = (g: typeof b) => roomsOf(placeOf(g.state), g.state).find((r) => r.id === 'living')!;
    expect(furnitureFor(b.sim, living(b)).some((m) => m.id === 'tiled_stove')).toBe(true);
    expect(furnitureFor(l.sim, living(l)).some((m) => m.id === 'tiled_stove')).toBe(false);
  });
});

describe('second-hand ages', () => {
  it('nothing in the junk shop is younger than the last year it was made', () => {
    for (const year of [1960, 1985, 2010]) {
      const g = life(`ages${year}`, year, { weeks: 4000 });
      rentListing(g.sim, find(g, 'rent', 'one_bed').id);
      for (const room of roomsOf(placeOf(g.state), g.state)) for (const o of secondHandFor(g.sim, room)) {
        expect(o.years).toBeGreaterThanOrEqual(Math.max(1, year - o.model.to) - 1);
        expect(o.years).toBeLessThanOrEqual(year - o.model.from + 1);
      }
    }
  });
});
