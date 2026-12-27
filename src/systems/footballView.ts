/**
 * What the Football page shows, read straight from state: the next real fixture, results, the table, skills in words,
 * and the tabs that have been reached. Nothing here is invented for the screen, and nothing hidden leaves the engine.
 *
 * Pure: reads only.
 */
import { formatDate, yearOfDay } from '../engine/calendar';
import { formatMoney } from '../engine/money';
import { playerAge, type Sim } from '../engine/sim';
import type { FootballLife } from '../engine/state';
import { byRegion } from '../world/countries';
import { clubById, competitionOf, footballPack, levelStandard } from './footballClubs';
import { ATTITUDES, ability, skillIds } from './footballCore';
import { FORMATIONS, STYLES, boardWord, eleven, qualityWord } from './footballManager';
import { COMP_WORD, moodOf, roleOf, scoreLine, trustOf, type Role } from './footballMatch';
import { TRAINING, averageWage, canJoinFootball, football, footballScoutingRoutes, ordinalPlace, positionLocked, schoolFixturesOpen, trialBar, type FootballTrialRoute, type TrainingFocus } from './football';
import { ageBracket, ladderNote, tierLabel, tierPay, type FootballTier } from './footballWords';
import { nextFixture, seasonLabel, tableOf, tieBreak, type TableRow } from './footballSeason';
import { AGENTS, personName, ruleFor, transferBlocked, windowOpen, type TransferAsk } from './footballTransfers';
import type { FootballClub, OwnMatch, Season, SeasonRecord, TransferRecord } from './footballTypes';
import { multiply } from '../engine/money';

export type FootballTab = 'matches' | 'training' | 'contract' | 'transfers' | 'media' | 'squad';

export interface FootballView {
  joined: boolean;
  canJoin?: string;
  club?: string;
  tier?: FootballTier;
  tierLabel?: string;
  bracket: string;
  pay?: string;
  focus?: TrainingFocus;
  doubleUp?: boolean;
  schoolOpen: boolean;
  outWeeks?: number;
  apps: number;
  goals: number;
  recent: string[];
  stopped?: string;
  /** Why the ladder stops here, when the era closes it. */
  ladderNote?: string;
  /** Why scouts won't call right now (police heat, a caution, exhaustion), in one line. */
  trialBar?: string;
  /** Routes to a trial; no hidden potential is included. */
  scoutingRoutes?: FootballTrialRoute[];
  role?: Role;
  rival?: string;
}

/** The short view: what other screens need to know. */
export function footballView(sim: Sim): FootballView {
  const raw = sim.state.player.football;
  const f = football(sim);
  const age = playerAge(sim);
  const base = { bracket: ageBracket(age), schoolOpen: schoolFixturesOpen(sim), apps: raw?.apps ?? 0, goals: raw?.goals ?? 0, recent: raw?.recent ?? [] };
  if (!f) return { ...base, joined: false, canJoin: canJoinFootball(sim), ...(raw?.stopped ? { stopped: raw.stopped.reason } : {}) };
  const note = ladderNote(sim);
  const bar = trialBar(sim, f);
  return {
    ...base,
    joined: true,
    club: f.club,
    tier: f.tier,
    tierLabel: f.tier === 4 && f.me && !f.me.fullTime && f.me.contract ? 'Top division, part-time' : tierLabel(sim, f.tier),
    pay: payLine(sim, f),
    focus: f.focus,
    doubleUp: f.doubleUp,
    outWeeks: Math.ceil(f.outDays / 7),
    ...(note ? { ladderNote: note } : {}),
    ...(bar ? { trialBar: bar } : {}),
    scoutingRoutes: footballScoutingRoutes(sim),
    ...(f.tier >= 2 ? { role: roleOf(f) } : {}),
    ...(f.rival ? { rival: f.rival.name } : {}),
  };
}

function payLine(sim: Sim, f: FootballLife): string {
  const pay = tierPay(sim, f.tier);
  const wage = f.me?.contract?.weeklyWage ?? (pay.share > 0 ? multiply(averageWage(sim), pay.share) : undefined);
  return wage && wage.units > 0n ? `${pay.line} · ${formatMoney(wage, { date: sim.state.day })} a week` : pay.line;
}

