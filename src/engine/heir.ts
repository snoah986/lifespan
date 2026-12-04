import { yearOfDay } from './calendar';
import { createRngSet } from './rng';
import { ageOf } from './sim';
import { emptyPaths } from '../paths/types';
import type { GameState, Npc, Player } from './state';

/** Start the next generation while keeping the family, rivals and world ledgers in the save. */
export function continueAsHeir(state: GameState, heirId: string): GameState {
  if (!state.ended) throw new Error('The current life must end before an heir can take over.');
  const heir = state.npcs[heirId];
  if (!heir || heir.relation !== 'child' || heir.deathDay !== undefined || ageOf(heir, state.day) < 18) {
    throw new Error('Choose a living adult child to continue the family story.');
  }

  const next = structuredClone(state);
  const child = structuredClone(heir) as Npc;
  const inheritance = child.inheritance ?? { currency: state.player.money.currency, units: 0n };
  const adultTrack = child.lifePath === 'academic' ? 'academics' : child.lifePath === 'football' || child.lifePath === 'mma' ? 'academy' : child.lifePath === 'music' ? 'street' : undefined;
  const player: Player = {
    id: child.id,
    firstName: child.firstName,
    surname: child.surname,
    sex: child.sex,
    pronouns: child.pronouns,
    birthDay: child.birthDay,
    attributes: child.attributes,
    health: child.health,
    happiness: child.happiness,
    stress: child.stress,
    socialClass: state.player.socialClass,
    neighbourhood: state.player.neighbourhood,
    money: inheritance,
    education: { level: 0, stage: 'finished' },
    ...(adultTrack ? { schooling: { grades: 50, conduct: 70, social: 50, dissertation: 0, internships: 0, sports: {}, clubs: {}, record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 }, qualifications: [], term: { index: 0, taken: [] }, youthTrack: adultTrack, youthTrackDay: state.day, youthMoments: [], youthDone: true } } : {}),
    retired: false,
    flags: [],
    memoryCards: [],
    peakMoney: inheritance,
    paths: emptyPaths(),
  };
  next.player = player;
  // The child is now the player. Other living and dead people remain in the world and memory ledgers.
  delete next.npcs[heirId];
  next.memoir ??= { works: [] };
  next.memoir.heirId = undefined;
  next.seed = `${state.seed}:heir:${heirId}:${yearOfDay(state.day)}`;
  next.rng = Object.fromEntries(Object.entries(createRngSet(next.seed)).map(([name, rng]) => [name, rng.getState()])) as GameState['rng'];
  next.ended = false;
  next.queue = [];
  next.scheduled = [];
  next.eventHistory = {};
  next.firedHistory = [];
  next.lifeEvents = { fired: {}, recent: [] };
  next.delayedCallbacks = [];
  next.annals = [];
  next.log = [{
    day: next.day,
    age: ageOf(player, next.day),
    kind: 'milestone',
    title: 'A new chapter',
    text: `${player.firstName} ${player.surname} takes over the family story. The family records, people and old rivals are still here.`,
    significance: 5,
  }];
  return next;
}
