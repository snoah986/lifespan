/**
 * The mogul: a label or a studio, a roster, and a slate of bets that either chart or do not.
 *
 * Signing talent is a cost with a name. Greenlighting is a budget plus marketing plus a release date; the release rolls
 * on the isolated `showbiz` stream. Tours hand off to the `live_arena` session record so a tour is a real night's work,
 * and royalties arrive late, disputed, and worth chasing.
 */
import { roomFor } from './week';
import { log } from '../engine/events';
import { addMoney, clamp, newId, playerAge, type Sim } from '../engine/sim';
import { money, neg, type Money } from '../engine/money';
import { recordSession } from '../engine/sessions';
import { givenName, surname as randomSurname } from '../data/names';
import type { GameState, StudioProject, StudioState, StudioTalent } from '../engine/state';

export type StudioKind = 'label' | 'studio';
export type ReleaseKind = 'album' | 'film' | 'tour';

export const RELEASE_LABELS: Record<ReleaseKind, string> = { album: 'Album', film: 'Film', tour: 'Tour' };

function weeksMoney(sim: Sim, weeks: number): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, neg(cost));
  return true;
}

export function studioOf(sim: Sim): StudioState | undefined {
  return sim.state.studio;
}

export function studioView(s: GameState): StudioState | undefined {
  return s.studio?.active ? s.studio : undefined;
}

export function startStudio(sim: Sim, kind: StudioKind, name: string): { ok: boolean; text: string } {
  const s = sim.state;
  if (s.studio?.active) return { ok: false, text: 'You already run a label or a studio.' };
  if (playerAge(sim) < 18) return { ok: false, text: 'This is an adult’s business.' };
  const full = roomFor(sim, 'studio');
  if (full) return { ok: false, text: full };
  if (!spend(sim, 8)) return { ok: false, text: 'The leases, the lawyers and the first slate cost more than you have.' };
  s.studio = {
    active: true,
    kind,
    name: name.trim() || (kind === 'label' ? 'Second Take Records' : 'Lantern Pictures'),
    roster: [],
    projects: [],
    reputation: 42,
    scandal: 0,
    royaltiesWeeks: 0,
  };
  log(sim, { kind: 'milestone', title: kind === 'label' ? 'A label' : 'A studio', text: `${s.studio.name} opens. The first signing is the hard part.`, significance: 4, eventId: 'studio_start' });
  return { ok: true, text: `${s.studio.name} is open. The roster is empty and the phone is not ringing.` };
}

export function signTalent(sim: Sim, genre: string): { ok: boolean; text: string; tags: string[]; talent?: StudioTalent } {
  const s = sim.state;
  const studio = studioOf(sim);
  if (!studio?.active) return { ok: false, text: 'No label or studio.', tags: [] };
  if (studio.roster.length >= 8) return { ok: false, text: 'The roster is full. Somebody has to be dropped first.', tags: [] };
  if (!spend(sim, 2)) return { ok: false, text: 'The advance costs money you do not have.', tags: [] };
  const sex = sim.rng.showbiz.chance(0.5) ? 'female' : 'male';
  const name = `${givenName(s.region, sex, 1990, sim.rng.showbiz)} ${randomSurname(s.region, sim.rng.showbiz)}`;
  const fame = sim.rng.showbiz.int(35, 72);
  const talent: StudioTalent = { id: newId(sim, 'talent'), name, genre: genre || (studio.kind === 'label' ? 'pop' : 'drama'), fame, costWeeks: 2, signedDay: s.day };
  studio.roster.push(talent);
  studio.reputation = clamp(studio.reputation + 2, 0, 100);
  log(sim, { kind: 'system', title: 'Signed', text: `${name} signs to ${studio.name}. Fame ${fame}.`, significance: 2, eventId: 'studio_sign' });
  return { ok: true, text: `${name} signs. The advance is spent before the first session.`, tags: [`Fame ${fame}`, 'Cost 2 weeks'], talent };
}

export function greenlight(sim: Sim, kind: ReleaseKind, leadId: string, budgetWeeks: number, marketing: number): { ok: boolean; text: string; tags: string[] } {
  const s = sim.state;
  const studio = studioOf(sim);
  if (!studio?.active) return { ok: false, text: 'No label or studio.', tags: [] };
  const lead = studio.roster.find((entry) => entry.id === leadId);
  if (!lead) return { ok: false, text: 'Choose somebody on the roster.', tags: [] };
  const budget = clamp(Math.round(budgetWeeks), 1, 30);
  const spendWeeks = budget + marketing;
  if (!spend(sim, spendWeeks)) return { ok: false, text: `A budget of ${budget} weeks plus ${marketing} weeks of marketing is beyond you.`, tags: [] };
  const title = kind === 'album' ? `${lead.name.split(' ')[0]} — ${sim.rng.showbiz.pick(['Night Shift', 'Paper Crowns', 'The Long Way', 'Static'])}` : kind === 'film' ? sim.rng.showbiz.pick(['The Ledger', 'Cold Harbour', 'A Small War', 'The Understudy']) : `${lead.name.split(' ')[0]} — Live`;
  const project: StudioProject = {
    id: newId(sim, 'release'),
    title,
    kind,
    lead: lead.name,
    budgetWeeks: budget,
    marketing,
    status: 'greenlit',
    readyDay: s.day + 30,
  };
  studio.projects.push(project);
  if (studio.projects.length > 12) studio.projects = studio.projects.slice(-12);
  return { ok: true, text: `${title} is greenlit. The money is committed; the result is not.`, tags: [`Budget ${budget}w`, `Marketing ${marketing}w`, `Ready in a month`] };
}