// ---------------------------------------------------------------------------------------------------------------------
// The page

export interface ClubFace {
  id: string;
  name: string;
  colours: [string, string];
}

export interface FixtureView {
  title: string;
  home: ClubFace;
  away: ClubFace;
  date: string;
  comp: string;
  ground: string;
  /** Where the two sides stand, once anybody has played. */
  standing?: string;
  /** The match is on the card in front of you. */
  now: boolean;
}

export interface ResultView {
  key: string;
  date: string;
  comp: string;
  opponent: string;
  home: boolean;
  score: string;
  line: string;
  outcome: 'won' | 'drew' | 'lost';
  you: string;
}

export interface TableView {
  name: string;
  season: string;
  rows: (TableRow & { name: string; position: number; you: boolean; zone?: 'up' | 'down' | 'top'; spread: string })[];
  spreadLabel: string;
  note: string;
}

export interface Option<T extends string> {
  id: T;
  label: string;
  hint: string;
  on: boolean;
}

export interface FootballPageView {
  club?: ClubFace & { town: string; ground: string; division: string };
  tabs: { id: FootballTab; label: string }[];
  next?: FixtureView;
  results: ResultView[];
  /** The results shown are from the end of last season: this one has not started. */
  oldResults?: boolean;
  table?: TableView;
  /** How you are, in words. */
  self: { label: string; word: string; tone: 'good' | 'bad' | 'neutral' }[];
  skills: { id: string; label: string; word: string }[];
  positions: { options: Option<string>[]; locked?: string };
  focuses: Option<TrainingFocus>[];
  attitudes: Option<keyof typeof ATTITUDES>[];
  contract?: { lines: { label: string; value: string }[]; note?: string };
  transfers?: { stance?: string; story?: string; window: string; rule: string; agent?: { name: string; npcId: string; label: string; line: string; cut: string }; asks: { id: TransferAsk; label: string; hint: string; blocked?: string }[]; history: (TransferRecord & { date: string; feeText: string })[] };
  media?: { cuttings: { key: string; date: string; text: string }[]; interview: { id: string; label: string; hint: string }[]; blocked?: string };
  seasons: SeasonRecord[];
  manager?: ManagerView;
}

export interface ManagerView {
  role: 'coach' | 'manager';
  club?: string;
  between: boolean;
  board?: string;
  wage?: string;
  record: string;
  trophies: string[];
  formations: Option<string>[];
  styles: Option<string>[];
  squad: { name: string; age: number; pos: string; word: string; starts: boolean }[];
  short?: string;
  note?: string;
}

const face = (sim: Sim, id: string): ClubFace => {
  const c = clubById(sim.state, id);
  return { id, name: c?.name ?? 'Unknown', colours: c?.colours ?? ['#888', '#eee'] };
};

function fixtureView(sim: Sim, season: Season, pending: boolean, age: number): FixtureView | undefined {
  const f = nextFixture(season);
  if (!f) return undefined;
  const us = face(sim, season.own);
  const them = face(sim, f.opponentId);
  const homeClub = clubById(sim.state, f.home ? season.own : f.opponentId)!;
  const table = season.scores.length ? tableOf(season) : undefined;
  const at = (id: string) => (table ? table.findIndex((r) => r.clubId === id) + 1 : 0);
  const theirs = at(f.opponentId);
  const comp = f.comp === 'cup' ? `${season.cup!.name}, ${f.note}` : season.name;
  return {
    title: f.home ? `${us.name} v ${them.name}` : `${them.name} v ${us.name}`,
    home: f.home ? us : them,
    away: f.home ? them : us,
    date: formatDate(f.day, sim.state.region),
    comp,
    ground: season.kind === 'league' || age >= 18 ? homeClub.ground : `${homeClub.ground}, pitch two`,
    ...(theirs ? { standing: `You are ${ordinalPlace(at(season.own))}. ${them.name} are ${ordinalPlace(theirs)}.` } : f.comp === 'cup' && clubById(sim.state, f.opponentId)?.competitionId ? { standing: `${them.name} play in the ${competitionOf(sim, clubById(sim.state, f.opponentId))?.name}.` } : {}),
    now: pending,
  };
}

