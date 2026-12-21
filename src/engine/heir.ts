import { yearOfDay } from './calendar';
import { createRngSet } from './rng';
import { ageOf } from './sim';
import { add, sub, zero, type Money } from './money';
import { emptyPaths } from '../paths/types';
import { MAX_SEALED_ANCESTORS, buildSealedFolder, sealedAncestorsOf } from '../systems/ancestorFolder';
import type { GameState, Npc, Player } from './state';

/** What already sits in the family's name and should not also be handed over as cash. */
function keptAssetValue(state: GameState, inheritance: Money): Money {
  const assets = state.player.assets;
  const home = assets ? assets.housing.homeValue.units - assets.housing.mortgageBalance.units : 0n;
  const car = assets ? (assets.vehicle?.value.units ?? 0n) - (assets.vehicle?.loanBalance.units ?? 0n) : 0n;
  const property = (state.property?.owned ?? []).reduce((total, owned) => total + owned.value.units - owned.mortgage.units, 0n);
  return add(
    assets ? add(add(assets.savings, assets.indexFund), assets.pensionPot) : zero(inheritance.currency),
    add(
      add({ currency: inheritance.currency, units: home > 0n ? home : 0n }, { currency: inheritance.currency, units: car > 0n ? car : 0n }),
      { currency: inheritance.currency, units: property > 0n ? property : 0n },
    ),
  );
}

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
  const kept = keptAssetValue(state, inheritance);
  const cashAfterKeptAssets = sub(inheritance, kept);
  const money = cashAfterKeptAssets.units > 0n ? cashAfterKeptAssets : zero(inheritance.currency);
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
    money,
    education: { level: 0, stage: 'finished' },
    ...(adultTrack ? { schooling: { grades: 50, conduct: 70, social: 50, dissertation: 0, internships: 0, sports: {}, clubs: {}, record: { detentions: 0, suspensions: 0, truancies: 0, expulsions: 0 }, qualifications: [], term: { index: 0, taken: [] }, youthTrack: adultTrack, youthTrackDay: state.day, youthMoments: [], youthDone: true } } : {}),
    retired: false,
    flags: [],
    memoryCards: [],
    peakMoney: money,
    paths: emptyPaths(),
    // The house, savings and pension stay in the family; only the parent's personal record is wiped.
    ...(state.player.assets ? { assets: structuredClone(state.player.assets) } : {}),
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
  next.recentLifeEventIds = [...(state.recentLifeEventIds ?? state.lifeEvents?.recent ?? [])].slice(-48);
  next.delayedCallbacks = [];
  next.annals = [];
  // Keep the dead ancestor's Chronicle as a sealed, read-only folder for the new life's Desk (A-M2-08).
  const existingFolder = sealedAncestorsOf(state).find((entry) => entry.id === state.player.id);
  const sealedFolder = existingFolder ?? buildSealedFolder(state);
  next.sealedAncestors = [...sealedAncestorsOf(state).filter((entry) => entry.id !== sealedFolder.id), sealedFolder].slice(-MAX_SEALED_ANCESTORS);
  next.log = [{
    day: next.day,
    age: ageOf(player, next.day),
    kind: 'milestone',
    title: 'A new chapter',
    text: `${player.firstName} ${player.surname} takes over the family story. The house, savings and old rivals stay in the family; their share of the estate is already counted in what they hold.`,
    significance: 5,
  }];
  return next;
}
