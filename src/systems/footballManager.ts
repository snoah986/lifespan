/**
 * Coaching and management, at an honest scale: a coaching job at a club you know, vacancies at named clubs, a squad,
 * a formation and a way of playing, a board that judges you against the table, and the same season engine as players.
 *
 * Kept small on purpose: the squad is real people-sized data (name, age, position, how good) that ages, leaves and is
 * replaced each summer; there is no transfer market of your own.
 *
 * Pure. Results are keyed to the season; squads and vacancies use `events`.
 */
import { yearOfDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { formatMoney, fromMajor, multiply, toMajor, type Money } from '../engine/money';
import { addMoney, clamp, playerAge, type Sim } from '../engine/sim';
import type { Card, FootballLife } from '../engine/state';
import { inPrison } from '../paths/paths';
import { bell, clubById, clubsWhere, competitionOf, keyed, ladderAt, levelStandard, ladderOf } from './footballClubs';
import { averageWage, leagueYear, sportEvent } from './footballCore';
import { wageShare } from './footballPay';
import { contractEnd, leagueSeason, nextDay, nextFixture, playNext, poisson, seasonOver, tableOf, type OwnMatchFn } from './footballSeason';
import type { Formation, ManagerLife, PlayStyle, SquadPlayer, FootballClub } from './footballTypes';

export const FORMATIONS: Record<Formation, { label: string; hint: string; attack: number; defend: number; needs: Record<SquadPlayer['pos'], number> }> = {
  four_four_two: { label: '4-4-2', hint: 'Two banks of four. Everybody knows where to stand.', attack: 1, defend: 1, needs: { keeper: 1, defender: 4, midfielder: 4, forward: 2 } },
  four_three_three: { label: '4-3-3', hint: 'Width and runners. Leaves gaps behind.', attack: 1.12, defend: 1.1, needs: { keeper: 1, defender: 4, midfielder: 3, forward: 3 } },
  three_five_two: { label: '3-5-2', hint: 'Own the middle, trust three at the back.', attack: 1.05, defend: 1.03, needs: { keeper: 1, defender: 3, midfielder: 5, forward: 2 } },
  five_four_one: { label: '5-4-1', hint: 'Hard to beat, hard to watch.', attack: 0.84, defend: 0.82, needs: { keeper: 1, defender: 5, midfielder: 4, forward: 1 } },
};
export const STYLES: Record<PlayStyle, { label: string; hint: string; attack: number; defend: number }> = {
  direct: { label: 'Direct', hint: 'Forward early. Suits a side with less ball than nerve.', attack: 1.04, defend: 1.04 },
  possession: { label: 'Keep the ball', hint: 'Suits good players. Exposes the others.', attack: 1, defend: 0.94 },
  press: { label: 'Press', hint: 'Win it high. Tiring, and thrilling when it works.', attack: 1.1, defend: 1.06 },
  deep: { label: 'Sit deep', hint: 'Let them have it. Hit them on the break.', attack: 0.88, defend: 0.86 },
};

const managerOf = (sim: Sim): { f: FootballLife; m: ManagerLife } | undefined => {
  const f = sim.state.player.football;
  const m = f?.stopped ? f.after?.manager : undefined;
  return f && m ? { f, m } : undefined;
};

/** The board in words. */
export function boardWord(m: ManagerLife): string {
  return m.board >= 75 ? 'The board think they were clever to appoint you.' : m.board >= 50 ? 'The board are content, which is as good as it gets.' : m.board >= 30 ? 'The chairman has stopped laughing at your jokes.' : 'The chairman has given you his full support. Clear your desk.';
}

/** Coaches and managers are paid like the level they work at. */
function postWage(sim: Sim, club: FootballClub, role: ManagerLife['role']): Money {
  const comp = competitionOf(sim, club);
  const share = comp?.level === 'professional' ? wageShare(club.country, club.ladder, comp.tier, yearOfDay(sim.state.day)) * (role === 'manager' ? 0.9 : 0.12) : 0.3;
  return round(sim, multiply(averageWage(sim), clamp(share, role === 'manager' ? 0.5 : 0.75, role === 'manager' ? 60 : 1.6)));
}
const round = (sim: Sim, m: Money) => fromMajor(m.currency, Math.max(1, Math.round(toMajor(m, sim.state.day))), sim.state.day);

function appoint(sim: Sim, m: ManagerLife, club: FootballClub, role: ManagerLife['role'], years: number): void {
  const s = sim.state;
  m.role = role;
  m.clubId = club.id;
  m.board = 60;
  m.contract = { clubId: club.id, role, weeklyWage: postWage(sim, club, role), fromDay: s.day, untilDay: contractEnd(club.country, s.day, years) };
  if (s.player.job) {
    s.player.job = undefined;
    log(sim, { kind: 'milestone', title: 'Handed in your notice', text: `${club.name} want you every day of the week.`, significance: 2, eventId: 'football_notice' });
  }
}

/** Start at the bottom of the coaching ladder, at the last club or the nearest one that will have you. */
export function startCoaching(sim: Sim): string {
  const s = sim.state;
  const f = s.player.football!;
  const country = s.country;
  ladderAt(sim, country, ladderOf(sim), leagueYear(sim, country));
  const last = clubById(s, f.clubId);
  const club = last && last.country === country && last.kind === 'league' && last.competitionId ? last : clubsWhere(sim, country, ladderOf(sim), () => true).at(-1);
  if (!club) return 'Nobody is hiring coaches here yet. The phone stays quiet.';
  const m: ManagerLife = { role: 'coach', experience: 0, formation: 'four_four_two', style: 'direct', board: 60, squad: [], record: { played: 0, won: 0, drawn: 0, lost: 0 }, sackings: 0, trophies: [] };
  f.after = { ...(f.after ?? { route: 'coaching', since: s.day }), manager: m };
  appoint(sim, m, club, 'coach', 2);
  if (f.me) sportEvent(sim, f.me, 'appointed', `Coach of the under-18s at ${club.name}.`, { clubId: club.id });
  return `${club.name} give you the under-18s, a whistle and ${formatMoney(m.contract!.weeklyWage, { date: s.day })} a week. Vacancies come to people who are already in the building.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The squad

const SQUAD: SquadPlayer['pos'][] = [...Array<'keeper'>(2).fill('keeper'), ...Array<'defender'>(6).fill('defender'), ...Array<'midfielder'>(6).fill('midfielder'), ...Array<'forward'>(4).fill('forward')];

function namesFor(sim: Sim): { first: readonly string[]; last: readonly string[] } {
  // Surnames and first names already in this world: teammates' children, neighbours, everybody's cousin.
  const people = Object.values(sim.state.npcs).filter((n) => n.sex === sim.state.player.sex || ladderOf(sim) === 'men');
  return { first: people.filter((n) => n.sex === (ladderOf(sim) === 'men' ? 'male' : 'female')).map((n) => n.firstName), last: Object.values(sim.state.npcs).map((n) => n.surname) };
}

const INITIALS = 'ABCDEFGHJKLMNPRSTW';

function recruit(sim: Sim, club: FootballClub, pos: SquadPlayer['pos'], young: boolean, squad: readonly SquadPlayer[]): SquadPlayer {
  const rng = sim.rng.events;
  const { last } = namesFor(sim);
  const comp = competitionOf(sim, club);
  const level = comp ? levelStandard(club.country, club.ladder, comp) : club.strength;
  const surname = last.length ? rng.pick(last) : 'Marsh';
  const at = rng.int(0, INITIALS.length - 1);
  // Two of the same name in one dressing room get different initials.
  const initial = Array.from({ length: INITIALS.length }, (_, i) => INITIALS[(at + i) % INITIALS.length]!).find((x) => !squad.some((p) => p.name === `${x}. ${surname}`)) ?? 'A';
  return { name: `${initial}. ${surname}`, age: young ? rng.int(17, 21) : rng.int(20, 32), pos, quality: Math.round(clamp(club.strength * 0.5 + level * 0.5 + bell(rng) * 1.2 - (young ? 0.8 : 0), 4, 20) * 10) / 10 };
}

/** The best eleven for the shape, and how good they are. */
export function eleven(m: ManagerLife): { players: SquadPlayer[]; quality: number; short: SquadPlayer['pos'][] } {
  const needs = FORMATIONS[m.formation].needs;
  const players: SquadPlayer[] = [];
  const short: SquadPlayer['pos'][] = [];
  for (const pos of Object.keys(needs) as SquadPlayer['pos'][]) {
    const pool = m.squad.filter((p) => p.pos === pos).sort((a, b) => b.quality - a.quality);
    const taken = pool.slice(0, needs[pos]);
    if (taken.length < needs[pos]) short.push(pos);
    players.push(...taken);
  }
  return { players, quality: players.reduce((n, p) => n + p.quality, 0) / Math.max(1, players.length) - short.length * 0.4, short };
}

/** A player's quality in words, against the division. */
export function qualityWord(quality: number, level: number): string {
  const gap = quality - level;
  return gap >= 1.6 ? 'too good for this division' : gap >= 0.6 ? 'one of the better ones' : gap >= -0.6 ? 'holds their own' : gap >= -1.6 ? 'struggles at this level' : 'out of depth';
}

function summer(sim: Sim, m: ManagerLife, club: FootballClub): void {
  const rng = sim.rng.events;
  m.squad = m.squad
    .map((p) => ({ ...p, age: p.age + 1, quality: Math.round(clamp(p.quality + (p.age < 23 ? 0.5 : p.age < 29 ? 0.05 : p.age < 32 ? -0.4 : -0.9) + bell(rng) * 0.3, 3, 20) * 10) / 10 }))
    .filter((p) => p.age < 36 && !rng.chance(0.12));
  for (const pos of new Set(SQUAD)) {
    const want = SQUAD.filter((x) => x === pos).length;
    while (m.squad.filter((p) => p.pos === pos).length < want) m.squad.push(recruit(sim, club, pos, rng.chance(0.4), m.squad));
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Time

const experienceWord = (days: number) => clamp(days / 3650, 0, 1);

/** How a match goes for our side: the eleven, the shape and the style, on the season engine's expectations. */
function ourMatch(m: ManagerLife, own: FootballClub): OwnMatchFn {
  const xi = eleven(m);
  const shape = FORMATIONS[m.formation];
  const style = STYLES[m.style];
  const fit = m.style === 'possession' ? clamp((xi.quality - own.strength) * 0.06, -0.12, 0.12) : 0;
  const lift = clamp((xi.quality - own.strength) * 0.1 + experienceWord(m.experience) * 0.08 + fit, -0.4, 0.4);
  return (at) => ({
    gf: poisson(at.rng, at.expectFor * shape.attack * style.attack * Math.exp(lift)),
    ga: poisson(at.rng, at.expectAgainst * shape.defend * style.defend * Math.exp(-lift)),
  });
}

export function tickManager(sim: Sim, days: number): Card[] {
  const held = managerOf(sim);
  if (!held || inPrison(sim)) return [];
  const { f, m } = held;
  const s = sim.state;
  if (!m.contract && m.sackings >= 3) return [];
  if (playerAge(sim) >= 72) {
    const club = clubById(s, m.clubId);
    if (m.contract) log(sim, { kind: 'milestone', title: 'Retired from football', text: `${m.record.played} matches in charge${club ? `, the last of them at ${club.name}` : ''}.`, significance: 3, eventId: 'football_manager_retired' });
    m.contract = undefined;
    m.clubId = undefined;
    f.season = undefined;
    return [];
  }
  if (m.contract) m.experience += days;
  const club = clubById(s, m.clubId);
  if (club && club.country !== s.country) {
    m.contract = undefined;
    m.clubId = undefined;
    f.season = undefined;
    return [];
  }
  const cards: Card[] = [];
  if (m.contract && club && m.role === 'manager' && f.season) {
    const season = f.season;
    const play = ourMatch(m, club);
    for (let due = nextDay(season); due !== undefined && due <= s.day; due = nextDay(season)) {
      const match = playNext(sim, season, play);
      if (!match) continue;
      m.record.played++;
      if (match.gf > match.ga) m.record.won++;
      else if (match.gf === match.ga) m.record.drawn++;
      else m.record.lost++;
      if (match.note?.includes('winners')) {
        m.trophies.push(`${season.cup?.name ?? 'The cup'} ${yearOfDay(match.day)}`);
        m.board = clamp(m.board + 20, 0, 100);
        if (f.me) sportEvent(sim, f.me, 'trophy', `Won the cup as manager of ${club.name}.`, { day: match.day, clubId: club.id });
      }
    }
    judge(sim, m, club, days);
    if (m.board < 12 && season.scores.length > 8) return [sack(sim, f, m, club, 'The board have thanked you for your service, which took them under a minute.')];
    if (seasonOver(season)) cards.push(...endManagedSeason(sim, f, m, club));
  } else if (m.contract && m.contract.untilDay <= s.day) {
    m.contract = { ...m.contract, weeklyWage: postWage(sim, club!, m.role), untilDay: contractEnd(club!.country, s.day, 2) };
  }
  const card = cards.length ? undefined : vacancy(sim, f, m);
  return card ? [...cards, card] : cards;
}

/** The board compare the table with what the squad should manage. */
function judge(sim: Sim, m: ManagerLife, club: FootballClub, days: number): void {
  const f = sim.state.player.football!;
  const season = f.season!;
  if (season.scores.length < 6) return;
  const at = tableOf(season).findIndex((r) => r.clubId === club.id) + 1;
  const expected = [...season.clubs].sort((a, b) => clubById(sim.state, b)!.strength - clubById(sim.state, a)!.strength).indexOf(club.id) + 1;
  const target = clamp(58 + (expected - at) * 5, 0, 100);
  m.board = clamp(target + (m.board - target) * Math.exp(-days / 120), 0, 100);
}

function endManagedSeason(sim: Sim, f: FootballLife, m: ManagerLife, club: FootballClub): Card[] {
  const season = f.season!;
  const table = tableOf(season);
  const at = table.findIndex((r) => r.clubId === club.id) + 1;
  const outcome = at === 1 ? 'champions' : at <= season.up ? 'promoted' : season.down && at > table.length - season.down ? 'relegated' : undefined;
  if (f.me) f.me.seasons.push({ year: season.startYear, club: club.name, clubId: club.id, league: season.name, position: at, of: table.length, apps: 0, goals: 0, ...(outcome ? { outcome } : {}) });
  if (outcome) {
    const title = outcome === 'champions' ? `Champions: ${club.name}` : outcome === 'promoted' ? `Promoted with ${club.name}` : `Relegated with ${club.name}`;
    log(sim, { kind: 'milestone', title, text: `${season.name}, and you picked the team.`, significance: outcome === 'champions' ? 4 : 3, eventId: 'football_season' });
    if (outcome === 'champions') m.trophies.push(`${season.name} ${season.startYear}`);
    m.board = clamp(m.board + (outcome === 'relegated' ? -30 : 20), 0, 100);
    if (f.me) sportEvent(sim, f.me, outcome === 'relegated' ? 'loss' : 'trophy', `${title}.`, { clubId: club.id });
  }
  ladderAt(sim, club.country, club.ladder, season.startYear + 1, club.id, { level: season.level, order: table.map((r) => r.clubId) });
  if (m.board < 25) return [sack(sim, f, m, club, 'The review of the season lasted as long as the coffee.')];
  if (m.contract!.untilDay <= sim.state.day + 60) m.contract = { ...m.contract!, untilDay: contractEnd(club.country, sim.state.day, 2) };
  m.contract!.weeklyWage = postWage(sim, club, 'manager');
  summer(sim, m, club);
  takeOver(sim, f, club, season.startYear + 1);
  return [];
}

function takeOver(sim: Sim, f: FootballLife, club: FootballClub, year: number): void {
  const comp = competitionOf(sim, club);
  f.season = comp ? leagueSeason(sim, club, comp, year) : undefined;
  // Taking over in mid-season: the table so far is the last manager's doing.
  const season = f.season;
  if (!season) return;
  for (let due = nextDay(season); due !== undefined && due <= sim.state.day; due = nextDay(season)) playNext(sim, season, (at) => ({ gf: poisson(at.rng, at.expectFor), ga: poisson(at.rng, at.expectAgainst) }));
}

function sack(sim: Sim, f: FootballLife, m: ManagerLife, club: FootballClub, why: string): Card {
  const s = sim.state;
  const payoff = multiply(m.contract!.weeklyWage, clamp((m.contract!.untilDay - s.day) / 7, 0, 52) * 0.5);
  m.sackings++;
  m.contract = undefined;
  m.clubId = undefined;
  m.squad = [];
  m.lastCardDay = s.day;
  f.season = undefined;
  addMoney(sim, payoff);
  if (f.me) sportEvent(sim, f.me, 'sacked', `Sacked by ${club.name}.`, { clubId: club.id });
  return systemCard(sim, 'football_sacked', { title: `Sacked by ${club.name}`, body: `${why} They pay up ${formatMoney(payoff, { date: s.day })} of the contract and ask for the car back.`, category: 'career', interrupt: 'danger', significance: 3 });
}

/** A chair comes free somewhere that would have you. */
function vacancy(sim: Sim, f: FootballLife, m: ManagerLife): Card | undefined {
  const s = sim.state;
  if (m.lastCardDay !== undefined && s.day - m.lastCardDay < (m.role === 'manager' && m.contract ? 900 : 420)) return undefined;
  if (m.experience < 540) return undefined;
  const clubs = managerOffers(sim, f, m);
  if (!clubs.length) return undefined;
  m.lastCardDay = s.day;
  return systemCard(sim, 'football_vacancy', {
    title: clubs.length === 1 ? `Vacancy: ${clubs[0]!.name}` : 'Two chairs, both warm',
    body: `${clubs.map((c) => `${c.name} (${competitionOf(sim, c)!.name})`).join(' and ')} ${clubs.length === 1 ? 'have' : 'have both'} sacked the manager and would like to talk to you.`,
    category: 'career',
    interrupt: 'people',
    choices: [
      ...clubs.map((c) => ({ id: `club:${c.id}`, label: `Manage ${c.name}`, hint: `${competitionOf(sim, c)!.name}. ${formatMoney(postWage(sim, c, 'manager'), { date: s.day })} a week, until they change their minds.`, tags: ['+Wage', 'Sack risk'] })),
      { id: 'decline', label: 'Not this one', hint: 'There will be others. There are always others.', tags: ['Stay put'] },
    ],
  });
}

function managerOffers(sim: Sim, f: FootballLife, m: ManagerLife): FootballClub[] {
  const country = sim.state.country;
  const ladder = ladderOf(sim);
  const year = leagueYear(sim, country);
  ladderAt(sim, country, ladder, year, m.clubId);
  // Standing: what you have won, how long you have done it, and a playing name.
  const best = Math.min(5, ...(f.me?.seasons ?? []).filter((x) => x.outcome === 'champions' || x.outcome === 'promoted').map(() => 3));
  const standing = experienceWord(m.experience) * 2 + m.trophies.length * 0.8 + (f.me && f.apps > 300 ? 0.5 : 0) - m.sackings * 0.7;
  const top = clamp(Math.round((country === 'UK' ? 4.4 : 2.6) - standing), 1, 6);
  const now = competitionOf(sim, clubById(sim.state, m.clubId))?.tier ?? 9;
  const pool = clubsWhere(sim, country, ladder, (c) => c.tier >= Math.min(top, best) && (m.role === 'coach' || c.tier < now || !m.contract)).filter((c) => c.id !== m.clubId);
  const tier = Math.min(...pool.map((c) => competitionOf(sim, c)!.tier));
  const near = pool.filter((c) => competitionOf(sim, c)!.tier === tier);
  if (!near.length) return [];
  const rng = keyed(sim, `vacancy:${sim.state.day}`);
  const first = rng.pick(near);
  const second = rng.pick(near);
  return first === second || rng.chance(0.5) ? [first] : [first, second];
}

export const MANAGER_CARD_IDS = ['football_vacancy', 'football_sacked'] as const;

export function resolveManagerChoice(sim: Sim, card: Card, choiceId: string): { text: string; cards: Card[] } {
  const held = managerOf(sim);
  if (!held) return { text: '', cards: [] };
  const { f, m } = held;
  const club = clubById(sim.state, choiceId.replace(/^club:/, ''));
  if (card.eventId !== 'football_vacancy' || !club) return { text: 'You let the phone ring out.', cards: [] };
  appoint(sim, m, club, 'manager', 3);
  m.squad = [];
  summer(sim, m, club);
  f.clubId = club.id;
  f.club = club.name;
  takeOver(sim, f, club, leagueYear(sim, club.country));
  if (f.me) sportEvent(sim, f.me, 'appointed', `Manager of ${club.name}.`, { clubId: club.id });
  log(sim, { kind: 'milestone', title: `Manager of ${club.name}`, text: `${competitionOf(sim, club)?.name ?? 'The league'}, ${formatMoney(m.contract!.weeklyWage, { date: sim.state.day })} a week.`, significance: 4, eventId: 'football_manager' });
  return { text: `${club.name} give you a scarf, a squad of ${m.squad.length} and a list of who is injured. Nobody has told you which list is longer.`, cards: [] };
}

export function setTactics(sim: Sim, pick: string): string | undefined {
  const held = managerOf(sim);
  if (!held || held.m.role !== 'manager' || !held.m.contract) return undefined;
  if (pick in FORMATIONS) {
    held.m.formation = pick as Formation;
    return `${FORMATIONS[held.m.formation].label}. ${FORMATIONS[held.m.formation].hint}`;
  }
  if (pick in STYLES) {
    held.m.style = pick as PlayStyle;
    return `${STYLES[held.m.style].label}. ${STYLES[held.m.style].hint}`;
  }
  return undefined;
}

/** Give the post up. */
export function resignPost(sim: Sim): string | undefined {
  const held = managerOf(sim);
  if (!held?.m.contract) return undefined;
  const club = clubById(sim.state, held.m.clubId);
  held.m.contract = undefined;
  held.m.clubId = undefined;
  held.m.squad = [];
  held.f.season = undefined;
  held.m.lastCardDay = sim.state.day;
  log(sim, { kind: 'milestone', title: 'Resigned', text: `Left ${club?.name ?? 'the club'} before they could ask.`, significance: 2, eventId: 'football_resigned' });
  return `You leave ${club?.name ?? 'the club'}. The statement says mutual consent.`;
}

export const nextManaged = (f: FootballLife) => (f.season ? nextFixture(f.season) : undefined);