function resultView(sim: Sim, m: OwnMatch, i: number): ResultView {
  const scored = [m.goals ? `${m.goals} goal${m.goals > 1 ? 's' : ''}` : '', m.assists ? `${m.goals ? 'set up' : 'Set up'} ${m.assists}` : ''].filter(Boolean).join(', ');
  return {
    key: `${m.day}-${m.comp}-${i}`,
    date: formatDate(m.day, sim.state.region),
    comp: m.comp === 'cup' ? m.note ?? 'Cup' : COMP_WORD[m.comp],
    opponent: m.opponent,
    home: m.home,
    score: `${m.gf}–${m.ga}`,
    line: scoreLine(m),
    outcome: m.gf > m.ga ? 'won' : m.gf < m.ga ? 'lost' : 'drew',
    you: m.rating === undefined ? 'Did not play' : `${ratingWord(m.rating)}${scored ? `. ${scored}` : ''}`,
  };
}

export const ratingWord = (r: number): string => (r >= 8.5 ? 'Best on the pitch' : r >= 7.5 ? 'Played well' : r >= 6.5 ? 'Did your job' : r >= 5.5 ? 'Quiet game' : 'One to forget');

export function tableView(sim: Sim, season: Season): TableView {
  const rows = tableOf(season);
  const average = tieBreak(season) === 'average';
  const rule = { two: 'Two points for a win.', three: 'Three points for a win.', six_bonus: 'Six points for a win, three for a draw, and up to three more for goals.' }[season.pointsRule];
  const moves = [season.up ? `Top ${season.up === 1 ? 'side goes' : `${season.up} go`} up` : '', season.down ? `bottom ${season.down === 1 ? 'side goes' : `${season.down} go`} down` : ''].filter(Boolean).join(', ');
  return {
    name: season.name,
    season: seasonLabel(season),
    spreadLabel: average ? 'GAv' : 'GD',
    note: `${rule}${moves ? ` ${moves[0]!.toUpperCase()}${moves.slice(1)}.` : ''}`,
    rows: rows.map((r, i) => ({
      ...r,
      name: face(sim, r.clubId).name,
      position: i + 1,
      you: r.clubId === season.own,
      spread: average ? (r.goalsFor / Math.max(1, r.goalsAgainst)).toFixed(2) : `${r.goalsFor - r.goalsAgainst > 0 ? '+' : ''}${r.goalsFor - r.goalsAgainst}`.replace('-', '−'),
      ...(i < season.up ? { zone: 'up' as const } : season.down && i >= rows.length - season.down ? { zone: 'down' as const } : i === 0 ? { zone: 'top' as const } : {}),
    })),
  };
}

const pick = (v: number, words: readonly [number, string][]): string => words.find(([min]) => v >= min)?.[1] ?? words.at(-1)![1];

function selfWords(f: FootballLife): FootballPageView['self'] {
  const tone = (v: number, good: number, bad: number) => (v >= good ? 'good' : v < bad ? 'bad' : 'neutral') as 'good' | 'bad' | 'neutral';
  const out: FootballPageView['self'] = [
    { label: 'Form', word: pick(f.form, [[75, 'Everything is coming off'], [58, 'In good form'], [42, 'Steady'], [28, 'Patchy'], [0, 'Nothing is coming off']]), tone: tone(f.form, 58, 42) },
    f.outDays > 0
      ? { label: 'Legs', word: `Out for about ${Math.max(1, Math.round(f.outDays / 7))} more week${Math.round(f.outDays / 7) > 1 ? 's' : ''}`, tone: 'bad' }
      : { label: 'Legs', word: pick(f.fatigue, [[80, 'Running on empty'], [55, 'Heavy'], [30, 'A bit tired'], [0, 'Fresh']]), tone: tone(100 - f.fatigue, 70, 45) },
  ];
  if (f.tier < 4) out.push({ label: 'Scouts', word: pick(f.buzz, [[60, 'Asking about you by name'], [35, 'Turning up now and then'], [12, 'One has heard of you'], [0, 'Nobody watching yet']]), tone: tone(f.buzz, 35, 0) });
  if (f.tier >= 2) {
    out.push({ label: 'Your place', word: { starter: 'In the first eleven', rotation: 'In and out of the side', bench: 'On the bench' }[roleOf(f)], tone: { starter: 'good', rotation: 'neutral', bench: 'bad' }[roleOf(f)] as 'good' | 'bad' | 'neutral' });
    out.push({ label: 'The manager', word: pick(trustOf(f), [[75, 'Builds the side around you'], [55, 'Trusts you'], [35, 'Has not decided about you'], [0, 'Looks past you']]), tone: tone(trustOf(f), 55, 35) });
    out.push({ label: 'Dressing room', word: pick(moodOf(f), [[75, 'Would run through a wall for you'], [50, 'Glad you are there'], [30, 'Quiet when you walk in'], [0, 'Against you']]), tone: tone(moodOf(f), 50, 30) });
  }
  return out;
}

