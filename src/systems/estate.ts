/**
 * Will and estate: a signed will names beneficiaries and their shares; the estate is cash plus housing equity plus the
 * property portfolio. A shortfall does not vanish: it passes to the next generation as family debt (systems/family.ts).
 * Children carry their coached attributes and path into the legacy record, so the heir starts where the parenting left off.
 */
import { add, formatMoney, type Money } from '../engine/money';
import { addCorrespondence } from '../engine/desk';
import { isAlive, netWorth, playerAge, type Sim } from '../engine/sim';
import { portfolioNetWorth } from '../world/property';
import { isOwnCompany } from '../world/companyWorth';
import { keptEquity, recordFamilyDebt } from './family';
import { passHeirlooms, playerHeirlooms } from './heirlooms';
import { inheritBusinessOwnership } from '../world/business';


export const CHARITY_ID = 'charity';

export interface BeneficiaryOption {
  id: string;
  name: string;
  relation: string;
  amountHint?: string;
}

export interface WillPreviewRow {
  id: string;
  name: string;
  share: number;
  amount: Money;
}

export interface WillPreview {
  signed: boolean;
  signedDay?: number;
  estate: Money;
  rows: WillPreviewRow[];
  /** Named heirlooms and who each is left to (A-M2-05). */
  heirlooms?: { id: string; name: string; toId?: string; toName?: string }[];
  problem?: string;
}

/** One household total: cash, home, car, savings, funds and pension plus the investment portfolio. */
export function householdNetWorth(sim: Sim): Money {
  const base = netWorth(sim.state.player);
  const portfolio = portfolioNetWorth(sim);
  return portfolio.currency === base.currency ? add(base, portfolio) : base;
}

export function beneficiaryOptions(sim: Sim): BeneficiaryOption[] {
  const options: BeneficiaryOption[] = [];
  for (const npc of Object.values(sim.state.npcs)) {
    if (!isAlive(npc) || npc.id === sim.state.player.id) continue;
    const related = npc.relation === 'child' || npc.relation === 'grandchild' || npc.relation === 'great_grandchild' || npc.relation === 'descendant' || npc.relation === 'sibling' || npc.relation === 'mother' || npc.relation === 'father';
    const close = npc.bond === 'spouse' || npc.bond === 'partner' || npc.relationship >= 30;
    if (!related && !close) continue;
    options.push({
      id: npc.id,
      name: `${npc.firstName} ${npc.surname}`,
      relation: npc.relation ?? (npc.bond === 'spouse' ? 'spouse' : npc.bond === 'partner' ? 'partner' : 'friend'),
      ...(npc.lifePath ? { amountHint: `path: ${npc.lifePath}` } : {}),
    });
  }
  options.push({ id: CHARITY_ID, name: 'A charity', relation: 'charity' });
  return options;
}

/** The estate today, with or without a signed will. */
export function willPreview(sim: Sim): WillPreview {
  const p = sim.state.player;
  const estate = add(netWorth(p), portfolioNetWorth(sim));
  const will = p.will;
  const signed = Boolean(will?.signedDay !== undefined && will?.beneficiaries?.length);
  const ids = signed
    ? will!.beneficiaries.filter((id) => id === CHARITY_ID || (sim.state.npcs[id] !== undefined && isAlive(sim.state.npcs[id]!)))
    : [];
  const shares = will?.shares ?? {};
  const rows: WillPreviewRow[] = [];
  if (ids.length) {
    const weights = ids.map((id) => Math.max(0, shares[id] ?? 1));
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    let assigned = 0n;
    ids.forEach((id, index) => {
      const weight = weights[index]!;
      const isLast = index === ids.length - 1;
      const share = weight / totalWeight;
      const units = isLast ? estate.units - assigned : (estate.units * BigInt(weight)) / BigInt(totalWeight);
      assigned += units;
      const npc = sim.state.npcs[id];
      rows.push({
        id,
        name: id === CHARITY_ID ? 'A charity' : npc ? `${npc.firstName} ${npc.surname}` : 'A missing heir',
        share,
        amount: { currency: estate.currency, units },
      });
    });
  }
  const heirlooms = playerHeirlooms(sim).map((item) => {
    const to = item.bequestTo ? sim.state.npcs[item.bequestTo] : undefined;
    return {
      id: item.id,
      name: item.name,
      ...(item.bequestTo ? { toId: item.bequestTo } : {}),
      ...(to ? { toName: `${to.firstName} ${to.surname}` } : {}),
    };
  });
  return {
    signed,
    ...(will?.signedDay !== undefined ? { signedDay: will.signedDay } : {}),
    estate,
    rows,
    heirlooms,
    ...(estate.units <= 0n ? { problem: 'There is nothing to leave but debts, and they pass with the family name.' } : {}),
  };
}

