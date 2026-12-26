import { inheritEchoes } from '../systems/echoes/coldCases';
import { inheritRule } from '../systems/lawmaking';
import { yearOfDay } from './calendar';
import { inheritOrdinary } from '../systems/ordinary/heir';
import { inheritKin } from '../npc/heredity';
import { createRngSet } from './rng';
import { ageOf } from './sim';
import { add, zero, type Money } from './money';
import { emptyPaths } from '../paths/types';
import { settleFamilyHandover } from '../systems/family';
import { handOverCourt } from '../systems/court';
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

/**
 * Family labels are relative to the player, so they shift when the heir takes over: the late parent's spouse becomes a
 * parent, other children become siblings, and only the heir's own children become `child`. Anyone further out
 * (aunts, uncles, nieces, nephews) stays in the family without a direct label.
 */
function relabelFamily(next: GameState, heirId: string): void {
  const parentOf = new Map(next.legacy.map((member) => [member.id, member.parentId]));
  const recordOf = new Map(next.legacy.map((member) => [member.id, member]));
  const label = (npc: Npc): Npc['relation'] => {
    if (npc.bond === 'spouse' || npc.bond === 'partner') return npc.sex === 'female' ? 'mother' : 'father';
    switch (npc.relation) {
      case 'mother': case 'father': return 'grandparent';
      case 'child': return 'sibling';
      case 'grandchild': case 'great_grandchild': case 'descendant': {
        let steps = 1;
        let parent = parentOf.get(npc.id);
        while (parent !== undefined && parent !== heirId && steps < 12) {
          parent = parentOf.get(parent);
          steps += 1;
        }
        if (parent !== heirId) return undefined;
        return steps === 1 ? 'child' : steps === 2 ? 'grandchild' : steps === 3 ? 'great_grandchild' : 'descendant';
      }
      default: return undefined;
    }
  };
  for (const npc of Object.values(next.npcs)) {
    const partner = npc.bond === 'spouse' || npc.bond === 'partner';
    if (!npc.relation && !partner) continue;
    npc.relation = label(npc);
    npc.bond = 'family';
    const record = recordOf.get(npc.id);
    if (record && npc.relation === 'child') record.relation = 'child';
  }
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
  handOverCourt(next, heirId);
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
    ...(child.parentIds ? { parentIds: child.parentIds } : {}),
    ...(child.loves ? { loves: child.loves } : {}),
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
  inheritRule(next, heirId);
  // A parent's love life does not pass to their child.
  delete next.partner;
  delete next.dateApp;
  delete next.sport;
  delete next.sportMarket;
  delete next.kept;
  delete next.teenLove;
  // Their own book, and their own offers.
  delete next.chapters;
  delete next.doors;
  delete next.paced;
  delete next.uniform;
  delete next.workLife;
  // Their claims, debts and tattoos go with them. What they never told anybody stays in the house, to be found.
  if (next.ordinary) next.ordinary = inheritOrdinary(state, heirId);
  // Old cases: what was open closed with them. What was never found out can still be asked about.
  next.echoes = inheritEchoes(state);
  // The genes they were born with, and what was said about them at home.
  next.kin = inheritKin(state, heirId);
  // The child is now the player. Other living and dead people remain in the world and memory ledgers.
  delete next.npcs[heirId];
  // Their share of the family companies is now the player's own; brothers and sisters keep theirs.
  for (const company of next.business?.companies ?? []) {
    const share = company.outsideOwners?.find((owner) => owner.npcId === heirId);
    if (!share) continue;
    company.outsideOwners = company.outsideOwners!.filter((owner) => owner !== share);
    company.equityPct = Math.min(100, company.equityPct + share.equityPct);
    company.playerManaged = true;
    delete company.ownerNpcId;
  }
  relabelFamily(next, heirId);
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
  // Fame, accounts, deals and the phone were the parent's own.
  for (const key of ['fameLayer', 'publicLife', 'social', 'press', 'phone', 'shop', 'inventory'] as const) delete next[key];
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
