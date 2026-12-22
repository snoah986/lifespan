/**
 * After playing: one more year or stop, then what a life in football turns into. Coaching leads to management
 * (footballManager.ts); punditry hands over to the fame path; business hands over to the business pages.
 *
 * Pure.
 */
import { log, systemCard } from '../engine/events';
import { clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, FootballLife } from '../engine/state';
import { joinFameLane } from '../paths/fame';
import { leaveFootball, push } from './football';
import { startCoaching } from './footballManager';

/** `choice` true: still under contract, and allowed another season. Otherwise the playing days are done. */
export function retireCard(sim: Sim, f: FootballLife, choice = false): Card {
  if (choice) {
    return systemCard(sim, 'football_retire', {
      title: `${playerAge(sim)}, and still in the boots`,
      body: `The young ones at ${f.club} have started calling you by your surname. The stairs have started calling you something else.`,
      category: 'career',
      interrupt: 'people',
      significance: 3,
      choices: [
        { id: 'one_more', label: 'One more season', hint: 'As long as the contract and the knees agree.', tags: ['Keep playing', '+Injury risk'] },
        { id: 'stop', label: 'Stop while they still clap', hint: `${f.apps} games, ${f.goals} goals. It is a decent number to stop on.`, tags: ['Football ends', 'What next'] },
      ],
    });
  }
  return systemCard(sim, 'football_after', {
    title: 'What do footballers do on a Saturday?',
    body: `${f.apps} games, ${f.goals} goals, and the rest of your life to fill.`,
    category: 'career',
    interrupt: 'people',
    significance: 4,
    choices: [
      { id: 'coaching', label: 'Coach', hint: 'The under-18s, on a coach’s wage, and see if a manager’s chair comes free.', tags: ['Coach’s wage', 'Way into management'] },
      { id: 'punditry', label: 'Talk about it for a living', hint: 'A chair, a shirt with no tie, an opinion. It runs on your public name.', tags: ['Fame page', '+Public life'] },
      { id: 'business', label: 'Put the money to work', hint: 'Half the high street is owned by former full-backs. Openings has the rest.', tags: ['Business pages', 'Your own money'] },
      { id: 'none', label: 'None of it', hint: 'Go home. Learn the names of the neighbours.', tags: ['Free time', '-Stress'] },
    ],
  });
}

export function resolveAfter(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const s = sim.state;
  const f = s.player.football;
  if (!f) return { text: '', cards: [] };
  if (card.eventId === 'football_retire') {
    if (choiceId === 'one_more' || f.stopped) {
      push(f, 'One more season');
      return { text: 'One more. You say it to your knees, mostly.', cards: [] };
    }
    const text = leaveFootball(sim, `Retired at ${playerAge(sim)}.`) ?? '';
    return { text, cards: [retireCard(sim, f)] };
  }
  const route = (['coaching', 'punditry', 'business'] as const).find((r) => r === choiceId) ?? 'none';
  f.after = { route, since: s.day };
  if (f.me) f.me.afterRoute = route;
  log(sim, { kind: 'milestone', title: 'After football', text: { coaching: 'Stayed in the game as a coach.', punditry: 'Moved from the pitch to the sofa beside it.', business: 'Put the playing money to work.', none: 'Walked away from the game, and stayed away.' }[route], significance: 3, eventId: 'football_after' });
  switch (route) {
    case 'coaching':
      return { text: startCoaching(sim), cards: [] };
    case 'punditry': {
      joinFameLane(sim, 'sports', 'Swapped the pitch for the studio.');
      const fame = s.player.paths.fame;
      fame.reputation = clamp((fame.reputation ?? 50) + 5, 0, 100);
      return { text: 'You are good at being annoyed by defending. The work lives on the Fame page now, and it lasts as long as your name does.', cards: [] };
    }
    case 'business':
      return { text: 'A man at the bank calls you by your first name. Openings and Business have what is for sale; the money is your own.', cards: [] };
    default:
      s.player.stress = clamp(s.player.stress - 12, 0, 100);
      return { text: 'Saturday comes. You mow the lawn. It is all right, actually.', cards: [] };
  }
}
