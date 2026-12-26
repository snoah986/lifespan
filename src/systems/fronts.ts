/**
 * A war as its leader sees it: a line on each front that moves every month, one place where most of the army is, and
 * a coast that can be landed on if it all goes wrong. The rest of the war (who, why, what peace says) stays in
 * systems/war.ts, which hands the month to this whenever somebody is running the country. Pure.
 */
import { yearOfDay, ymdFromDay } from '../engine/calendar';
import { registerActionHandler } from '../engine/actions';
import { log } from '../engine/events';
import { clamp, type Sim } from '../engine/sim';
import { pace, tooSoon } from '../engine/pace';
import type { FrontOrder, GameState, WarCampaign, WarRecord, WarRegionState } from '../engine/state';
import type { Country } from '../world/historyTypes';
import { COUNTRY_SHAPES } from '../data/countryShapes';
import { regionsIn } from '../data/realm';
import { officeById } from '../paths/politicsOffices';
import { politicsOf, resignOffice } from '../paths/politics';
import { endRule } from './lawmaking';
import { peaceDeal, warCountry } from './war';

/** Where somebody would come ashore, or over the border, in the order they would try it. */
const LANDINGS: Readonly<Record<Country, readonly string[]>> = { UK: ['south_east', 'east', 'north'], US: ['northwest', 'california', 'northeast'], DE: ['north', 'bavaria', 'ruhr'] };

export const FRONT_ORDERS: readonly { id: FrontOrder; label: string; hint: string }[] = [
  { id: 'attack', label: 'Attack', hint: 'The line moves. So do the ambulances.' }, { id: 'hold', label: 'Hold', hint: 'Dig in, and let them come to you.' }, { id: 'back', label: 'Pull back', hint: 'Lose ground, save lives, and eat.' },
];
export const leads = (s: GameState): boolean => Boolean(s.politics?.regime) || officeById(s.politics?.office?.officeId)?.tier === 'executive';
export const bodyOf = (war: WarRecord): WarCampaign | undefined => war.campaign;
const openLine = (r: WarRegionState): boolean => r.control === 'contested';
const starting = (r: WarRegionState): number => (r.control === 'taken' ? 100 : r.control === 'lost' ? -100 : 0);
/** Where the line is and what they have been told, whether or not anybody has given an order yet. */
export const lineOf = (r: WarRegionState): number => r.line ?? starting(r);
export const orderOf = (r: WarRegionState): FrontOrder => r.order ?? 'hold';

export function frontBlocker(s: GameState, warId: string, regionId?: string): string | undefined {
  if (!leads(s)) return 'You do not command the army.';
  const war = s.world?.wars?.find((w) => w.id === warId && w.endedDay === undefined);
  if (!war?.campaign) return 'That war is over.';
  if (regionId !== undefined && !war.campaign.regions.some((r) => r.id === regionId)) return 'There is no fighting there.';
  return undefined;
}
/** Tell one front what to do. It is carried out over the month. */
export function orderFront(sim: Sim, warId: string, regionId: string, order: FrontOrder | 'main'): { ok: boolean; text: string } {
  const no = frontBlocker(sim.state, warId, regionId);
  if (no) return { ok: false, text: no };
  const c = sim.state.world!.wars!.find((w) => w.id === warId)!.campaign!;
  const r = c.regions.find((x) => x.id === regionId)!;
  if (order === 'main') { for (const x of c.regions) delete x.main; r.main = true; return { ok: true, text: `Most of the army is moving to ${place(r)}.` }; }
  if (!openLine(r)) return { ok: false, text: r.control === 'taken' ? 'That ground is yours already.' : 'Nobody of yours is left there.' };
  r.order = order;
  return { ok: true, text: order === 'attack' ? `${r.name}: they go forward.` : order === 'hold' ? `${r.name}: they dig.` : `${r.name}: they come back, at night, a few at a time.` };
}
const place = (r: WarRegionState): string => r.name.replace(/^The /, 'the ');
export const winter = (s: GameState): boolean => { const m = ymdFromDay(s.day).month; return m === 12 || m <= 2; };

function friends(s: GameState): number { return Object.values(s.realm?.nations ?? {}).filter((n) => n?.ally).length; }
/** The share of the country another army is standing in. */
export function occupied(s: GameState): number {
  return regionsIn(s.country, yearOfDay(s.day)).reduce((n, d) => n + (s.realm?.regions[d.id]?.occupied ? d.people : 0), 0);
}
export function land(sim: Sim, war: WarRecord, c: WarCampaign): WarRegionState | undefined {
  const s = sim.state; const defs = regionsIn(s.country, yearOfDay(s.day));
  const taken = c.regions.filter((r) => r.home && r.control === 'lost').map((r) => r.home!);
  const near = taken.flatMap((id) => COUNTRY_SHAPES[s.country].regions.find((g) => g.id === id)?.next ?? []);
  const id = [...near, ...LANDINGS[s.country]].find((x) => defs.some((d) => d.id === x) && !c.regions.some((r) => r.home === x));
  if (!id) return undefined;
  const front: WarRegionState = { id: `${war.id}_home_${id}`, name: defs.find((d) => d.id === id)!.name, control: 'contested', line: -10, order: 'hold', home: id };
  for (const x of c.regions) delete x.main;
  front.main = true;
  c.regions.push(front);
  return front;
}

