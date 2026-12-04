/**
 * Snappy youth tracks: one defining choice at school and two high-impact moments, then adult life starts. No term-by-term
 * grind — the track sets a direction, the moments decide what kind of person leaves school, and the launch hands over.
 */
import { log } from '../engine/events';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import { formatMoney, multiply } from '../engine/money';
import { paths } from '../paths/paths';
import type { AttributeId } from '../engine/attributes';

export type YouthTrackId = 'academics' | 'academy' | 'street' | 'trades';

export interface YouthTrackDef {
  id: YouthTrackId;
  label: string;
  hint: string;
  raises: AttributeId[];
  launch: string;
}

export const YOUTH_TRACKS: Record<YouthTrackId, YouthTrackDef> = {
  academics: {
    id: 'academics',
    label: 'Academics',
    hint: 'Books, exams and a route to university. Boring on a Friday, decisive at 30.',
    raises: ['intelligence', 'memory'],
    launch: 'A place at university and a habit of finishing things.',
  },
  academy: {
    id: 'academy',
    label: 'Football / MMA academy',
    hint: 'Training before school and a coach who does not praise effort, only improvement.',
    raises: ['fitness', 'coordination'],
    launch: 'A trial, a medical and a career that lives or dies by your body.',
  },
  street: {
    id: 'street',
    label: 'Street / music hustle',
    hint: 'Sell, perform, promote. The education is real; the timetable is not.',
    raises: ['charisma', 'creativity'],
    launch: 'A phone full of contacts and a name people have heard once.',
  },
  trades: {
    id: 'trades',
    label: 'Trades / property',
    hint: 'Tools, a van and the arithmetic of rent. Nobody claps; everybody needs a plumber.',
    raises: ['coordination', 'analytical'],
    launch: 'A trade, a deposit and an eye for a cheap house.',
  },
};

/** pick → first moment → second moment → done. */
export function youthStage(sim: Sim): 'pick' | 'moment1' | 'moment2' | 'done' {
  const s = sim.state;
  const age = playerAge(sim);
  const life = s.player.schooling;
  if (!life?.youthTrack) return age >= 12 && age <= 17 ? 'pick' : 'done';
  const moments = life.youthMoments ?? [];
  if (age >= 18 || life.youthDone) return 'done';
  if (age >= 17 && !moments.includes('m2')) return 'moment2';
  if (age >= 15 && !moments.includes('m1')) return 'moment1';
  return 'done';
}

export function chooseYouthTrack(sim: Sim, id: YouthTrackId): string {
  const s = sim.state;
  const age = playerAge(sim);
  const life = (s.player.schooling ??= {
    grades: 50, conduct: 70, social: 50, dissertation: 0, internships: 0, sports: {}, clubs: {},
    record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 }, qualifications: [], term: { index: 0, taken: [] },
  });
  if (age < 12 || age > 17) return 'That decision belonged to a younger version of you.';
  if (life.youthTrack) return 'You already picked a direction.';
  const track = YOUTH_TRACKS[id];
  life.youthTrack = id;
  life.youthTrackDay = s.day;
  life.youthMoments = [];
  for (const attribute of track.raises) s.player.attributes[attribute] = clamp(s.player.attributes[attribute] + 1, 1, 20);
  s.player.flags.push(`youth_${id}`);
  if (id === 'academy') {
    life.sports ??= {};
    life.sports.football = { level: Math.max(1, life.sports.football?.level ?? 0), seasons: life.sports.football?.seasons ?? 0 };
  }
  log(sim, { kind: 'milestone', title: `Chose ${track.label}`, text: `${track.hint} The rest of school now has a shape.`, significance: 3, eventId: `youth_track_${id}` });
  return `${track.label}: ${track.hint} Two moments will decide how it ends.`;
}

export function youthMomentOptions(sim: Sim): { id: 'push' | 'balance' | 'hustle'; label: string; hint: string }[] {
  const life = sim.state.player.schooling;
  const track = life?.youthTrack ? YOUTH_TRACKS[life.youthTrack] : undefined;
  return [
    { id: 'push', label: 'Go all in', hint: `Double down on ${track?.label.toLowerCase() ?? 'the track'}. The best version of you, and very little else.` },
    { id: 'balance', label: 'Keep a life', hint: 'Train or study, but keep friends, sleep and a Saturday. Nobody burns out.' },
    { id: 'hustle', label: 'Make it pay', hint: 'Turn the track into money now. Contacts, cash and a shortcut with sharp edges.' },
  ];
}

