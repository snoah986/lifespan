/**
 * The Work & school menu grows with the life (owner decision, Dec 2026): it lists what the player is doing now, not
 * everything that exists. Pages that are open but not part of this life yet stay one step away, under Today.
 * Pure: reads the simulation, no DOM.
 */
import { careerById } from '../../data/careers';
import { playerAge } from '../../engine/sim';
import type { Game } from '../../engine/game';
import { joinBlocker } from '../../paths/effects';
import { currentOffice } from '../../paths/politics';
import { militaryRules } from '../../systems/military';
import { byRegion } from '../../world/countries';
import { roomFor, type CommitmentKind } from '../../systems/week';
import { footballIsLiving } from '../../systems/footballPay';
import type { PageDef, PageId } from './sections';

/** Where each part of the week is run from. */
export const COMMITMENT_PAGE: Record<CommitmentKind, PageId> = {
  school: 'school', club: 'clubs', band: 'clubs', team: 'clubs', earning: 'school', football: 'football', football_post: 'football', course: 'school',
  job: 'career', military: 'service', intelligence: 'spy', law: 'law', founder: 'business', studio: 'studio',
  politics: 'politics', fame: 'fame', crime: 'crime', royalty: 'crown', business: 'business',
};

/** Careers whose page lives in another section get a link here while they are what you do. */
const LINKED: readonly CommitmentKind[] = ['law', 'founder', 'studio', 'politics', 'fame', 'crime', 'business'];

export interface Door {
  /** The page where it is really done. */
  page: PageId;
  label: string;
  what: string;
  /** Set when the only thing in the way is time. */
  noRoom?: string;
}

/** Big things the player could start today, each opening the page where it happens. Closed ones are not shown. */
export function openDoors(game: Game): Door[] {
  const s = game.state;
  const sim = game.sim;
  const age = playerAge(sim);
  const out: Door[] = [];
  const add = (open: boolean, kind: Exclude<CommitmentKind, 'school'>, door: Door, replaces?: CommitmentKind) => {
    if (!open) return;
    const noRoom = roomFor(sim, kind, { replaces });
    out.push(noRoom ? { ...door, noRoom } : door);
  };
  if (s.player.retired) return out;
  const serving = Boolean(s.service?.active || s.player.paths.military.active || s.player.paths.intelligence.active);
  add(!serving && !joinBlocker(sim, 'military'), 'military', { page: 'service', label: 'Join the armed forces', what: 'A uniform, a posting and a pension. It replaces your job.' }, 'job');
  add(age >= 18 && !currentOffice(s) && !s.politics?.campaign && !s.politics?.regime, 'politics', { page: 'politics', label: 'Stand for office', what: 'A council seat is open to anyone who will knock on the doors.' });
  add(age >= 18 && !s.law?.active && !s.law?.disbarred && !s.player.flags.includes('disbarred'), 'law', { page: 'law', label: 'Go into law', what: 'Start at the bottom of a set of chambers, with somebody else’s cases.' }, s.player.job?.careerId === 'lawyer' ? 'job' : undefined);
  add(age >= 18 && !s.venture?.active, 'founder', { page: 'business', label: 'Found a start-up', what: 'A name, a product and about two weeks’ pay to incorporate.' });
  add(age >= 18 && !s.studio?.active, 'studio', { page: 'studio', label: 'Open a label or a studio', what: 'Eight weeks’ pay buys a lease, a lawyer and a first slate.' });
  add(!joinBlocker(sim, 'fame'), 'fame', { page: 'fame', label: 'Get yourself noticed', what: 'Music, acting, or whatever people will watch this year.' });
  return out;
}

export interface WorkMenu {
  /** In the left menu, in order. */
  pages: PageDef[];
  /** Open to the player but not in the menu: listed on Today. */
  more: (PageDef & { hint: string })[];
}

export function workMenu(game: Game, later: readonly string[] = []): WorkMenu {
  const s = game.state;
  const p = s.player;
  const age = playerAge(game.sim);
  const kinds = new Set(game.week().items.map((c) => c.kind));
  const stage = p.education.stage;
  const studying = stage !== 'none' && stage !== 'finished';
  const pages: PageDef[] = [{ id: 'today', label: 'Today' }];
  const more: WorkMenu['more'] = [];

  if (studying) {
    pages.push({ id: 'school', label: stage === 'university' ? 'University' : stage === 'sixth_form' ? byRegion(s.region, { uk: 'Sixth form', us: 'High school', de: 'Oberstufe' }) : 'School' });
    pages.push({ id: 'clubs', label: 'Clubs' });
  } else if (kinds.has('course')) pages.push({ id: 'school', label: 'Night course' });
  else if (stage === 'finished') more.push({ id: 'school', label: 'Learning', hint: age >= 18 ? 'Your school record, and courses for adults.' : 'Your school record.' });

  if (kinds.has('football') || kinds.has('football_post')) pages.push({ id: 'football', label: 'Football' });
  else if (age >= 5 && (age <= 25 || p.football)) more.push({ id: 'football', label: 'Football', hint: p.football ? 'Your playing record.' : 'Join a local club.' });

  const careerOpen = !later.includes('career');
  if (kinds.has('job') && p.job) pages.push({ id: 'career', label: careerById(p.job.careerId)?.titles[p.job.level] ?? 'Your job' });
  else if (careerOpen && age >= 16 && !footballIsLiving(s)) more.push({ id: 'career', label: 'Work record', hint: 'Past jobs, reputation and what an interview asks about.' });

  const oldEnough = age >= militaryRules(game.sim).minAge;
  if (kinds.has('military')) pages.push({ id: 'service', label: 'In uniform' });
  else if (kinds.has('intelligence')) pages.push({ id: 'service', label: 'The service' });
  else if (oldEnough) more.push({ id: 'service', label: 'Armed forces', hint: 'Join up, or read your service record.' });
  if (kinds.has('intelligence')) pages.push({ id: 'spy', label: 'The station' });

  for (const item of game.week().items) {
    if (!LINKED.includes(item.kind)) continue;
    const id = COMMITMENT_PAGE[item.kind];
    if (!pages.some((x) => x.id === id)) pages.push({ id, label: item.label });
  }
  if (careerOpen && age >= 13 && !p.retired) pages.push({ id: 'market', label: 'Job market' });
  const doors = openDoors(game).filter((d) => !d.noRoom).length;
  if (doors > 0) pages.push({ id: 'doors', label: `Doors (${doors})` });
  return { pages, more };
}
