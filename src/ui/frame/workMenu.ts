/**
 * The Work & school menu grows with the life (owner decision, Dec 2026): it lists what the player is doing now, not
 * everything that exists. Pages that are open but not part of this life yet stay one step away, under Today.
 * Pure: reads the simulation, no DOM.
 */
import { careerById } from '../../data/careers';
import { playerAge } from '../../engine/sim';
import type { Game } from '../../engine/game';
import { entryBlocked } from '../../notable/engine';
import { NOTABLE_CAREERS } from '../../notable/careers';
import { NOTABLE_CAREER_IDS, type NotableCareerId } from '../../notable/types';
import { militaryRules } from '../../systems/military';
import { byRegion } from '../../world/countries';
import type { CommitmentKind } from '../../systems/week';
import type { PageDef, PageId } from './sections';

/** Where each part of the week is run from. */
export const COMMITMENT_PAGE: Record<CommitmentKind, PageId> = {
  school: 'school', club: 'clubs', band: 'clubs', team: 'clubs', earning: 'school', football: 'football', course: 'school',
  job: 'career', military: 'service', intelligence: 'spy', law: 'law', founder: 'founder', studio: 'fame', finance: 'finance',
  politics: 'politics', fame: 'fame', crime: 'crime', royalty: 'crown', business: 'business',
};

/** Careers whose page lives in another section get a link here while they are what you do. */
const LINKED: readonly CommitmentKind[] = ['law', 'founder', 'studio', 'finance', 'politics', 'fame', 'crime', 'business'];

const DOOR_LABEL: Record<NotableCareerId, string> = {
  service: 'Join the armed forces or intelligence', footballer: 'Try for the pro game', politician: 'Enter politics', lawyer: 'Go into law',
  founder: 'Pitch a start-up', finance: 'Enter the markets', studio: 'Go into music or film', royalty: 'Step into royal life', syndicate: 'Build an underworld crew',
};

export interface Door {
  id: NotableCareerId;
  label: string;
  what: string;
  /** Set when the only thing in the way is time. */
  noRoom?: string;
}

/** Big careers the player could try for today. Ones closed for any reason but a full week are not shown. */
export function openDoors(game: Game): Door[] {
  if (playerAge(game.sim) < 16) return [];
  const out: Door[] = [];
  for (const id of NOTABLE_CAREER_IDS) {
    // Football is reached by playing it, on the Football page.
    if (id === 'footballer') continue;
    const reason = entryBlocked(game.sim, id);
    const noRoom = reason?.startsWith('No room') ? reason : undefined;
    if (reason && !noRoom) continue;
    out.push({ id, label: DOOR_LABEL[id], what: NOTABLE_CAREERS[id].blurb, ...(noRoom ? { noRoom } : {}) });
  }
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

  if (kinds.has('football')) pages.push({ id: 'football', label: 'Football' });
  else if (age >= 5 && (age <= 25 || p.football)) more.push({ id: 'football', label: 'Football', hint: p.football ? 'Your playing record.' : 'Join a local club.' });

  const careerOpen = !later.includes('career');
  if (kinds.has('job') && p.job) pages.push({ id: 'career', label: careerById(p.job.careerId)?.titles[p.job.level] ?? 'Your job' });
  else if (careerOpen && age >= 16) more.push({ id: 'career', label: 'Work record', hint: 'Past jobs, reputation and what an interview asks about.' });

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