/** Resolve the current defining moment (only one per stage). */
export function takeYouthMoment(sim: Sim, option: 'push' | 'balance' | 'hustle'): string {
  const stage = youthStage(sim);
  if (stage !== 'moment1' && stage !== 'moment2') return 'No defining moment is waiting right now.';
  const s = sim.state;
  const life = s.player.schooling!;
  const track = YOUTH_TRACKS[life.youthTrack!];
  const key = stage === 'moment1' ? 'm1' : 'm2';
  life.youthMoments = [...(life.youthMoments ?? []), key];
  let text: string;
  if (option === 'push') {
    for (const attribute of track.raises) s.player.attributes[attribute] = clamp(s.player.attributes[attribute] + 1, 1, 20);
    s.player.stress = clamp(s.player.stress + 8, 0, 100);
    life.grades = clamp(life.grades + 4, 0, 100);
    text = stage === 'moment1'
      ? `You choose the track over everything else. ${track.raises.join(' and ')} improve; your weekends disappear.`
      : `The final year is the track and nothing but. You leave school better at it than almost anyone, and tired in a way sleep does not fix.`;
  } else if (option === 'balance') {
    s.player.stress = clamp(s.player.stress - 8, 0, 100);
    s.player.happiness = clamp(s.player.happiness + 6, 0, 100);
    life.social = clamp(life.social + 6, 0, 100);
    text = stage === 'moment1'
      ? 'You keep the track and the friends. Nobody is the best in the room; everybody is still speaking to you.'
      : 'You finish school with a direction, a group chat that survives it and no burnout. The long game, chosen early.';
  } else {
    const weekly = sim.economy.convert(sim.economy.averageWeeklyEarnings(s.country, s.day), sim.state.player.money.currency, s.day);
    const cash = multiply(weekly, track.id === 'street' ? 2 : 1);
    addMoney(sim, cash);
    s.player.stress = clamp(s.player.stress + 4, 0, 100);
    if (track.id === 'street') {
      paths(sim).crime.heat = clamp(paths(sim).crime.heat + 4, 0, 100);
      s.player.flags.push('street_contacts');
    }
    if (track.id === 'academy') s.player.flags.push('scouted_early');
    text = stage === 'moment1'
      ? `You turn the track into a payday early: ${formatMoney(cash, { date: s.day })}, and a contact who expects to hear from you again.`
      : 'You leave school with cash, a contact list and no certificate worth framing. It is a start, not a safety net.';
  }
  s.player.stress = clamp(s.player.stress, 0, 100);
  log(sim, { kind: 'milestone', title: `Youth moment: ${option}`, text, significance: 3, eventId: `youth_${key}_${option}` });
  return text;
}

/** Called on the 18th birthday: close the youth chapter and hand over the launch. */
export function finishYouth(sim: Sim): void {
  const life = sim.state.player.schooling;
  if (!life?.youthTrack || life.youthDone || playerAge(sim) < 18) return;
  life.youthDone = true;
  const track = YOUTH_TRACKS[life.youthTrack];
  if (!life.nextStep) {
    life.nextStep = life.youthTrack === 'academics' ? 'university' : life.youthTrack === 'academy' ? 'sports' : life.youthTrack === 'street' ? 'music' : 'trade';
  }
  sim.state.player.flags.push('youth_launch');
  log(sim, { kind: 'milestone', title: 'School is over', text: `${track.launch} Adulthood starts now, with the track already chosen.`, significance: 3, eventId: 'youth_launch' });
}

export function youthSummary(sim: Sim): string {
  const life = sim.state.player.schooling;
  if (!life?.youthTrack) return 'No track picked yet.';
  const track = YOUTH_TRACKS[life.youthTrack];
  return `${track.label} · ${(life.youthMoments ?? []).length}/2 defining moments · ${life.youthDone ? 'launched' : 'in school'}`;
}
