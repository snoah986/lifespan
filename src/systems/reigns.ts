/** Pretend leaders, for tests: whole reigns played month by month, each with one way of doing things. */
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { Card } from '../engine/state';
import type { loadContentDir } from '../content/loader';
import type { Country } from '../world/historyTypes';
import { byCountry, homeCityOf } from '../world/countries';
import { declareWar, tickPolitics } from '../paths/politics';
import { authoritarianTick } from './politicsParty';
import { warTick, WAR_COUNTRIES } from './war';
import { leads, orderFront, signPeace } from './fronts';
import { DEPTS, nationsFor } from '../data/realm';
import { books, candidates, leaderKind, moveBlocker, movesLeft, nationMood, projectsFor, realmMonthly, realmMove, realmView, type LeaderKind } from './realm';
import type { Level } from './realmTypes';

export type Style = 'idle' | 'careful' | 'spender' | 'miser' | 'fighter' | 'builder';
export interface Reign { months: number; end: 'lasted' | 'voted_out' | 'sacked' | 'fallen'; mood: number; owed: number; bank: number; low: number; built: number; wars: number; won: number; lastWords: string }

export function leader(content: ReturnType<typeof loadContentDir>, seed: string, country: Country, kind: LeaderKind, year = 1996): Game {
  const g = Game.start(createLifeState(seed, { year, city: homeCityOf(country) }, content), content); const s = g.state;
  s.player.birthDay = s.day - 45 * 365; s.queue = [];
  const officeId = byCountry(country, { UK: 'uk_pm', US: 'us_president', DE: 'de_chancellor' });
  s.politics = { bills: [], standing: { credibility: 70, approval: 52, party: 60, scandal: 0, rivals: 1 }, forces: { troops: 90_000, readiness: 50, morale: 55, loyalty: 58, budgetWeeks: 7 },
    ...(kind === 'elected' ? { office: { officeId, party: 'Independent', from: s.day, nextVote: s.day + 1461 }, terms: [{ officeId, party: 'Independent', from: s.day }] } : { regime: { kind: 'dictatorship' as const, since: s.day, martialLaw: false, purges: 0 } }) };
  if (kind === 'crown') s.royalty = { ...s.royalty, active: true, rank: 'monarch' } as typeof s.royalty;
  return g;
}

function steer(g: Game, style: Style, month: number): void {
  const sim = g.sim; const s = g.state; const r = realmView(s)!;
  if (style === 'idle') return;
  const set = (d: (typeof DEPTS)[number]['id'], level: Level) => { if (realmView(s)!.budget[d] !== level) realmMove(sim, 'budget', { dept: d, level }); };
  if (month === 0) {
    if (style === 'spender') for (const d of DEPTS) set(d.id, 4);
    if (style === 'miser') for (const d of DEPTS) set(d.id, 0);
    if (style === 'fighter') set('army', 4);
    if (style !== 'miser' && style !== 'spender') for (const d of DEPTS) { const who = candidates(sim, d.id)[0]; if (who) realmMove(sim, 'appoint', { dept: d.id, who: who.key }); }
  }
  const worst = Object.entries(r.regions).filter(([, x]) => !x.occupied).sort((a, b) => a[1].mood - b[1].mood)[0];
  if (style === 'careful' || style === 'builder') {
    const net = books(s, realmView(s)!).net;
    if (month % 6 === 0) { if (net > 5 && r.bank > 120) { const low = [...DEPTS].sort((a, b) => r.quality[a.id] - r.quality[b.id])[0]!; set(low.id, Math.min(3, r.budget[low.id] + 1) as Level); } else if (net < -4 && r.bank < 80) { const high = [...DEPTS].sort((a, b) => r.budget[b.id] - r.budget[a.id])[0]!; set(high.id, Math.max(1, r.budget[high.id] - 1) as Level); } }
    if (worst && worst[1].mood < 46 && movesLeft(s, realmView(s)!) > 0) realmMove(sim, r.bank > 80 ? 'send_money' : 'visit', { region: worst[0] });
    if (month % 3 === 1) for (const n of nationsFor(s.country)) if (!r.nations[n.id]?.trade && !moveBlocker(sim, 'trade', { nation: n.id })) { realmMove(sim, 'trade', { nation: n.id }); break; }
  }
  if (style === 'builder' && r.bank > 100 && worst) { const p = projectsFor(s).find((x) => x.id !== 'bomb' && !moveBlocker(sim, 'build', { project: x.id, region: worst[0] })); if (p) realmMove(sim, 'build', { project: p.id, region: worst[0] }); }
  if (style === 'fighter') {
    const war = (s.world?.wars ?? []).find((w) => w.endedDay === undefined);
    if (!war) { if (month % 14 === 4) declareWar(sim, WAR_COUNTRIES[(month / 2 + s.seed.length) % WAR_COUNTRIES.length | 0]!.id); } else if (war.campaign) {
      const c = war.campaign; const open = c.regions.filter((x) => x.control === 'contested'); const best = open.sort((a, b) => (b.line ?? 0) - (a.line ?? 0))[0];
      if (best) orderFront(sim, war.id, best.id, 'main');
      for (const x of open) orderFront(sim, war.id, x.id, c.supply < 30 ? (x === best ? 'hold' : 'back') : x === best ? 'attack' : 'hold');
      if (c.peaceOffered) if (!signPeace(sim, war.id, 'victory').ok && war.weariness > 60) signPeace(sim, war.id, 'status_quo');
    }
  }
}
const ANSWER: Record<Style, readonly string[]> = { idle: ['fire', 'wait', 'no', 'bury', 'fight'], careful: ['bread', 'fight', 'sack', 'kit', 'pay', 'buy'], builder: ['bread', 'fight', 'sack', 'kit', 'pay'], spender: ['bread', 'deal', 'pay', 'buy', 'send', 'back'], miser: ['fire', 'fight', 'wait', 'no', 'bury'], fighter: ['fire', 'fight', 'break', 'send', 'sack'] };

/** Play it out. Only the country moves; the rest of the leader's life waits. */
export function reign(g: Game, style: Style, months: number): Reign {
  const s = g.state; const kind = leaderKind(s)!; let low = 100; let mood = 50; let last = ''; let owed = 0; let bank = 0; let built = 0; let end: Reign['end'] = 'lasted'; let m = 0;
  for (; m < months; m++) {
    steer(g, style, m);
    s.day += 30;
    if (!leads(s)) { end = kind === 'elected' ? 'sacked' : 'fallen'; break; }
    warTick(g.sim);
    const cards: Card[] = realmMonthly(g.sim);
    for (const c of cards) { s.queue = [c]; const id = ANSWER[style].find((a) => c.choices.some((x) => x.id === a)) ?? c.choices[0]!.id; g.choose(id); s.queue = []; }
    if (!leads(s)) { end = kind === 'elected' ? 'sacked' : 'fallen'; break; }
    if (s.realm) { mood = nationMood(s, s.realm); owed = s.realm.owed; bank = s.realm.bank; built = s.realm.done.length; low = Math.min(low, ...Object.values(s.realm.regions).map((x) => x.mood)); last = s.realm.news[0]?.text ?? ''; }
    if (m % 12 === 11) { tickPolitics(g.sim); authoritarianTick(g.sim); if (!leads(s)) { end = kind === 'elected' ? 'voted_out' : 'fallen'; break; } }
  }
  const wars = s.world?.wars ?? [];
  return { months: m, end, mood: Math.round(mood), owed: Math.round(owed), bank: Math.round(bank), low: Math.round(low), built, wars: wars.length, won: wars.filter((w) => w.campaign?.outcome === 'victory').length, lastWords: last };
}