/** Fold: another army is in the capital, and what happens to you depends on how you came to be there. */
function surrender(sim: Sim, war: WarRecord, c: WarCampaign): string {
  const s = sim.state; const them = warCountry(war.targetId)?.name ?? 'the enemy';
  war.endedDay = s.day; c.phase = 'ended'; c.outcome = 'defeat'; c.peaceTerms = 'surrender';
  const text = `You sign it in a railway carriage, because somebody has a sense of history. ${war.casualties.toLocaleString('en-GB')} of your side are dead. ${them.replace(/^./, (x) => x.toUpperCase())} keeps the pen.`;
  log(sim, { kind: 'milestone', title: 'You surrender', text, significance: 5, eventId: 'war_defeat' });
  if (s.realm) { s.realm.bank -= 160; for (const r of Object.values(s.realm.regions)) r.boost -= 12; }
  if (s.politics?.regime) endRule(sim, 'fallen');
  else if (s.politics?.office) resignOffice(sim, 'lost the war');
  return text;
}

/** One month on every front. */
export function frontMonth(sim: Sim, war: WarRecord, roll: () => number): string[] {
  const s = sim.state; const c = war.campaign!; const f = politicsOf(sim).forces; const notes: string[] = [];
  const cold = winter(s); const them = warCountry(war.targetId);
  if (c.regions.some((r) => r.line === undefined && !r.home)) {
    // Nobody knows how many of them there are until the first morning.
    const wrong = (roll() - 0.5) * 26; c.enemyStrength = clamp(c.enemyStrength + wrong, 12, 100);
    if (wrong > 7) notes.push('There are far more of them than anybody told you.'); else if (wrong < -7) notes.push('Half of what they were supposed to have was painted on.');
  }
  for (const r of c.regions) { r.line ??= starting(r); r.order ??= 'hold'; }
  const open = c.regions.filter(openLine);
  if (open.length && !c.regions.some((r) => r.main && openLine(r))) { for (const r of c.regions) delete r.main; open[0]!.main = true; }
  c.playerStrength = clamp(Math.round(c.playerStrength * 0.8 + (18 + f.readiness * 0.5 + f.morale * 0.12 + Math.min(12, f.troops / 5000) + friends(s) * 7) * 0.2), 5, 100);
  // They lean on the place you are weakest, more often than not.
  const pressed = c.enemyStrength > 22 && open.length ? (roll() < 0.6 ? [...open].sort((a, b) => Number(Boolean(a.main)) - Number(Boolean(b.main)) || lineOf(a) - lineOf(b))[0]! : open[Math.floor(roll() * open.length)]!) : undefined;
  let dead = 0; let supply = 9 + (f.readiness - 45) / 8 - (cold ? 3 : 0);
  for (const r of open) {
    const order = orderOf(r);
    const edge = (c.playerStrength - c.enemyStrength) * 0.55 + (r.main ? 8 : -5) + (c.supply - 55) / 5 + (c.morale - 50) / 9 + (r.home ? 6 : 0);
    const luck = (roll() - 0.5) * 24; const lean = r === pressed ? 10 + c.enemyStrength * 0.26 : 0;
    let move = 0;
    if (order === 'attack') { move = edge + 3 + luck; if (move > 0 && cold) move *= 0.5; if (move > 0 && !r.home && lineOf(r) > 40) move *= 0.65; move -= lean * 0.6; supply -= 7; dead += 70 + Math.round(roll() * 150) + (move < 0 ? 90 : 0); c.enemyStrength -= move > 6 ? 2.4 : 0.8; }
    else if (order === 'hold') { move = Math.min(6, edge * 0.45 + luck * 0.35 + 5) - lean * (r.main ? 0.55 : 0.85); supply -= 2; dead += 15 + Math.round(roll() * 45) + (lean ? 30 : 0); if (lean) c.enemyStrength -= 1.1; }
    else { move = -20 - lean * 0.3; supply += 5; dead += 5 + Math.round(roll() * 12); }
    r.line = clamp(Math.round(lineOf(r) + move), -100, 100);
    if (r.line >= 100) {
      r.control = 'taken'; delete r.main; c.morale += 9; c.enemyStrength -= 7;
      if (r.home) { const x = s.realm?.regions[r.home]; if (x) delete x.occupied; }
      notes.push(r.home ? `They are driven out of ${place(r)}. People come out and stand in the road.` : `${r.name} is yours.`);
    } else if (r.line <= -100) {
      r.control = 'lost'; delete r.main; c.morale -= 12;
      if (r.home) { const x = s.realm?.regions[r.home]; if (x) x.occupied = true; }
      notes.push(r.home ? `${r.name} has fallen. There are foreign soldiers in the post office.` : `You have lost ${place(r)}.`);
    }
  }
  // Two of your own regions gone and nothing left to stop them means it can be walked back, slowly.
  for (const r of c.regions) if (r.home && r.control === 'lost' && c.playerStrength > c.enemyStrength + 12) { r.control = 'contested'; r.line = -60; r.order = 'attack'; notes.push(`Your army is back on the edge of ${place(r)}.`); }
  c.supply = clamp(Math.round(c.supply + supply), 0, 100);
  c.morale = clamp(Math.round(c.morale + (c.supply < 20 ? -5 : c.supply > 60 ? 1 : 0)), 5, 100);
  c.enemyStrength = clamp(Math.round((c.enemyStrength + 0.6 + (them?.strength ?? 40) / 110) * 10) / 10, 0, 100);
  c.turn += 1;
  war.casualties += dead; f.troops = Math.max(0, f.troops - dead);
  war.weariness = clamp(war.weariness + 1.6 + dead / 260, 0, 100);
  if (c.supply < 20) notes.push('The army is short of everything. Hold, or pull back, until the lorries catch up.');
  const abroad = c.regions.filter((r) => !r.home);
  if (war.endedDay === undefined && occupied(s) >= 45) notes.push(surrender(sim, war, c));
  if (war.endedDay === undefined && abroad.length && abroad.every((r) => r.control === 'lost') && !c.regions.some((r) => r.home && openLine(r))) {
    const bomb = s.realm?.done.some((d) => d.id === 'bomb');
    if (c.enemyStrength >= 34 && !bomb && occupied(s) < 45) {
      const front = land(sim, war, c);
      if (front) { const text = `They have come ashore. The fighting is in ${place(front)} now, in streets with names you know.`; notes.push(text); log(sim, { kind: 'milestone', title: `Fighting in ${place(front)}`, text, significance: 5, eventId: 'war_home' }); }
    } else { war.endedDay = s.day; c.phase = 'ended'; c.outcome = 'defeat'; notes.push(`It is over. You have lost everything you were fighting for, and they do not come any further${bomb ? ', because of what is in your silos' : ''}.`); }
  }
  if (war.endedDay === undefined) {
    const won = abroad.filter((r) => r.control === 'taken').length;
    c.phase = won > abroad.filter((r) => r.control === 'lost').length ? 'advance' : c.regions.some((r) => r.home) ? 'retreat' : 'stalemate';
    const ready = won >= 2 || c.enemyStrength <= 34 || war.weariness >= 50;
    if (ready && !c.peaceOffered) { c.peaceOffered = true; notes.push(`${(them?.name ?? 'The enemy').replace(/^./, (x) => x.toUpperCase())} would talk, if you asked.`); }
    if (abroad.length && won === abroad.length) { signPeace(sim, war.id, 'victory'); notes.push('There is nothing left to take. They sign.'); }
    else if (war.weariness >= 96) { signPeace(sim, war.id, 'ceasefire'); notes.push('Neither side can go on. It stops, at eleven in the morning, and nobody knows what to do with their hands.'); }
  }
  if (s.realm) s.realm.news = [...notes.map((text) => ({ day: s.day, text })), ...s.realm.news].slice(0, 14);
  return notes;
}

