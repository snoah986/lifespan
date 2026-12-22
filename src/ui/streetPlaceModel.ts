/** Tappable street places (B-S-05): 6–10 doors on the street that open the matching screen. */
import type { Game } from '../engine/game';
import { footballIsLiving } from '../systems/footballPay';
import type { PageId } from './frame/sections';

export interface StreetPlace {
  id: string;
  label: string;
  hint: string;
  page: PageId;
}

export function streetPlaces(game: Game): StreetPlace[] {
  const s = game.state;
  const p = s.player;
  const out: StreetPlace[] = [];
  out.push({ id: 'home', label: 'Home', hint: 'Your street and your front door', page: 'property' });
  out.push({ id: 'mirror', label: 'Hall mirror', hint: 'How you are and how you live', page: 'you' });
  if (game.age >= 5 && game.age <= 25 && p.education.stage !== 'finished' && p.education.stage !== 'none') {
    out.push({ id: 'school', label: 'School', hint: 'Lessons, clubs and the report card', page: 'school' });
  } else {
    if (footballIsLiving(s)) out.push({ id: 'work', label: 'The ground', hint: 'Where you work: matches, training and your contract', page: 'football' });
    else out.push({ id: 'work', label: p.job ? 'Work' : 'Job centre', hint: p.job ? 'Your job and the way up' : 'What is hiring and what it pays', page: 'career' });
  }
  out.push({ id: 'park', label: 'Park', hint: 'Fresh air, fitness and a quiet mind', page: 'health' });
  out.push({ id: 'corner-shop', label: 'Corner shop', hint: 'Money in hand and what it buys', page: 'desk' });
  if (p.football && !footballIsLiving(s)) out.push({ id: 'club', label: 'Football club', hint: 'Training, form and the next match', page: 'football' });
  out.push({ id: 'library', label: 'Library', hint: 'Plain-words help and the glossary', page: 'help' });
  if (!s.player.paths.crime.prison && game.age >= 16) out.push({ id: 'pub', label: 'Pub', hint: 'Nights out and people in the trade', page: 'fame' });
  out.push({ id: 'map', label: 'Street map', hint: 'The whole city around you', page: 'map' });
  out.push({ id: 'people', label: 'Neighbours', hint: 'Family and the people in your circle', page: 'people' });
  return out.slice(0, 9);
}
