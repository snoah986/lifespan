/**
 * Bring a save from before the football rebuild up to date, once, when it loads:
 *
 * - every football life gets a real named club ("a professional club" becomes one), a season and a contract;
 * - the office-style athlete job football used to open is handed back, and its wage becomes the football contract;
 * - cards already waiting are re-worded with the club's name, and retired story cards are taken out of the pile.
 *
 * Pure.
 */
import { createNpc, birthDayForAge, playerAge, type Sim } from '../engine/sim';
import { clubLabel, ensureFootball, findClub, promise, signContract } from './footballCore';
import { clubById } from './footballClubs';

export function migrateFootball(sim: Sim): void {
  const s = sim.state;
  const p = s.player;
  const f = p.football;
  if (!f || s.ended) return;
  // Story cards about moves that never moved anybody are gone from the packs; one still waiting could never be answered.
  s.queue = s.queue.filter((c) => c.outcome || !/^f[bf]_/.test(c.eventId) || sim.content.events.has(c.eventId));
  const old = !f.me;
  if (!old && f.stopped) return;
  if (old) {
    const before = f.club;
    // Matchday cards from the old engine named an opponent from no league at all: that game is played quietly.
    if (f.matchday && !f.stopped) {
      f.matchday = undefined;
      s.queue = s.queue.filter((c) => c.eventId !== 'football_matchday' || c.outcome);
    }
    const me = ensureFootball(sim, f);
    if (!f.stopped) {
      if (f.tier >= 2) signContract(sim, f, { years: f.contract ? Math.max(1, Math.round((f.contract.until - s.day) / 365)) : 1, minutes: f.contract?.minutes });
      if (f.offer && !f.offer.clubId) {
        const stale = f.offer.club;
        const club = findClub(sim, f.offer.tier, { key: 'migrate-offer', not: f.clubId, at: promise(sim, me) });
        if (club) {
          f.offer = { tier: f.offer.tier, club: clubLabel(sim, { tier: f.offer.tier }, club), clubId: club.id };
          rename(sim, stale, f.offer.club);
        } else f.offer = undefined;
      }
      if (before !== f.club) rename(sim, before, f.club);
      // The old job's boss was a manager all along.
      const boss = p.job?.careerId === 'athlete' ? Object.values(s.npcs).filter((n) => n.isBoss && n.deathDay === undefined).at(-1) : undefined;
      if (f.tier === 4) {
        if (boss) {
          boss.isBoss = false;
          boss.occupation = 'football manager';
          me.managerNpcId = boss.id;
        } else if (me.fullTime) {
          me.managerNpcId = createNpc(sim, sim.rng.npc, { birthDay: birthDayForAge(sim, sim.rng.npc, 48), context: 'work', occupation: 'football manager' }).id;
        }
      }
    }
  }
  // Football never held an ordinary job; after playing, that job would be a wage for nothing.
  if (p.job?.careerId === 'athlete' && (f.stopped || f.tier >= 2 || playerAge(sim) > 36)) p.job = undefined;
  if (!f.stopped && !clubById(s, f.clubId)) ensureFootball(sim, f);
}

function rename(sim: Sim, from: string, to: string): void {
  if (!from) return;
  for (const c of sim.state.queue) {
    if (!c.eventId.startsWith('football_')) continue;
    c.title = c.title.split(from).join(to);
    c.body = c.body.split(from).join(to).split(`${from[0]!.toUpperCase()}${from.slice(1)}`).join(to);
  }
}
