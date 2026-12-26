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
import { assessMigration, jobAbroad } from '../world/migration';
import { CAREERS, careerById } from '../data/careers';
import { startJob } from './career';
import { careerDoor } from '../engine/pipelines';
import { monthOf } from './homeMarket';
import { partnerOf } from './dating';
import { leaveFootball } from './football';
import { footballJob } from './footballPay';
import { closeStudio } from './studio';
import { officeById } from '../paths/politicsOffices';
import { resignOffice } from '../paths/politics';
import { businessExit } from '../world/business';
import { setPropertyManager } from '../world/property';
import { movePlayerHome } from './homeRelocate';
import { breakUp, divorce, partnerView } from './partner';

const childrenOf = (sim: Sim): Npc[] => Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n) && ageOf(n, sim.state.day) < 18);

/** Fares, freight and the first weeks: dearer with every person. */
export function passage(sim: Sim, heads: number): Money {
  const s = sim.state;
  const week = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), s.player.money.currency, s.day);
  return multiply(week, 5 + heads * 2);
}

/** Something that holds you here, and how to be rid of it where that is yours to decide. */
export interface Tie { text: string; fix?: { label: string; run: () => string } }

/** What holds you here, before anybody looks at a passport. */
export const tiesHere = (sim: Sim): string | undefined => tiesList(sim)[0]?.text;

/** Everything holding you here at once, each with its way out. What no choice can change comes alone. */
export function tiesList(sim: Sim): Tie[] {
  const hard = hardTie(sim);
  if (hard) return [{ text: hard }];
  const s = sim.state;
  const p = s.player;
  const ties: Tie[] = [];
  const held = s.politics?.office ? officeById(s.politics.office.officeId) : undefined;
  if (held || p.office) ties.push({ text: `You hold office here${held ? `, as ${held.title}` : ''}.`, ...(held ? { fix: { label: 'Resign', run: () => resignOffice(sim, 'moved abroad') } } : {}) });
  const football = footballJob(s);
  if (football) ties.push({ text: `${football.club} have you under contract until ${football.until}.`, ...(p.football?.stopped ? {} : { fix: { label: 'Give up football', run: () => leaveFootball(sim, 'Left the country.') ?? 'You hand back the kit.' } }) });
  for (const c of (s.business?.companies ?? []).filter((x) => x.playerManaged && !x.managementNpcId && x.status === 'operating')) {
    ties.push({ text: `${c.name} has nobody to run it but you. Appoint a manager on the Business page and you can keep it, or sell.`, fix: { label: `Sell ${c.name}`, run: () => { businessExit(sim, c.id); return `${c.name} is sold.`; } } });
  }
  if (s.venture?.status === 'operating') ties.push({ text: `${s.venture.name} needs its founder. Sell it or close it on the Business page.` });
  if (s.studio?.active) ties.push({ text: `${s.studio.name} is here.`, fix: { label: 'Close the studio', run: () => closeStudio(sim).text } });
  if (s.property?.owned.length && !s.property.manager) ties.push({ text: `You let ${s.property.owned.length === 1 ? 'a home' : `${s.property.owned.length} homes`} here. You can keep them if somebody else looks after them.`, fix: { label: 'Hire a manager for them', run: () => setPropertyManager(sim, true) } });
  const h = p.assets!.housing;
  if (h.tenure === 'renting' ? (h.tenancy?.arrearsWeeks ?? 0) > 0 : (h.loan?.arrearsOwed.units ?? 0n) > 0n) ties.push({ text: 'You owe money on this home. Clear it first.' });
  return ties;
}

function hardTie(sim: Sim): string | undefined {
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
  if (s.royalty?.rank === 'monarch') return 'The throne does not travel.';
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

const ROUTE: Record<string, string> = { work: 'Your work gets you the papers.', student: 'You can go as a student.', exceptional_ability: 'They want people like you: a name, or money behind it.', home: 'You are going home. Nobody can stop you.' };

export interface AbroadOffer { city: City; name: string; cost: Money; route?: string; family?: string; blocker?: string; /** Work found there, or whether you may look this month. */ job?: string; look?: boolean }

export function abroadOffers(sim: Sim): AbroadOffer[] {
  const ties = tiesHere(sim);
  return PLAYABLE_CITIES.filter((city) => city !== sim.state.city).map((city) => {
    const visa = assessMigration(sim, countryOfCity(city), true);
    const family = familyAnswer(sim, city);
    const cost = passage(sim, 1 + (family.comes ? 1 : 0) + family.children.length);
    const stay = family.partner && !family.comes && family.children.length > 0 ? family.words : undefined;
    const blocker = ties ?? (visa.eligible ? stay : visa.reason) ?? (sim.state.player.money.units < cost.units ? 'You have not got the fare.' : undefined);
    const found = jobAbroad(sim, countryOfCity(city));
    const job = found && careerById(found.careerId)?.titles[found.level];
    return { city, name: cityName(city), cost, ...(job ? { job } : { look: monthOf(sim.state.eventHistory.work_abroad?.at(-1) ?? -99) !== monthOf(sim.state.day) }), ...(visa.route ? { route: ROUTE[visa.route]! } : {}), ...(family.words ? { family: family.words } : {}), ...(blocker ? { blocker } : {}) };
  });
}

/** Write to employers over there: one try a month, and the answer depends on what you can do. */
export function seekWorkAbroad(sim: Sim, city: City): { ok: boolean; message: string } {
  const s = sim.state;
  if (tiesList(sim)[0]?.text === hardTie(sim) && hardTie(sim)) return { ok: false, message: hardTie(sim)! };
  if (!abroadOffers(sim).find((o) => o.city === city)?.look) return { ok: false, message: 'You have written to them this month. Wait for the post.' };
  (s.eventHistory.work_abroad ??= []).push(s.day);
  const rng = createRng(`${s.seed}:work-abroad:${city}:${monthOf(s.day)}`, 'npc');
  const mine = s.player.job;
  const doors = CAREERS.filter((c) => c.id !== 'athlete').map((c) => ({ c, door: careerDoor(sim, c) })).filter((x) => x.door.open);
  const pick = mine ? { c: careerById(mine.careerId)!, level: mine.level } : doors.length ? (() => { const d = rng.pick(doors); return { c: d.c, level: d.door.startLevel }; })() : undefined;
  if (!pick || !rng.chance(mine ? 0.6 : 0.4)) return { ok: false, message: `Nobody in ${cityName(city)} wants you this month. You can write again next month.` };
  const title = pick.c.titles[pick.level] ?? pick.c.titles[0];
  s.player.flags.push(`job_abroad:${countryOfCity(city)}:${pick.c.id}:${pick.level}`);
  return { ok: true, message: `A letter from ${cityName(city)}: they want you as ${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title.toLowerCase()}. The job is there when you are.` };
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
  // Foreign lets need somebody on the spot; a job found from here starts on arrival.
  const found = jobAbroad(sim, countryOfCity(city));
  s.player.flags = s.player.flags.filter((f) => !f.startsWith('job_abroad:'));
  if (found) startJob(sim, found.careerId, found.level);
  return { ok: true, message: `${home.message} ${found ? `You start as ${careerById(found.careerId)!.titles[found.level].toLowerCase()} on Monday.` : 'You will need to find work.'}` };
}
