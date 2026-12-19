/**
 * Will and estate: a signed will names beneficiaries and their shares; the estate is cash plus housing equity plus the
 * property portfolio, minus nothing (debts die with the player). Children carry their coached attributes and path into
 * the legacy record, so the heir starts where the parenting left off.
 */
import { add, formatMoney, type Money } from '../engine/money';
import { addCorrespondence } from '../engine/desk';
import { log } from '../engine/events';
import { isAlive, netWorth, type Sim } from '../engine/sim';
import { portfolioNetWorth } from '../world/property';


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
    const related = npc.relation === 'child' || npc.relation === 'sibling' || npc.relation === 'mother' || npc.relation === 'father';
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
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    ids.forEach((id, index) => {
      const share = weights[index]! / total;
      const npc = sim.state.npcs[id];
      rows.push({
        id,
        name: id === CHARITY_ID ? 'A charity' : npc ? `${npc.firstName} ${npc.surname}` : 'A missing heir',
        share,
        amount: { currency: estate.currency, units: BigInt(Math.floor(Number(estate.units) * share)) },
      });
    });
  }
  return {
    signed,
    ...(will?.signedDay !== undefined ? { signedDay: will.signedDay } : {}),
    estate,
    rows,
    ...(estate.units <= 0n ? { problem: 'There is nothing to leave but debts, and debts die with you.' } : {}),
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
  log(sim, { kind: 'milestone', title: 'A will signed', text: `A will, witnessed and filed, naming ${unique.length} beneficiar${unique.length === 1 ? 'y' : 'ies'}.`, significance: 3, eventId: 'will_signed' });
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

/** Divide the estate on death: named shares first, else living children; charity shares leave the family. */
export function settleEstate(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const living = (id: string) => {
    if (id === CHARITY_ID) return true;
    const npc = s.npcs[id];
    return npc !== undefined && isAlive(npc);
  };
  const named = (p.will?.beneficiaries ?? []).filter((id, index, all) => all.indexOf(id) === index && living(id));
  const children = Object.values(s.npcs)
    .filter((npc) => npc.relation === 'child' && isAlive(npc))
    .map((npc) => npc.id);
  const heirs = named.length ? named : children;
  const estate = add(netWorth(p), portfolioNetWorth(sim));
  if (heirs.length === 0) return;
  if (estate.units <= 0n) {
    addCorrespondence(sim, { kind: 'letter', sender: 'Estate solicitor', subject: 'The estate', body: 'The debts outweighed what was left. The estate has been wound up and nothing passes to the family, debts included.' });
    return;
  }
  const shares = p.will?.shares ?? {};
  const weights = heirs.map((id) => Math.max(1, shares[id] ?? 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let assigned = 0n;
  heirs.forEach((id, index) => {
    const weight = weights[index]!;
    const isLast = index === heirs.length - 1;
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