/** Sign a will naming these people. Shares default to equal; pass weights to leave unequal amounts. */
export function makeWill(sim: Sim, ids: string[], shares?: Record<string, number>): string {
  const unique = ids.filter((id, index, all) => all.indexOf(id) === index);
  if (unique.length === 0) return 'A will needs at least one beneficiary.';
  if (unique.length > 8) return 'Keep the will to eight names; a solicitor has to read it out.';
  for (const id of unique) {
    if (id === CHARITY_ID) continue;
    const npc = sim.state.npcs[id];
    if (!npc || !isAlive(npc)) return 'One of those people is not alive to inherit.';
  }
  const p = sim.state.player;
  const weights = Object.fromEntries(unique.map((id) => [id, Math.max(0, shares?.[id] ?? 1)]));
  const before = p.will?.signedDay !== undefined ? p.will : undefined;
  const reactions = willReactions(sim, before ? shareMap(before.beneficiaries, before.shares) : undefined, shareMap(unique, weights));
  p.will = { ...(p.will ?? { beneficiaries: [] }), beneficiaries: unique, shares: weights, signedDay: sim.state.day };
  sim.state.log.push({ day: sim.state.day, age: playerAge(sim), kind: 'milestone', title: 'A will signed', text: `A will, witnessed and filed, naming ${unique.length} beneficiar${unique.length === 1 ? 'y' : 'ies'}.`, significance: 3, eventId: 'will_signed' });
  return `The will is signed and filed. The solicitor keeps a copy; so should you.${reactions ? ` ${reactions}` : ''}`;
}

function shareMap(ids: string[], shares?: Record<string, number>): Record<string, number> {
  const weights = ids.map((id) => Math.max(0, shares?.[id] ?? 1));
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  return Object.fromEntries(ids.map((id, i) => [id, weights[i]! / total]));
}

/**
 * Wills get talked about. The spouse and living children compare what they are left with an even split (and with the
 * last will, if there was one): cut out stings and leaves a grudge, a short share cools things, a generous one warms
 * them. Only a change in treatment moves anyone, so re-signing the same will is quiet. Returns one short line.
 */
function willReactions(sim: Sim, previous: Record<string, number> | undefined, next: Record<string, number>): string {
  const family = Object.values(sim.state.npcs).filter((n) => isAlive(n) && n.id !== sim.state.player.id && (n.relation === 'child' || n.bond === 'spouse'));
  if (family.length === 0) return '';
  const fair = 1 / family.length;
  const hurt: string[] = [];
  const pleased: string[] = [];
  for (const npc of family) {
    const now = next[npc.id] ?? 0;
    const was = previous ? (previous[npc.id] ?? 0) : fair;
    if (Math.abs(now - was) < 0.05) continue;
    if (now === 0) {
      npc.relationship = Math.max(-100, npc.relationship - 15);
      npc.grudge = Math.min(20, npc.grudge + 4);
      hurt.push(npc.firstName);
    } else if (now < was) {
      npc.relationship = Math.max(-100, npc.relationship - 6);
      hurt.push(npc.firstName);
    } else {
      npc.relationship = Math.min(100, npc.relationship + 5);
      pleased.push(npc.firstName);
    }
  }
  const list = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const parts: string[] = [];
  if (hurt.length) parts.push(`${list(hurt)} ${hurt.length === 1 ? 'finds' : 'find'} out, and ${hurt.length === 1 ? 'takes' : 'take'} it badly.`);
  if (pleased.length) parts.push(`${list(pleased)} ${pleased.length === 1 ? 'is' : 'are'} quietly touched.`);
  return parts.join(' ');
}