export function skillWord(sim: Pick<Sim, 'content'>, id: string, level: number): string {
  const words = footballPack(sim)?.skills.find((s) => s.id === id)?.words ?? [];
  return [...words].reverse().find((w) => level >= w.min)?.word ?? words[0]?.word ?? 'Untested';
}

export function footballPage(sim: Sim): FootballPageView {
  const s = sim.state;
  const f = s.player.football;
  const me = f?.me;
  const empty: FootballPageView = { tabs: [], results: [], self: [], skills: [], positions: { options: [] }, focuses: [], attitudes: [], seasons: me?.seasons ?? [] };
  if (!f) return empty;
  const managing = f.stopped ? f.after?.manager : undefined;
  if (f.stopped && !managing) return { ...empty, tabs: [] };
  const season = f.season;
  const club = clubById(s, managing ? managing.clubId : f.clubId);
  const comp = competitionOf(sim, club);
  const age = playerAge(sim);
  const old = !season?.matches.length && !managing && Boolean(me?.lastResults?.length);
  const played = old ? me!.lastResults! : season?.matches ?? [];
  const view: FootballPageView = {
    ...empty,
    ...(club ? { club: { ...face(sim, club.id), name: managing ? club.name : f.club, town: club.ground, ground: club.ground, division: season?.name ?? comp?.name ?? '' } } : {}),
    ...(old ? { oldResults: true } : {}),
    results: played.slice(-6).reverse().map((m, i) => resultView(sim, m, i)),
    ...(season ? { next: fixtureView(sim, season, Boolean(f.matchday), age), table: tableView(sim, season) } : {}),
  };
  if (managing) {
    view.manager = managerView(sim, f, club);
    view.tabs = managing.role === 'manager' && managing.contract ? [{ id: 'matches', label: 'Matches' }, { id: 'squad', label: 'Squad and tactics' }] : [{ id: 'matches', label: 'Coaching' }];
    if (me) view.media = { cuttings: cuttings(sim, me.events), interview: [] };
    return view;
  }
  if (!me) return view;
  const senior = f.tier >= 2 && f.tier !== 3 && age >= 16;
  view.tabs = [
    { id: 'matches', label: 'Matches' },
    { id: 'training', label: 'Training' },
    ...(me.contract && me.contract.weeklyWage.units > 0n ? [{ id: 'contract' as const, label: 'Contract' }] : []),
    ...(senior && me.contract ? [{ id: 'transfers' as const, label: 'Transfers' }] : []),
    ...(f.tier === 4 || me.events.some((e) => e.kind === 'transfer_rumour') ? [{ id: 'media' as const, label: 'Media' }] : []),
  ];
  view.self = selfWords(f);
  view.skills = skillIds(sim).map((id) => ({ id, label: footballPack(sim)?.skills.find((x) => x.id === id)?.label ?? id, word: skillWord(sim, id, me.skills[id] ?? 1) }));
  const positions = footballPack(sim)?.positions ?? [];
  view.positions = { options: positions.map((p) => ({ id: p.id, label: p.label, hint: p.keySkills.map((k) => footballPack(sim)!.skills.find((x) => x.id === k)?.label.toLowerCase() ?? k).join(', '), on: p.id === me.positionId })), locked: positionLocked(sim) };
  view.focuses = (Object.keys(TRAINING) as TrainingFocus[]).map((id) => ({ id, label: TRAINING[id].label, hint: TRAINING[id].hint, on: f.focus === id }));
  view.attitudes = (Object.keys(ATTITUDES) as (keyof typeof ATTITUDES)[]).map((id) => ({ id, label: ATTITUDES[id].label, hint: ATTITUDES[id].hint, on: me.attitude === id }));
  if (view.tabs.some((t) => t.id === 'contract')) view.contract = contractView(sim, f);
  if (view.tabs.some((t) => t.id === 'transfers')) view.transfers = transfersView(sim, f, club);
  if (view.tabs.some((t) => t.id === 'media')) view.media = { cuttings: cuttings(sim, me.events), interview: INTERVIEWS, blocked: interviewBlocked(sim) };
  return view;
}

