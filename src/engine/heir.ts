import { yearOfDay } from './calendar';
import { createRngSet } from './rng';
import { ageOf } from './sim';
import { add, zero, type Money } from './money';
import { emptyPaths } from '../paths/types';
import { settleFamilyHandover } from '../systems/family';
import { recordAncestorHandover } from './ancestry';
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
  // Wealth, debts, grudges, favours, the family name's standing and the neighbourhood pass down here (A-M2-04).
  const cashAfterKeptAssets = { currency: inheritance.currency, units: inheritance.units - kept.units };
  const legacy = settleFamilyHandover(state, child, cashAfterKeptAssets, kept);
  const money = legacy.money;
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
    flags: legacy.flags,
    ...(legacy.reputationTags.length ? { reputationTags: legacy.reputationTags } : {}),
    memoryCards: [],
    peakMoney: money,
    paths: emptyPaths(),
    // The house, savings and pension stay in the family; only the parent's personal record is wiped.
    ...(state.player.assets ? { assets: structuredClone(state.player.assets) } : {}),
  };
  next.player = player;
  next.family = legacy.family;
  // The child is now the player. Other living and dead people remain in the world and memory ledgers.
  delete next.npcs[heirId];
  let record = next.legacy.find((member) => member.id === child.id);
  if (!record) {
    const parentRecord = next.legacy.find((member) => member.id === state.player.id);
    record = { id: child.id, name: `${child.firstName} ${child.surname}`, relation: 'child', generation: (parentRecord?.generation ?? 0) + 1, birthDay: child.birthDay, parentId: state.player.id };
    next.legacy.push(record);
  }
  record.familyStanding = legacy.family.reputation;
  record.familyTags = legacy.family.tags;
  record.familyDebt = legacy.family.debt;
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
  // Keep the ancestor's key events and causes so the new life's Chronicle links back to them (A-M2-07).
  const ancestry = recordAncestorHandover(state);
  next.ancestors = ancestry.ancestors;
  // Keep the dead ancestor's Chronicle as a sealed, read-only folder for the new life's Desk (A-M2-08).
  const existingFolder = sealedAncestorsOf(state).find((entry) => entry.id === state.player.id);
  const sealedFolder = existingFolder ?? buildSealedFolder(state);
  next.sealedAncestors = [...sealedAncestorsOf(state).filter((entry) => entry.id !== sealedFolder.id), sealedFolder].slice(-MAX_SEALED_ANCESTORS);
  next.log = [{
    day: next.day,
    age: ageOf(player, next.day),
    kind: 'milestone',
    title: 'A new chapter',
    text: `${player.firstName} ${player.surname} takes over the family story. The house, savings and old rivals stay in the family; their share of the estate is already counted in what they hold.${legacy.family.debt.units > 0n ? ' The debts that outlived the estate come with the name.' : ''}`,
    significance: 5,
    ...(ancestry.causeIds.length ? { causes: ancestry.causeIds } : {}),
  }];
  return next;
}