/**
 * Who inherits when there is no signed will, shaped by the era's intestacy laws (from the content pack). With no
 * relevant law in force it defaults to the living children; a living spouse or partner is added when a law in force
 * grants them a share, and primogeniture (where a law in force says so) leaves everything to the eldest child.
 * Returns id + weight pairs so the estate can be split in bigint without a float round trip.
 */
export function intestacyHeirs(sim: Sim): { id: string; weight: number }[] {
  const s = sim.state;
  const laws = s.activeLaws.map((id) => sim.content.laws.get(id)).filter((law): law is NonNullable<typeof law> => Boolean(law));
  const hasPrimogeniture = laws.some((law) => law.id.includes('primogeniture') || law.tags.some((tag) => tag.includes('primogeniture')));
  const spouseShares = laws.some((law) =>
    ['intestacy_spouse', 'spouse_inherits', 'community_property', 'dower', 'curtesy', 'spousal'].some((key) =>
      law.id.includes(key) || law.tags.some((tag) => tag.includes(key)),
    ),
  );
  const livingChildren = Object.values(s.npcs)
    .filter((npc) => npc.relation === 'child' && isAlive(npc))
    .sort((a, b) => a.birthDay - b.birthDay);
  const spouse = Object.values(s.npcs).find((npc) => isAlive(npc) && (npc.bond === 'spouse' || npc.bond === 'partner'));
  if (hasPrimogeniture && livingChildren.length > 0) {
    return [{ id: livingChildren[0]!.id, weight: 1 }];
  }
  const heirs: { id: string; weight: number }[] = [];
  if (spouseShares && spouse) heirs.push({ id: spouse.id, weight: 2 });
  for (const child of livingChildren) heirs.push({ id: child.id, weight: 1 });
  if (heirs.length === 0 && spouse) heirs.push({ id: spouse.id, weight: 1 });
  return heirs;
}

/** Draft a default will when the life hits a beat (marriage, a child, an age milestone) and none is signed yet. */
export type WillTrigger = 'age' | 'marriage' | 'childbirth';
export function ensureWill(sim: Sim, trigger: WillTrigger = 'age'): boolean {
  const p = sim.state.player;
  if (p.will?.signedDay !== undefined) return false;
  // A birthday only drafts a will once the life is old enough to plan ahead.
  if (trigger === 'age' && playerAge(sim) < 30) return false;
  // Skip lives with no real beneficiaries: no spouse, partner or living child.
  if (intestacyHeirs(sim).length === 0) return false;
  const candidates: string[] = [];
  const spouse = Object.values(sim.state.npcs).find((npc) => isAlive(npc) && (npc.bond === 'spouse' || npc.bond === 'partner'));
  if (spouse) candidates.push(spouse.id);
  for (const npc of Object.values(sim.state.npcs)) {
    if (isAlive(npc) && npc.relation === 'child') candidates.push(npc.id);
  }
  const unique = [...new Set(candidates)];
  if (unique.length === 0) return false;
  makeWill(sim, unique);
  return true;
}