function contractView(sim: Sim, f: FootballLife): FootballPageView['contract'] {
  const me = f.me!;
  const c = me.contract!;
  const s = sim.state;
  const day = { date: s.day };
  const lines = [
    { label: 'Club', value: c.onLoanFrom ? `${f.club}, on loan from ${clubById(s, c.onLoanFrom)?.name ?? 'your own club'}` : f.club },
    { label: 'Terms', value: me.fullTime ? 'Full-time professional' : c.role === 'scholar' ? 'Scholar' : c.role === 'youth' ? 'Youth terms' : 'Part-time' },
    { label: 'Wage', value: `${formatMoney(c.weeklyWage, day)} a week before tax` },
    ...(me.agent ? [{ label: 'Agent', value: `${personName(s.npcs[me.agent.npcId]) ?? 'Your agent'} takes ${me.agent.cutBp / 100}%` }] : []),
    { label: 'Until', value: formatDate(c.untilDay, s.region) },
    ...(c.releaseClause ? [{ label: 'Release clause', value: formatMoney(c.releaseClause, day) }] : []),
    ...(f.contract?.minutes ? [{ label: 'Promise', value: 'Regular games' }] : []),
  ];
  return { lines, note: me.fullTime ? 'This is your job. The wage goes through the household accounts with everything else.' : 'Not enough to live on. You can keep a day job beside it.' };
}

function transfersView(sim: Sim, f: FootballLife, club: FootballClub | undefined): NonNullable<FootballPageView['transfers']> {
  const me = f.me!;
  const s = sim.state;
  const target = clubById(s, me.story?.toClubId);
  const agent = me.agent;
  const rule = [ruleFor(sim, 'transfer'), ruleFor(sim, 'free_agency')].filter(Boolean).map((r) => r!.note).join(' ');
  const asks: { id: TransferAsk; label: string; hint: string }[] = [
    { id: 'request_transfer', label: 'Ask to leave', hint: 'In writing. Bids get likelier; the manager gets colder.' },
    { id: 'request_loan', label: 'Ask for a loan', hint: 'Games somewhere smaller until the end of the season.' },
    { id: 'commit', label: 'Say you are staying', hint: 'The manager likes it. The rumours stop for a while.' },
    { id: 'leak', label: 'Talk to the paper', hint: 'As "a friend of the player". It may start something. It may be traced.' },
    { id: 'find_club', label: 'Ask your agent to find a club', hint: 'Depends on the agent, and on whether they like you.' },
    { id: 'strike', label: 'Refuse to train', hint: 'Forces it, more or less. Two weeks’ wages, and nobody saves you a seat.' },
    { id: 'hire_agent', label: 'Find an agent', hint: 'Somebody to argue about money, for some of the money.' },
    { id: 'sack_agent', label: 'Sack your agent', hint: 'They keep your number. And a grudge.' },
  ];
  return {
    ...(me.stance ? { stance: { wants_out: `${f.club} know you want to leave.`, wants_loan: 'You have asked to go out on loan.', staying: 'You have said you are staying.' }[me.stance] } : {}),
    ...(target ? { story: { rumour: `${target.name} are said to be watching you.`, bid: `${target.name} have made a bid.`, terms: `You are talking terms with ${target.name}.`, medical: `A medical at ${target.name} is booked.` }[me.story!.stage] } : {}),
    window: windowOpen(sim) ? 'Clubs can buy now.' : 'The market is closed until the next window.',
    rule,
    ...(agent ? { agent: { name: personName(s.npcs[agent.npcId]) ?? 'Your agent', npcId: agent.npcId, label: AGENTS[agent.kind].label, line: AGENTS[agent.kind].line, cut: `${agent.cutBp / 100}% of your wage` } } : {}),
    asks: asks.filter((a) => (a.id === 'sack_agent' || a.id === 'find_club' ? Boolean(agent) : a.id === 'hire_agent' ? !agent && me.fullTime : a.id === 'strike' ? me.stance === 'wants_out' : a.id === 'leak' ? me.fullTime : true)).map((a) => ({ ...a, blocked: transferBlocked(sim, a.id) })),
    history: [...me.transfers].reverse().map((t) => ({ ...t, date: String(yearOfDay(t.day)), feeText: t.kind === 'loan' ? 'loan' : t.fee ? `${formatMoney(t.fee, { date: t.day })}${t.addOns ? ' and add-ons' : ''}` : t.kind === 'youth' ? 'signed' : 'free' })),
  };
}

