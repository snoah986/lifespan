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
import { byRegion } from '../../world/countries';
import { mainOffice, roomFor, type CommitmentKind } from '../../systems/week';
import { offeredDoors } from '../../systems/careerDoors';
import type { PageDef, PageId } from './sections';

/** Where each part of the week is run from. */
export const COMMITMENT_PAGE: Record<CommitmentKind, PageId> = {
  school: 'school', club: 'clubs', band: 'clubs', team: 'clubs', earning: 'school', football: 'football', sport: 'sport', football_post: 'football', course: 'school',
  job: 'career', military: 'service', intelligence: 'service', law: 'law', founder: 'business', studio: 'studio',
  politics: 'politics', fame: 'fame', crime: 'crime', royalty: 'crown', business: 'business', hustle: 'today', pastime: 'health',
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
  const serving = Boolean(s.player.paths.military.active || s.player.paths.intelligence.active);
  add(!serving && !joinBlocker(sim, 'military'), 'military', { page: 'service', label: 'Join the armed forces', what: 'A uniform, a posting and a pension. It replaces your job.' }, 'job');
  add(age >= 18 && !currentOffice(s) && !s.politics?.campaign && !s.politics?.regime, 'politics', { page: 'politics', label: 'Stand for office', what: 'A council seat is open to anyone who will knock on the doors.' });
  add(age >= 18 && s.player.job?.careerId !== 'lawyer' && !s.law?.active && !s.law?.disbarred && !s.player.flags.includes('disbarred'), 'law', { page: 'law', label: 'Go into law', what: 'Years of training, an exam, and then other people’s troubles.' });
  add(age >= 18 && !s.venture?.active, 'founder', { page: 'business', label: 'Found a start-up', what: 'A name, a product and about two weeks’ pay to incorporate.' });
  add(age >= 18 && !s.studio?.active, 'studio', { page: 'studio', label: 'Open a label or a studio', what: 'Eight weeks’ pay buys two rooms, a telephone and somebody else’s talent.' });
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

  const sport = s.sport && s.sport.sportId !== 'football' ? s.sport : undefined;
  if (kinds.has('sport')) pages.push({ id: 'sport', label: 'Sport' });
  else if (sport || (age >= 8 && age <= 35)) more.push({ id: 'sport', label: 'Other sports', hint: sport ? 'Your sporting record.' : 'Boxing, rugby, athletics and more.' });

  const careerOpen = !later.includes('career');
  if (kinds.has('job') && p.job) pages.push({ id: 'career', label: careerById(p.job.careerId)?.titles[p.job.level] ?? 'Your job' });
  else if (careerOpen && age >= 16) more.push({ id: 'career', label: 'Work record', hint: 'Every job you have had.' });

  const oldEnough = age >= 16;
  if (kinds.has('military')) pages.push({ id: 'service', label: 'In uniform' });
  else if (kinds.has('intelligence')) pages.push({ id: 'service', label: 'The service' });
  else if (oldEnough) more.push({ id: 'service', label: 'Armed forces', hint: 'Join up, or read your service record.' });

  for (const item of game.week().items) {
    if (!LINKED.includes(item.kind)) continue;
    const id = COMMITMENT_PAGE[item.kind];
    if (pages.some((x) => x.id === id)) continue;
    // A paid seat is the main job, so it comes straight after Today.
    if (item.kind === 'politics' && mainOffice(s)) pages.splice(1, 0, { id, label: item.label });
    else pages.push({ id, label: item.label });
  }
  const offers = offeredDoors(game.sim).length;
  if ((careerOpen && age >= 13 && !p.retired) || offers) pages.push({ id: 'market', label: offers ? `Job market (${offers})` : 'Job market' });
  return { pages, more };
}