/** Divide the estate on death: named shares first, else intestacy from the content pack's laws. */
export function settleEstate(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const living = (id: string) => {
    if (id === CHARITY_ID) return true;
    const npc = s.npcs[id];
    return npc !== undefined && isAlive(npc);
  };
  const named = (p.will?.beneficiaries ?? []).filter((id, index, all) => all.indexOf(id) === index && living(id));
  let heirEntries: { id: string; weight: number }[];
  if (named.length) {
    heirEntries = named.map((id) => ({ id, weight: Math.max(1, p.will?.shares?.[id] ?? 1) }));
  } else {
    heirEntries = intestacyHeirs(sim);
  }
  const heirs = heirEntries.map((entry) => entry.id);
  // Named objects pass by specific bequest or with the estate, even when there is no cash left to divide.
  passHeirlooms(sim, heirEntries);
  // Company shares follow the same split as the estate; a charity's part goes to the family, who can run a firm.
  const companyHeirs = heirEntries.filter((entry) => entry.id !== CHARITY_ID);
  const companyWeight = companyHeirs.reduce((sum, entry) => sum + Math.max(1, entry.weight), 0);
  for (const company of companyHeirs.length ? s.business?.companies ?? [] : []) {
    if (!isOwnCompany(company)) continue;
    let left = company.equityPct;
    const shares = companyHeirs.map((entry, index) => {
      const pct = index === companyHeirs.length - 1 ? left : Math.min(left, Math.floor((company.equityPct * Math.max(1, entry.weight)) / companyWeight));
      left -= pct;
      return { npcId: entry.id, equityPct: pct };
    }).filter((share) => share.equityPct > 0);
    inheritBusinessOwnership(sim, company.id, shares);
  }
  if (heirs.length === 0) return;
  const estate = add(netWorth(p), portfolioNetWorth(sim));
  if (estate.units <= 0n) {
    // Loans on the home and property stay with them (the heir keeps both); only what is owed beyond that is family debt.
    const loose = estate.units - keptEquity(s);
    if (loose < 0n) recordFamilyDebt(s, { currency: estate.currency, units: -loose });
    addCorrespondence(sim, { kind: 'letter', sender: 'Estate solicitor', subject: 'The estate', body: loose < 0n ? 'The debts outweighed what was left. The estate has been wound up; the unpaid balance passes with the family name to the next generation, debts included.' : 'There was nothing to divide. The home and its loan stay together, and go with the family.' });
    return;
  }
  const weights = heirEntries.map((entry) => Math.max(1, entry.weight));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let assigned = 0n;
  heirEntries.forEach((entry, index) => {
    const id = entry.id;
    const weight = weights[index]!;
    const isLast = index === heirEntries.length - 1;
    const units = isLast ? estate.units - assigned : (estate.units * BigInt(weight)) / BigInt(total);
    assigned += units;
    if (units <= 0n) return;
    const share: Money = { currency: estate.currency, units };
    if (id === CHARITY_ID) {
      addCorrespondence(sim, { kind: 'letter', sender: 'Estate solicitor', subject: 'A gift in the will', body: `The charity receives its share of the estate: ${formatMoney(share, { date: s.day })}. A receipt follows.` });
      return;
    }
    const person = s.npcs[id]!;
    const record = s.legacy.find((member) => member.id === id);
    person.inheritance = person.inheritance ? add(person.inheritance, share) : share;
    if (record) {
      record.inherited = record.inherited ? add(record.inherited, share) : share;
      if (person.lifePath) record.lifePath = person.lifePath;
      record.attributes ??= {};
      if (record.attributes) {
        for (const [attribute, value] of Object.entries(person.attributes)) {
          const key = attribute as keyof typeof record.attributes;
          if (value > (record.attributes[key] ?? 0)) record.attributes[key] = value;
        }
      }
    }
    addCorrespondence(sim, {
      kind: 'letter',
      sender: 'Estate solicitor',
      subject: `Inheritance for ${person.firstName} ${person.surname}`,
      body: `${person.firstName} ${person.surname} is named in the estate record and receives ${formatMoney(share, { date: s.day })}. The will and household accounts have been settled.`,
    });
  });
}

/** A quick "what would they get" line for the editor. */
export function shareSummary(preview: WillPreview): string {
  if (!preview.rows.length) return 'No beneficiaries named yet.';
  return preview.rows
    .map((row) => `${row.name}: ${Math.round(row.share * 100)}%`)
    .join(' · ');
}