/** Monthly: releases land, tours play, royalties accrue, scandals simmer. */
export function studioMonthly(sim: Sim): string[] {
  const s = sim.state;
  const studio = studioOf(sim);
  if (!studio?.active) return [];
  const notes: string[] = [];
  for (const project of studio.projects.filter((entry) => entry.status === 'greenlit' && entry.readyDay <= s.day)) {
    const lead = studio.roster.find((entry) => entry.name === project.lead);
    const fame = lead?.fame ?? 45;
    const score = clamp(0.2 + fame / 180 + project.marketing / 90 + studio.reputation / 260 + sim.rng.showbiz.next() * 0.35, 0.05, 0.98);
    const revenue = Math.round(project.budgetWeeks * (0.35 + score * 1.9));
    project.status = 'released';
    project.result = { score, revenueWeeks: revenue, note: score > 0.75 ? 'A hit' : score > 0.5 ? 'A solid return' : 'A write-down' };
    addMoney(sim, weeksMoney(sim, revenue));
    studio.royaltiesWeeks += revenue * 0.08;
    studio.reputation = clamp(studio.reputation + (score > 0.7 ? 4 : score < 0.35 ? -4 : 1), 0, 100);
    notes.push(`${project.title}: ${project.result.note.toLowerCase()} (${revenue} weeks gross).`);
    if (project.kind === 'tour') {
      recordSession(sim, { kind: 'path', ref: 'live_arena', path: 'fame', label: `A night on ${project.title}`, archetype: 'performance', score, grade: score > 0.85 ? 'excellent' : score > 0.65 ? 'good' : score > 0.45 ? 'fair' : 'poor', played: true, completed: true });
    }
    log(sim, { kind: 'milestone', title: `${project.title} releases`, text: `${project.result.note}. Gross ${revenue} weeks.`, significance: score > 0.75 ? 5 : 3, eventId: 'studio_release' });
  }
  if (studio.royaltiesWeeks >= 1) {
    const paid = Math.floor(studio.royaltiesWeeks);
    addMoney(sim, weeksMoney(sim, paid));
    studio.royaltiesWeeks -= paid;
  }
  if (studio.scandal > 0) studio.scandal = Math.max(0, studio.scandal - 1);
  if (studio.scandal > 12 && sim.rng.showbiz.chance(0.1)) {
    notes.push('A story about the label’s behaviour runs in a broadsheet. The lawyers call it a misunderstanding.');
  }
  return notes;
}

export function collectRoyalties(sim: Sim): { ok: boolean; text: string; tags: string[] } {
  const studio = studioOf(sim);
  if (!studio?.active) return { ok: false, text: 'No label or studio.', tags: [] };
  if (studio.royaltiesWeeks < 1) return { ok: false, text: 'Nothing has accrued yet.', tags: [] };
  if (sim.rng.showbiz.chance(0.22)) {
    studio.royaltiesWeeks *= 0.5;
    studio.reputation = clamp(studio.reputation - 2, 0, 100);
    studio.scandal = clamp(studio.scandal + 4, 0, 100);
    return { ok: true, text: 'The distributor disputes the accounting. Half the money is now a legal question.', tags: ['Royalties halved', 'Dispute'] };
  }
  const weeks = Math.floor(studio.royaltiesWeeks);
  studio.royaltiesWeeks -= weeks;
  addMoney(sim, weeksMoney(sim, weeks));
  return { ok: true, text: `The royalty statement clears: ${weeks} weeks.`, tags: [`+${weeks} weeks`] };
}

export function handleStudioScandal(sim: Sim, response: 'apologise' | 'deny' | 'settle'): { ok: boolean; text: string; tags: string[] } {
  const studio = studioOf(sim);
  if (!studio?.active) return { ok: false, text: 'No label or studio.', tags: [] };
  if (response === 'settle') {
    if (!spend(sim, 1.5)) return { ok: false, text: 'The settlement costs money you do not have.', tags: [] };
    studio.scandal = Math.max(0, studio.scandal - 12);
    studio.reputation = clamp(studio.reputation - 1, 0, 100);
    return { ok: true, text: 'A confidential settlement, a statement about learning, and no admission of anything.', tags: ['Scandal −12', 'Cost 1.5 weeks'] };
  }
  if (response === 'apologise') {
    studio.scandal = Math.max(0, studio.scandal - 7);
    studio.reputation = clamp(studio.reputation - 2, 0, 100);
    return { ok: true, text: 'The apology is careful, the story is shorter, and the roster notices who was defended.', tags: ['Scandal −7'] };
  }
  studio.scandal += 6;
  studio.reputation = clamp(studio.reputation - 4, 0, 100);
  return { ok: true, text: 'The denial is robust and the story has a second week in it.', tags: ['Scandal +6'] };
}

export function studioSummary(s: GameState): { name: string; kind: string; roster: number; releases: number; reputation: number; scandal: number } | undefined {
  const studio = studioView(s);
  if (!studio) return undefined;
  return { name: studio.name, kind: studio.kind === 'label' ? 'Label' : 'Studio', roster: studio.roster.length, releases: studio.projects.filter((entry) => entry.status === 'released').length, reputation: studio.reputation, scandal: studio.scandal };
}