const cuttings = (sim: Sim, events: readonly { id: string; day: number; text: string }[]) => [...events].reverse().slice(0, 12).map((e) => ({ key: e.id, date: formatDate(e.day, sim.state.region), text: e.text }));

const INTERVIEWS = [
  { id: 'praise', label: 'Talk about the team', hint: 'Credit to the others. The dressing room likes it; the paper runs it on page nine.' },
  { id: 'self', label: 'Talk about yourself', hint: 'Scouts and headline writers prefer it. The dressing room does not.' },
  { id: 'honest', label: 'Say what you think', hint: 'About the pitch, the tactics, the pies. It goes one way or the other.' },
];

export function interviewBlocked(sim: Sim): string | undefined {
  const f = football(sim);
  if (!f?.me) return 'Nobody has asked.';
  const last = f.me.lastInterviewDay;
  return last !== undefined && sim.state.day - last < 30 ? 'You were in the paper this month already.' : undefined;
}

function managerView(sim: Sim, f: FootballLife, club: FootballClub | undefined): ManagerView {
  const m = f.after!.manager!;
  const xi = eleven(m);
  const comp = competitionOf(sim, club);
  const level = club && comp ? levelStandard(club.country, club.ladder, comp) : 12;
  const r = m.record;
  const on = Boolean(m.contract);
  return {
    role: m.role,
    ...(club ? { club: club.name } : {}),
    between: !on,
    ...(on && m.role === 'manager' ? { board: boardWord(m) } : {}),
    ...(m.contract ? { wage: `${formatMoney(m.contract.weeklyWage, { date: sim.state.day })} a week, until ${yearOfDay(m.contract.untilDay)}` } : {}),
    record: r.played ? `${r.played} matches in charge: ${r.won} won, ${r.drawn} drawn, ${r.lost} lost.` : 'No matches in charge yet. Any results on the sheet are the last manager’s.',
    trophies: m.trophies,
    formations: Object.entries(FORMATIONS).map(([id, x]) => ({ id, label: x.label, hint: x.hint, on: m.formation === id })),
    styles: Object.entries(STYLES).map(([id, x]) => ({ id, label: x.label, hint: x.hint, on: m.style === id })),
    squad: [...m.squad].sort((a, b) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) || b.quality - a.quality).map((p) => ({ name: p.name, age: p.age, pos: p.pos, word: qualityWord(p.quality, level), starts: xi.players.includes(p) })),
    ...(xi.short.length ? { short: `Not enough fit ${xi.short.map((x) => `${x}s`).join(' or ')} for this shape.` } : {}),
    ...(!on ? { note: m.sackings >= 3 ? 'Three sackings. The phone has stopped.' : 'Between clubs. A chair usually comes free within a year or so.' } : m.role === 'coach' ? { note: `You run the under-18s at ${club?.name}. After a year or two, managers’ jobs start to come up.` } : {}),
  };
}
const ORDER = ['keeper', 'defender', 'midfielder', 'forward'];

/** What the ability is worth to the rest of the game, in one word (never a number on screen). */
export function standingWord(sim: Sim): string | undefined {
  const f = football(sim);
  const club = clubById(sim.state, f?.clubId);
  const comp = competitionOf(sim, club);
  return f?.me && club && comp ? qualityWord(ability(sim, f.me), levelStandard(club.country, club.ladder, comp)) : undefined;
}

export const footballWord = (sim: Sim): string => byRegion(sim.state.region, { uk: 'Football', us: 'Soccer', de: 'Football' });
