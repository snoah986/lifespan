/**
 * Leaving the country for good: another city, another currency, a rented home there and the job here given up. The visa
 * rules are the real ones for the year (world/migration.ts). Whoever you live with is asked first, and may say no.
 */
import { bordersClosedTo } from './statutes';
import { addMoney, ageOf, clamp, isAlive, personSeed, playerAge, type Sim } from '../engine/sim';
import { crossBorder } from '../engine/events';
import { openCases } from '../engine/justiceLedger';
import { multiply, neg, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import type { Npc } from '../engine/state';
import { inPrison, serviceWage } from '../paths/paths';
import { PLAYABLE_CITIES, cityName, countryOfCity } from '../world/countries';
import type { City } from '../world/historyTypes';
import { assessMigration } from '../world/migration';
import { partnerOf } from './dating';
import { footballJob } from './footballPay';
import { movePlayerHome } from './homeRelocate';
import { breakUp, divorce, partnerView } from './partner';

const childrenOf = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n) && ageOf(n, sim.state.day) < 18);

/** Fares, freight and the first weeks: dearer with every person. */
export function passage(sim: Sim, heads: number): Money {
  const s = sim.state;
  const week = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  return multiply(week, 5 + heads * 2);
}

/** What holds you here, before anybody looks at a passport. */
export function tiesHere(sim: Sim): string | undefined {
  const s = sim.state;
  const p = s.player;
  if (playerAge(sim) < 18) return 'You are not old enough to go on your own.';
  if (s.ended) return 'This life is over.';
  if (inPrison(sim)) return 'Not from in here.';
  if (p.education.stage !== 'finished') return 'Finish your course first.';
  if (!p.assets) return 'There is no household account yet.';
  if (openCases(sim).some((c) => c.perpetratorIds.includes('player') && c.status === 'charged')) return 'You have been charged. They have your passport.';
  if (p.paths.crime.licence) return 'You are on licence. Leaving the country is a breach.';
  if (serviceWage(sim) !== undefined) return 'You are in uniform. You go where you are sent.';
  if (s.politics?.regime) return 'You run this country. Give that up first.';
  if (bordersClosedTo(s)) return 'Nobody is allowed to leave. That is the law here.';
  if (p.office) return 'You hold office here. Resign first.';
  if (s.royalty?.rank === 'monarch') return 'The throne does not travel.';
  const football = footballJob(s);
  if (football) return `${football.club} have you under contract until ${football.until}.`;
  const company = (s.business?.companies ?? []).find((c) => c.playerManaged && c.status !== 'exited');
  if (company) return `${company.name} is yours to run. Sell it first.`;
  if (s.venture?.status === 'operating') return 'You have a company to run. Sell it or close it first.';
  if (s.studio?.active) return `${s.studio.name} is here. Close it first.`;
  if (s.property?.owned.length) return 'You let homes here. Sell them first.';
  if (p.assets.housing.tenure === 'renting' ? (p.assets.housing.tenancy?.arrearsWeeks ?? 0) > 0 : (p.assets.housing.loan?.arrearsOwed.units ?? 0n) > 0n) return 'Clear what you owe on this home first.';
  return undefined;
}

export interface FamilyAnswer { partner?: Npc; comes: boolean; children: Npc[]; words?: string }

/** What the person you live with says. The same answer until something between you changes. */
export function familyAnswer(sim: Sim, city: City): FamilyAnswer {
  const s = sim.state;
  const children = childrenOf(sim);
  const partner = partnerOf(sim);
  if (!partner) return { comes: false, children };
  const lean = createRng(`${s.seed}:abroad:${personSeed(partner)}:${city}`, 'npc').int(-18, 18);
  const settled = partnerView(sim)?.living === 'together' ? 0 : 20;
  const comes = partner.relationship + lean - settled - (partnerView(sim)?.strain ?? 0) / 3 >= 30;
  const kids = children.length ? (children.length === 1 ? ` So will ${children[0]!.firstName}.` : ' So will the children.') : '';
  return {
    partner, comes, children,
    words: comes ? `${partner.firstName} will come.${kids}` : children.length ? `${partner.firstName} will not go, and will not let the children go.` : `${partner.firstName} says no. If you go, it is over.`,
  };
}

const ROUTE: Record<string, string> = { work: 'Your work gets you the papers.', student: 'You can go as a student.', exceptional_ability: 'They want people who can do what you do.', home: 'You are going home. Nobody can stop you.' };

export interface AbroadOffer { city: City; name: string; cost: Money; route?: string; family?: string; blocker?: string }

export function abroadOffers(sim: Sim): AbroadOffer[] {
  const ties = tiesHere(sim);
  return PLAYABLE_CITIES.filter((city) => city !== sim.state.city).map((city) => {
    const visa = assessMigration(sim, countryOfCity(city), true);
    const family = familyAnswer(sim, city);
    const cost = passage(sim, 1 + (family.comes ? 1 : 0) + family.children.length);
    const stay = family.partner && !family.comes && family.children.length > 0 ? family.words : undefined;
    const blocker = ties ?? (visa.eligible ? stay : visa.reason) ?? (sim.state.player.money.units < cost.units ? 'You have not got the fare.' : undefined);
    return { city, name: cityName(city), cost, ...(visa.route ? { route: ROUTE[visa.route]! } : {}), ...(family.words ? { family: family.words } : {}), ...(blocker ? { blocker } : {}) };
  });
}

/** Go. Everything is checked before anything changes. */
export function moveAbroad(sim: Sim, city: City): { ok: boolean; message: string } {
  const offer = abroadOffers(sim).find((o) => o.city === city);
  if (!offer) return { ok: false, message: 'You already live there.' };
  if (offer.blocker) return { ok: false, message: offer.blocker };
  const s = sim.state;
  const from = cityName(s.city);
  const family = familyAnswer(sim, city);
  if (!crossBorder(sim, city, true)) return { ok: false, message: 'The papers did not come through.' };
  addMoney(sim, neg(sim.economy.convert(offer.cost, s.player.money.currency, s.day)));
  if (family.partner && !family.comes) {
    if (partnerView(sim)?.living === 'together') divorce(sim);
    else breakUp(sim);
  }
  const together = family.comes ? family.partner : undefined;
  const home = movePlayerHome(sim, { why: `You leave ${from} for ${offer.name}${together ? ` with ${together.firstName}` : family.children.length ? ` with ${family.children.length === 1 ? family.children[0]!.firstName : 'the children'}` : ', alone'}.` });
  s.player.stress = clamp(s.player.stress + 10, 0, 100);
  // The people left behind are further away now.
  for (const n of Object.values(s.npcs)) {
    if (!isAlive(n) || n.id === together?.id || family.children.includes(n)) continue;
    if (n.bond === 'friend') n.relationship = clamp(n.relationship - 8, -100, 100);
    else if (n.relation) n.relationship = clamp(n.relationship - 3, -100, 100);
  }
  return { ok: true, message: `${home.message} You will need to find work.` };
}