/** End it on paper. What it was worth lands in the country's bank and its mood. */
export function signPeace(sim: Sim, warId: string, terms: 'ceasefire' | 'status_quo' | 'victory'): { ok: boolean; text: string } {
  const s = sim.state; const war = s.world?.wars?.find((w) => w.id === warId); const home = occupied(s) > 0;
  const { outcome } = peaceDeal(sim, warId, terms);
  if (!outcome?.ok || !war) return { ok: false, text: outcome?.text ?? 'That war is over.' };
  const r = s.realm; const won = war.campaign?.regions.filter((x) => !x.home && x.control === 'taken').length ?? 0;
  if (r) {
    const gain = terms === 'victory' ? 60 + won * 35 : terms === 'status_quo' ? won * 15 : 0;
    r.bank += gain - (home ? 80 : 0);
    for (const x of Object.values(r.regions)) x.boost += terms === 'victory' ? 9 : home ? -4 : 2;
  }
  const p = politicsOf(sim); p.standing.approval = clamp(p.standing.approval + (terms === 'victory' ? 10 : home ? -6 : 1), 0, 100);
  return { ok: true, text: outcome.text };
}

registerActionHandler('war', 'front_month', (sim, request, rng) => {
  const war = sim.state.world?.wars?.find((w) => w.id === String(request.inputs.warId) && w.endedDay === undefined);
  if (!war?.campaign) return { ok: false, outcome: 'missing_war', text: 'There is no active war.', tags: ['war'] };
  const soon = tooSoon(sim, `war:${war.id}`);
  if (soon) return { ok: false, outcome: 'too_soon', text: soon, tags: ['war'] };
  pace(sim, `war:${war.id}`);
  const notes = frontMonth(sim, war, () => rng.next());
  return { ok: true, outcome: 'front_moved', text: notes.join(' ') || 'The line did not move much.', refs: { warIds: [war.id] }, tags: ['war', 'front'] };
});
