/** Shared deterministic career loop for sports other than football. Sport rules come from content/sports packs. */
import { add, multiply, toMajor, type Money } from '../engine/money';
import { createRng } from '../engine/rng';
import { addMoney, clamp, playerAge, personSeed, weeklyWage, type Sim } from '../engine/sim';
import { dayFromIso, yearOfDay } from '../engine/calendar';
import { MONTH, YEAR, pace, tooSoon } from '../engine/pace';
import type { SportCareerState, SportEvent, SportPack } from '../contracts/sport';
import { roomFor } from './week';
import { byCountry, currencyOfCountry } from '../world/countries';

export type SportId = 'rugby_union' | 'athletics' | 'boxing' | 'handball' | 'basketball';
export type SportCareerAction = 'join' | 'train' | 'rest' | 'trial' | 'turn_pro' | 'transfer' | 'free_agency' | 'choose_event' | 'retire' | 'coach' | 'pundit' | 'business' | 'return' | 'manage' | 'tactic_fast' | 'tactic_balanced' | 'tactic_defensive' | 'team_talk' | 'recruit';

const sportNames: Record<SportId, string> = { rugby_union: 'Rugby union', athletics: 'Athletics', boxing: 'Boxing', handball: 'Handball', basketball: 'Basketball' };
const clubNames: Record<SportId, readonly string[]> = {
  rugby_union: ['Borough Rovers', 'North Quay RFC', 'Copperfield Athletic', 'Harrow Vale RFC', 'Old Millfordians', 'Severn Park', 'Westmoor RFC', 'Tyneholm Falcons'], athletics: ['East Gate Harriers', 'Mile End Striders', 'River Track Club', 'Northfield Harriers', 'Castle Hill AC'],
  boxing: ['Foundry Boxing Club', 'North Star Gym', 'Riverside Amateur Boxing', 'Dockers Hall ABC', 'St Bride’s Boxing Club'], handball: ['SV Lindenfels', 'TSV Westhafen', 'HC Eichenfeld', 'TV Rosenbach', 'SG Falkenau', 'HSV Niederwald', 'VfL Steinbrück', 'TuS Marienhof'],
  basketball: ['Lakeview Comets', 'Union City Pilots', 'North Shore Owls', 'Prairie Falls Mustangs', 'Harbor Point Mariners', 'Capitol Hill Sentinels', 'Desert Ridge Coyotes', 'Iron Valley Forge'],
};
const fictionalPlayers = ['Milo Fenwick', 'Tariq North', 'Nia Bell', 'Jules Mercer', 'Asha Ford', 'Rafi Cole', 'Lena Hart', 'Theo Vance', 'Mina Dale'];
const validIds = new Set<SportId>(['rugby_union', 'athletics', 'boxing', 'handball', 'basketball']);
const packFor = (sim: Sim, id: string): SportPack | undefined => sim.content.sports.find((p) => p.sportId === id);
const rngFor = (sim: Sim, id: string, suffix: string) => createRng(`${sim.state.seed}:sport:${personSeed(sim.state.player)}:${id}:${suffix}`, 'career');
const pushEvent = (s: SportCareerState, day: number, kind: SportEvent['kind'], text: string, value?: number) => {
  s.events.push({ id: `${s.sportId}-${day}-${s.events.length}-${kind}`, day, sportId: s.sportId, kind, personId: 'player', ...(s.clubs[0] ? { clubId: s.clubs[0].id } : {}), ...(value === undefined ? {} : { value }), text });
  if (s.events.length > 120) s.events.splice(0, s.events.length - 120);
};
const countryFor = (sim: Sim, id: SportId): 'UK' | 'US' | 'DE' => id === 'basketball' ? 'US' : id === 'handball' ? 'DE' : 'UK';

/** What each sport pays a new professional, in average weekly wages, so 1955 and 2025 both make sense. */
const PRO_PAY: Record<SportId, number> = { rugby_union: 1.5, athletics: 0.5, boxing: 1, handball: 1.4, basketball: 5 };
/** Boxing and athletics are won alone: there is no side to manage. */
const TEAM_SPORTS: ReadonlySet<string> = new Set(['rugby_union', 'handball', 'basketball']);
const wages = (sim: Sim, times: number): Money => multiply(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day), times);
const averageSkill = (c: SportCareerState): number => Object.values(c.skills).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(c.skills).length);
/** A contract's weekly pay follows how good you are when it is signed. */
const proWage = (sim: Sim, c: SportCareerState): Money => wages(sim, PRO_PAY[c.sportId as SportId] * (0.4 + (averageSkill(c) / 12) ** 2));

/** One line for a result: who it was against and how it went. */
function resultLine(c: SportCareerState, won: boolean, rng: { int(a: number, b: number): number; pick<T>(xs: readonly T[]): T }): string {
  const id = c.sportId as SportId;
  if (id === 'boxing') {
    const rival = rng.pick(fictionalPlayers);
    const round = rng.int(1, 6);
    return won ? rng.pick([`Beat ${rival} on points.`, `Stopped ${rival} in round ${round}.`]) : rng.pick([`Lost to ${rival} on points.`, `${rival} stopped you in round ${round}.`]);
  }
  if (id === 'athletics') {
    const event = (c.discipline?.kind === 'athletics' ? c.discipline.events[0] : undefined) ?? '100m';
    return won ? `Won the ${event.replace('_', ' ')} at the meet.` : `Finished ${rng.pick(['fourth', 'fifth', 'sixth', 'last'])} in the ${event.replace('_', ' ')}.`;
  }
  const rival = rng.pick(clubNames[id].filter((name) => name !== c.clubs[0]?.name));
  const [low, high, gap] = id === 'basketball' ? [82, 108, 14] : id === 'handball' ? [19, 29, 6] : [6, 24, 15];
  const less = rng.int(low!, high!);
  const more = less + rng.int(1, gap!);
  return won ? `Beat ${rival} ${more}\u2013${less}.` : `Lost to ${rival} ${less}\u2013${more}.`;
}

export function availableSports(sim: Sim): { id: SportId; label: string; available: boolean; note: string; teamSport: boolean }[] {
  return (['rugby_union', 'athletics', 'boxing', 'handball', 'basketball'] as const).map((id) => {
    const country = countryFor(sim, id);
    const atHome = sim.state.country === country;
    const age = playerAge(sim);
    const hasPack = sim.content.sports.some((pack) => pack.sportId === id);
    const allowed = id === 'boxing' ? age >= 10 : age >= 8;
    return { id, teamSport: TEAM_SPORTS.has(id), label: sportNames[id], available: atHome && allowed && hasPack, note: !hasPack ? 'This sport is not open yet.' : !atHome ? `This route is based in ${byCountry(country, { UK: 'the UK', DE: 'Germany', US: 'the US' })}.` : !allowed ? `You can start at age ${id === 'boxing' ? 10 : 8}.` : id === 'boxing' ? 'Start as an amateur. Pro bouts open at 18.' : 'Local training and trials are open.' };
  });
}

export function startSport(sim: Sim, id: SportId): string | undefined {
  if (!validIds.has(id) || sim.state.sport?.sportId === id) return undefined;
  const choice = availableSports(sim).find((x) => x.id === id);
  if (!choice?.available) return choice?.note ?? 'That sport is not open.';
  if (sim.state.sport && sim.state.sport.career?.stage !== 'retired') return 'Finish or leave your current sport first.';
  if (sim.state.player.football && !sim.state.player.football.stopped) return 'Leave football before starting another sport.';
  if (sim.state.player.paths.crime.busy === 'prison') return 'You cannot join a club from prison.';
  const why = roomFor(sim, 'sport');
  if (why) return why;
  const pack = packFor(sim, id);
  if (!pack) return 'That sport pack is missing.';
  const rng = rngFor(sim, id, 'start');
  const potential = clamp(Math.round(7 + rng.next() * 10), 5, 18);
  const skills: Record<string, number> = {};
  for (const skill of pack.skills) skills[skill.id] = clamp(Math.round(5 + rng.next() * 6), 1, 20);
  const position = rng.pick(pack.positions);
  const clubName = rng.pick(clubNames[id]);
  const clubId = `${id}_${clubName.toLowerCase().replace(/[^a-z]+/g, '_')}`;
  const amateurBoxing = id === 'boxing';
  const state: SportCareerState = {
    sportId: id, positionId: position.id, skills, potentialHidden: potential, isMainCareer: false,
    clubs: [{ id: clubId, name: clubName, city: sim.state.city, country: countryFor(sim, id), competitionId: pack.competitions.find((c) => c.country === countryFor(sim, id))?.id ?? pack.competitions[0]!.id, colours: ['#416d61', '#e8d9b5'] }], events: [],
    career: { stage: id === 'boxing' ? 'amateur' : 'grassroots', seasonYear: yearOfDay(sim.state.day), form: 50, trainingLoad: 10, season: { appearances: 0, wins: 0, losses: 0, income: { currency: sim.state.player.money.currency, units: 0n } } },
    ...(id === 'boxing' ? { discipline: { kind: 'boxing' as const, phase: 'amateur' as const, weightClass: 'Middleweight', amateurBouts: 0, proBouts: 0, wins: 0, losses: 0, draws: 0, titles: [], cumulativeDamage: 0, concussions: 0 } } : {}),
    ...(id === 'rugby_union' ? { discipline: { kind: 'rugby_union' as const, amateur: sim.state.day < dayFromIso('1995-08-26'), clubMoves: 0, internationalCaps: 0 } } : {}),
    ...(id === 'athletics' ? { discipline: { kind: 'athletics' as const, events: ['100m', '800m'], personalBests: {}, championships: [] } } : {}),
    ...(id === 'handball' ? { discipline: { kind: 'handball' as const, clubMoves: 0, nationalTeamCaps: 0 } } : {}),
    ...(id === 'basketball' ? { discipline: { kind: 'basketball' as const, route: 'school' as const, trades: 0, freeAgencyMoves: 0 } } : {}),
  };
  sim.state.sport = state;
  pushEvent(state, sim.state.day, 'signing', `Joined ${clubName} for ${sportNames[id].toLowerCase()} training.`);
  return `${clubName} took you on. Pick training, then build towards a trial.`;
}

const RETIREMENT_AGE: Record<SportId, number> = { rugby_union: 40, athletics: 45, boxing: 42, handball: 39, basketball: 40 };

export function sportAction(sim: Sim, action: SportCareerAction, arg?: string): string | undefined {
  const career = sim.state.sport;
  const progress = career?.career;
  if (!career || !progress || career.sportId === 'football') return undefined;
  const pack = packFor(sim, career.sportId);
  if (!pack) return undefined;
  const age = playerAge(sim);
  if (action === 'join') return undefined;
  if (action === 'train' || action === 'rest') {
    const why = roomFor(sim, 'sport');
    if (why) return why;
    if (progress.stage === 'retired') return 'Your playing days are over.';
    if (progress.injury && progress.injury.weeksRemaining > 0 && action === 'train') return 'Recover first. Training through this injury could make it worse.';
    const pacing = pace(sim, `sport_${career.sportId}_training`, MONTH);
    if (pacing) return pacing;
    progress.trainingLoad = clamp(progress.trainingLoad + (action === 'train' ? 15 : -24), 0, 100);
    progress.form = clamp(progress.form + (action === 'train' ? 4 : -1), 0, 100);
    if (action === 'train') {
      const key = arg && career.skills[arg] !== undefined ? arg : Object.keys(career.skills)[0]!;
      career.skills[key] = clamp((career.skills[key] ?? 1) + 0.25, 1, Math.min(20, career.potentialHidden + 1));
      const roll = rngFor(sim, career.sportId, `training:${sim.state.day}`).next();
    const strained = progress.trainingLoad > 75 && roll < 0.1;
      if (strained) progress.injury = { kind: 'muscle strain', severity: 2, weeksRemaining: 3, longTermDamage: progress.injury?.longTermDamage ?? 0 };
      return strained ? 'Training brought on a muscle strain. Rest and let it settle.' : `Training done. ${pack.skills.find((s) => s.id === key)?.label ?? 'Your game'} is sharper; your legs are carrying more load.`;
    }
    if (progress.injury) progress.injury.weeksRemaining = Math.max(0, progress.injury.weeksRemaining - 4);
    return 'You took a lighter month. Load is down.';
  }
  if (action === 'trial') {
    if (age < 14) return 'Build your game at school and the local club first.';
    if (career.sportId === 'basketball' && age < 17) return 'Keep playing for your high-school side. College calls come later.';
    if (progress.stage === 'professional') return 'You already have a professional place.';
    if (progress.injury?.weeksRemaining) return 'Get fit before you ask for a trial.';
    if (career.sportId === 'boxing' && age < 18) return 'Good amateur notice. Professional bouts must wait until you are 18.';
    if (progress.stage !== 'college') {
      const wait = pace(sim, `sport_${career.sportId}_trial`, 91);
      if (wait) return wait;
    }
    const estimate = Math.round(averageSkill(career));
    const estimateWithNoise = clamp(estimate + rngFor(sim, career.sportId, `scout:${sim.state.day}`).int(-2, 2), 1, 20);
    // Clubs take the best few in a town. College takes more; amateur sides before 1995 take anyone handy.
    const bar = career.sportId === 'basketball' && progress.stage !== 'college' && age < 20 ? 11 : 14;
    if (estimateWithNoise < bar) { progress.form = clamp(progress.form - 4, 0, 100); return 'The trial did not land. A coach liked your effort, but there is more to build.'; }
    const year = yearOfDay(sim.state.day);
    const draftAge = year >= 2006 ? 19 : 18;
    if (career.sportId === 'basketball' && age < draftAge) {
      progress.stage = 'college';
      if (career.discipline?.kind === 'basketball') { career.discipline.route = 'college'; career.discipline.collegeName ??= 'North Quay State'; }
      return 'You earned a college place. Build your game and wait for the pro draft to open.';
    }
    progress.stage = career.sportId === 'rugby_union' && sim.state.day < dayFromIso('1995-08-26') ? 'amateur' : 'trial';
    if (career.sportId === 'basketball' && career.discipline?.kind === 'basketball') {
      career.discipline.route = 'draft';
      career.discipline.draftYear = yearOfDay(sim.state.day);
      const first = estimateWithNoise >= 14;
      career.discipline.draftRound = first ? 1 : 2;
      career.discipline.draftPick = rngFor(sim, career.sportId, `draft:${sim.state.day}`).int(first ? 1 : 31, first ? 30 : 60);
    }
    if (progress.stage === 'trial') progress.stage = 'professional';
    const competition = pack.competitions.filter((c) => c.level === 'professional' && c.from <= yearOfDay(sim.state.day) && (c.to === undefined || c.to >= yearOfDay(sim.state.day))).sort((a, b) => a.tier - b.tier)[0];
    if (progress.stage === 'professional') {
      if (career.sportId !== 'athletics' && career.sportId !== 'boxing') career.contract = { clubId: career.clubs[0]!.id, role: 'first_team', weeklyWage: proWage(sim, career), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 2 };
      if (competition) career.clubs[0]!.competitionId = competition.id;
      if (career.discipline?.kind === 'rugby_union') career.discipline.amateur = false;
      if (career.discipline?.kind === 'boxing') { career.discipline.phase = 'professional'; career.discipline.promoterName = 'Marlow & Pike Promotions'; career.discipline.ranking = 100; }
      if (career.discipline?.kind === 'basketball') career.discipline.route = 'professional';
      progress.stage = 'professional';
      pushEvent(career, sim.state.day, 'signing', `Signed a first professional deal with ${career.clubs[0]!.name}.`);
      return `A professional place is yours at ${career.clubs[0]!.name}. The hard part starts now.`;
    }
    return 'You have a place on the next development squad. Keep showing up.';
  }
  if (action === 'turn_pro') {
    if (career.sportId !== 'boxing' || age < 18 || career.discipline?.kind !== 'boxing' || career.discipline.phase === 'professional') return undefined;
    career.discipline.phase = 'professional';
    progress.stage = 'professional';
    career.discipline.promoterName = 'Marlow & Pike Promotions'; career.discipline.ranking = 100;
    return 'You turned professional. A promoter can now match you for paid bouts.';
  }
  if (action === 'transfer') {
    if (career.sportId === 'athletics') return 'Athletics has no clubs buying you. Choose your training group and enter meets.';
    if (progress.stage === 'retired') return 'You need to be competing before you can move.';
    const pacing = pace(sim, `sport_${career.sportId}_move`, YEAR);
    if (pacing) return pacing;
    const choices = clubNames[career.sportId as SportId];
    const current = career.clubs[0]?.name;
    const next = rngFor(sim, career.sportId, `move:${sim.state.day}`).pick(choices.filter((name) => name !== current));
    if (!next || !career.clubs[0]) return undefined;
    career.clubs[0].name = next;
    career.clubs[0].id = `${career.sportId}_${next.toLowerCase().replace(/[^a-z]+/g, '_')}`;
    if (career.contract) career.contract.clubId = career.clubs[0].id;
    if (career.discipline?.kind === 'rugby_union') career.discipline.clubMoves++;
    if (career.discipline?.kind === 'handball') career.discipline.clubMoves++;
    if (career.discipline?.kind === 'basketball') career.discipline.trades++;
    if (career.discipline?.kind === 'boxing') career.discipline.promoterName = career.discipline.promoterName === 'Northstar Ring Promotions' ? 'Marlow & Pike Promotions' : 'Northstar Ring Promotions';
    pushEvent(career, sim.state.day, career.sportId === 'boxing' ? 'signing' : 'transfer', career.sportId === 'boxing' ? `Signed with ${career.discipline?.kind === 'boxing' ? career.discipline.promoterName : 'a new promoter'}.` : `Moved to ${next}.`);
    return career.sportId === 'basketball' ? `A new team took you on: ${next}.` : career.sportId === 'boxing' ? 'A new promoter is handling your next bout.' : `You moved to ${next}.`;
  }
  if (action === 'free_agency') {
    if (career.sportId !== 'basketball' || career.discipline?.kind !== 'basketball' || progress.stage !== 'professional') return undefined;
    const pacing = pace(sim, `sport_${career.sportId}_move`, YEAR);
    if (pacing) return pacing;
    career.discipline.freeAgencyMoves++;
    career.discipline.route = 'professional';
    const next = rngFor(sim, career.sportId, `move:${sim.state.day}`).pick(clubNames.basketball.filter((name) => name !== career.clubs[0]?.name));
    career.clubs[0]!.name = next; career.clubs[0]!.id = `basketball_${next.toLowerCase().replace(/[^a-z]+/g, '_')}`;
    career.contract = { clubId: career.clubs[0]!.id, role: 'first_team', weeklyWage: proWage(sim, career), fromDay: sim.state.day, untilDay: sim.state.day + 365 };
    return `A new team signed you in free agency: ${next}.`;
  }
  if (action === 'choose_event') {
    if (career.discipline?.kind !== 'athletics' || !['100m', '800m', 'long_jump', 'shot_put'].includes(arg ?? '')) return undefined;
    career.discipline.events = [arg!];
    return `Your next meet focus is ${arg!.replace('_', ' ')}.`;
  }
  if (action === 'manage' || action === 'coach') {
    if (progress.management) return 'You already have a team to run.';
    if (!TEAM_SPORTS.has(career.sportId)) return `${sportNames[career.sportId as SportId]} is won alone. There is no side to manage.`;
    if (age < 30 && progress.stage !== 'professional' && !career.events.some((e) => e.kind === 'signing' && e.text.startsWith('Signed'))) return 'Nobody hands a side to somebody this young who never played at the top.';
    const wait = pace(sim, `sport_${career.sportId}_dugout`, YEAR);
    if (wait) return wait;
    const rng = rngFor(sim, career.sportId, `manager:${sim.state.day}`);
    const names = [...fictionalPlayers];
    const squad = names.map((name, index) => ({ name, index, sort: rng.next() })).sort((a, b) => a.sort - b.sort).slice(0, 6).map(({ name, index }) => ({ id: `${career.sportId}-squad-${index}`, name, age: 18 + (index % 9), role: index % 3 === 0 ? 'starter' : index % 3 === 1 ? 'rotation' : 'prospect', rating: 8 + (index % 7), morale: 60 }));
    progress.stage = 'retired'; progress.retirementReason = 'moved into coaching';
    progress.management = { role: action === 'coach' ? 'coach' : 'manager', clubName: career.clubs[0]?.name ?? clubNames[career.sportId as SportId][0]!, style: 'balanced', boardSupport: 55, fanMood: 55, record: { played: 0, won: 0, lost: 0 }, squad, sackings: 0 };
    career.afterRoute = 'management'; career.contract = { clubId: career.clubs[0]?.id ?? career.sportId, role: 'manager', weeklyWage: wages(sim, action === 'coach' ? 1.1 : 1.8), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 2 };
    pushEvent(career, sim.state.day, 'appointed', `Took charge of ${progress.management.clubName}.`);
    return `You are in charge at ${progress.management.clubName}. The board wants results.`;
  }
  if (action === 'tactic_fast' || action === 'tactic_balanced' || action === 'tactic_defensive') {
    if (!progress.management) return 'You are not managing a team.';
    const pacing = pace(sim, `sport_${career.sportId}_manager_tactic`, MONTH);
    if (pacing) return pacing;
    progress.management.style = action === 'tactic_fast' ? 'fast_break' : action === 'tactic_defensive' ? 'defensive' : 'balanced';
    return `Plan changed: ${progress.management.style.replace('_', ' ')}. Results will show if it suits the squad.`;
  }
  if (action === 'team_talk') {
    if (!progress.management) return 'You are not managing a team.';
    const pacing = pace(sim, `sport_${career.sportId}_manager_talk`, MONTH);
    if (pacing) return pacing;
    for (const player of progress.management.squad) player.morale = clamp(player.morale + 8, 0, 100);
    progress.management.boardSupport = clamp(progress.management.boardSupport + 2, 0, 100);
    return 'You backed the squad. Morale is up; now they have to go and win one.';
  }
  if (action === 'recruit') {
    if (!progress.management) return 'You are not managing a team.';
    const pacing = pace(sim, `sport_${career.sportId}_manager_recruit`, MONTH);
    if (pacing) return pacing;
    if (progress.management.squad.length >= 9) return 'The squad is full. Move someone on before adding another player.';
    const index = progress.management.squad.length;
    const rng = rngFor(sim, career.sportId, `recruit:${sim.state.day}:${index}`);
    const taken = new Set(progress.management.squad.map((player) => player.name));
    const name = rng.pick(fictionalPlayers.filter((n) => !taken.has(n)));
    progress.management.squad.push({ id: `${career.sportId}-recruit-${sim.state.day}-${index}`, name, age: rng.int(18, 25), role: 'new signing', rating: rng.int(7, 16), morale: 55 });
    return `${name} joined the squad. You have ${progress.management.squad.length} players to manage.`;
  }
  if (action === 'retire') {
    if (progress.stage === 'retired') return 'You have already retired from competition.';
    progress.stage = 'retired'; progress.retirementReason = arg ?? 'chose to stop'; career.contract = undefined; career.isMainCareer = false;
    pushEvent(career, sim.state.day, 'retired', `Stopped competing: ${progress.retirementReason}.`);
    return 'You have stopped competing. Choose a next step when you are ready.';
  }
  if (['pundit', 'business', 'return'].includes(action)) {
    if (progress.stage !== 'retired') return 'Finish competing before taking a new sport route.';
    if (action === 'return') { if (age >= RETIREMENT_AGE[career.sportId as SportId]) return 'Your body has had its say. Watch from the good seats.'; progress.stage = career.sportId === 'boxing' && age >= 18 ? 'professional' : 'amateur'; progress.retirementReason = undefined; progress.management = undefined; career.contract = undefined; career.afterRoute = undefined; return 'You are back in training. The old body may not agree.'; }
    career.afterRoute = action === 'pundit' ? 'punditry' : 'business';
    return action === 'pundit' ? 'You have a regular spot talking through the sport.' : 'You put your name to a small sport business.';
  }
  return undefined;
}

/** Runs once per simulated month. The keyed roll is isolated from all other career and event rolls. */
export function tickSport(sim: Sim, monthKey: number): string[] {
  const c = sim.state.sport; const p = c?.career;
  if (!c || c.sportId === 'football' || !p) return [];
  const nowYear = Math.floor((monthKey - 1) / 12);
  const nowMonth = ((monthKey - 1) % 12) + 1;
  if (nowMonth === 1 && p.seasonYear < nowYear && p.stage !== 'retired') p.season = { appearances: 0, wins: 0, losses: 0, income: { currency: sim.state.player.money.currency, units: 0n } };
  // These careers live in one country. Leave it and the club finds somebody else.
  if (sim.state.country !== countryFor(sim, c.sportId as SportId) && (p.stage !== 'retired' || p.management)) {
    p.stage = 'retired'; p.retirementReason = 'moved abroad'; p.management = undefined; c.afterRoute = undefined; c.contract = undefined; c.isMainCareer = false;
    pushEvent(c, sim.state.day, 'retired', 'Moved abroad and left the sport behind.');
    return ['You moved abroad, and the sport stayed behind.'];
  }
  if (p.management) {
    const m = p.management;
    const rng = rngFor(sim, c.sportId, `management:${nowYear}-${nowMonth}`);
    const average = m.squad.reduce((n, player) => n + player.rating, 0) / Math.max(1, m.squad.length);
    const styleBonus = m.style === 'balanced' ? 0.06 : m.style === 'fast_break' ? 0.02 : 0.03;
    const won = rng.chance(clamp(0.24 + average / 28 + styleBonus + m.boardSupport / 500, 0.18, 0.85));
    m.record.played++;
    if (won) { m.record.won++; m.boardSupport = clamp(m.boardSupport + 3, 0, 100); m.fanMood = clamp(m.fanMood + 4, 0, 100); }
    else { m.record.lost++; m.boardSupport = clamp(m.boardSupport - 5, 0, 100); m.fanMood = clamp(m.fanMood - 6, 0, 100); }
    for (const player of m.squad) player.morale = clamp(player.morale + (won ? 2 : -3), 0, 100);
    pushEvent(c, sim.state.day, won ? 'win' : 'loss', `${won ? 'Your side won' : 'Your side lost'} under your management at ${m.clubName}.`);
    if (m.boardSupport < 20 && rng.chance(0.25)) { p.management = undefined; c.afterRoute = 'fall_from_grace'; c.contract = undefined; c.isMainCareer = false; pushEvent(c, sim.state.day, 'sacked', `The board sacked you at ${m.clubName}.`); return [`The board let you go after a run of poor results at ${m.clubName}.`]; }
    if (c.contract && sim.state.day >= c.contract.untilDay) c.contract = { ...c.contract, weeklyWage: wages(sim, 1.3 + m.boardSupport / 100), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 2 };
    if (c.contract) { addMoney(sim, multiply(c.contract.weeklyWage, 4)); }
    c.isMainCareer = Boolean(c.contract && toMajor(c.contract.weeklyWage, sim.state.day) > toMajor(weeklyWage(sim), sim.state.day));
    return [];
  }
  if (p.stage === 'retired') {
    if (c.afterRoute === 'punditry') addMoney(sim, wages(sim, 1));
    return [];
  }
  if (p.injury && p.injury.weeksRemaining > 0) p.injury.weeksRemaining = Math.max(0, p.injury.weeksRemaining - 4);
  p.trainingLoad = clamp(p.trainingLoad - 4, 0, 100);
  const rng = rngFor(sim, c.sportId, `month:${nowYear}-${nowMonth}`);
  const age = playerAge(sim);
  if (age >= RETIREMENT_AGE[c.sportId as SportId]) { p.stage = 'retired'; p.retirementReason = 'age and wear'; c.contract = undefined; c.isMainCareer = false; pushEvent(c, sim.state.day, 'retired', 'Stepped away after years of training and competition.'); return ['Your body has had enough of the top level. You have retired from competition.']; }
  const proEligible = c.sportId !== 'boxing' || age >= 18;
  const paidRugby = c.sportId !== 'rugby_union' || sim.state.day >= dayFromIso('1995-08-26');
  const professional = p.stage === 'professional' && proEligible && paidRugby;
  const earn = (amount: Money): void => { addMoney(sim, amount); p.season.income = add(p.season.income, amount); };
  if (professional && c.contract && sim.state.day >= c.contract.untilDay) {
    if (averageSkill(c) < 9 && p.form < 40) {
      c.contract = undefined; c.isMainCareer = false; p.stage = 'amateur';
      pushEvent(c, sim.state.day, 'dropped', `${c.clubs[0]?.name ?? 'The club'} let your contract run out.`);
      return ['Your club did not renew. You can keep playing, and try again.'];
    }
    c.contract = { ...c.contract, weeklyWage: proWage(sim, c), fromDay: sim.state.day, untilDay: sim.state.day + 365 * 2 };
    pushEvent(c, sim.state.day, 'signing', `Signed a new two-year deal with ${c.clubs[0]?.name ?? 'the club'}.`);
  }
  if (professional && c.contract) earn(multiply(c.contract.weeklyWage, 4));
  else if (professional && c.sportId === 'athletics' && p.form >= 75) earn(wages(sim, PRO_PAY.athletics * 4));
  const eventsInSeason = c.sportId === 'boxing' ? (nowMonth % 3 === 0 ? 1 : 0) : c.sportId === 'athletics' ? (nowMonth % 3 === 0 ? 1 : 0) : 2;
  for (const skill of packFor(sim, c.sportId)?.skills ?? []) {
    const points = packFor(sim, c.sportId)?.ageCurve ?? [];
    const point = [...points].reverse().find((x) => age >= x.age) ?? points[0];
    if (!point) continue;
    const amount = (c.skills[skill.id] ?? 1) * point.yearlyChangeBp / 10_000 / 12;
    const ceiling = point.yearlyChangeBp > 0 ? c.potentialHidden : 20;
    c.skills[skill.id] = clamp((c.skills[skill.id] ?? 1) + amount, 1, ceiling);
  }
  for (let n = 0; n < eventsInSeason; n++) {
    if (p.injury?.weeksRemaining) break;
    const damagePenalty = c.discipline?.kind === 'boxing' ? c.discipline.cumulativeDamage / 500 : 0;
    const won = rng.chance(clamp(0.35 + p.form / 250 + averageSkill(c) / 100 - damagePenalty, 0.2, 0.82));
    p.season.appearances += 1; if (won) p.season.wins += 1; else p.season.losses += 1;
    p.form = clamp(p.form + (won ? 3 : -2), 0, 100);
    if (c.sportId === 'boxing' && c.discipline?.kind === 'boxing') {
      const b = c.discipline; b.phase === 'amateur' ? b.amateurBouts++ : b.proBouts++;
      if (won) b.wins++; else b.losses++;
      b.cumulativeDamage = clamp(b.cumulativeDamage + (won ? 1 : 4), 0, 100);
      if (b.phase === 'professional') {
        // Four bouts a year have to feed a boxer; a ranked name draws a bigger gate.
        earn(wages(sim, (won ? 9 : 4) * (1 + Math.max(0, 60 - (b.ranking ?? 100)) / 12)));
        b.ranking = Math.max(1, (b.ranking ?? 100) + (won ? -3 : 2));
        if (b.wins >= 12 && b.ranking <= 20 && b.titles.length === 0) { b.titles.push('Regional title'); pushEvent(c, sim.state.day, 'trophy', 'Won a regional title after a long run of bouts.'); }
      }
      if (!won && rng.chance(0.06)) { b.concussions++; p.injury = { kind: 'head injury', severity: 4, weeksRemaining: 12, longTermDamage: b.cumulativeDamage }; }
    }
    if (c.sportId === 'athletics' && c.discipline?.kind === 'athletics') {
      const event = c.discipline.events[0] ?? '100m';
      const average = Object.values(c.skills).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(c.skills).length);
      const best = event === '100m' ? 12.6 - average * 0.125 - rng.next() * 0.25 : event === '800m' ? 150 - average * 2 - rng.next() * 3 : event === 'long_jump' ? 3 + average * 0.25 + rng.next() * 0.4 : 4 + average * 0.5 + rng.next() * 0.6;
      const prior = c.discipline.personalBests[event];
      if (prior === undefined || ((event === '100m' || event === '800m') ? best < prior : best > prior)) c.discipline.personalBests[event] = Math.round(best * 100) / 100;
    }
    pushEvent(c, sim.state.day, won ? 'win' : 'loss', resultLine(c, won, rng), Math.round(p.form));
  }
  if ((c.discipline?.kind === 'rugby_union' || c.discipline?.kind === 'handball') && age >= 18 && p.form >= 60 && averageSkill(c) >= 14 && nowMonth % 3 === 0 && rng.chance(0.4)) {
    if (c.discipline.kind === 'rugby_union') c.discipline.internationalCaps++; else c.discipline.nationalTeamCaps++;
    pushEvent(c, sim.state.day, 'call_up', 'Picked for the national side.');
  }
  p.seasonYear = nowYear;
  const oldMain = c.isMainCareer;
  const jobMajor = toMajor(weeklyWage(sim), sim.state.day) * 4;
  // A boxer or an athlete has no wage: go by what the season has paid so far.
  const sportMajor = c.contract ? toMajor(c.contract.weeklyWage, sim.state.day) * 4 : toMajor(p.season.income, sim.state.day) / nowMonth;
  c.isMainCareer = professional && sportMajor > jobMajor;
  if (c.isMainCareer !== oldMain) return [c.isMainCareer ? `Sport now pays more than your other work. You are a professional ${sportNames[c.sportId as SportId].toLowerCase()} player.` : 'Your sport pay has fallen behind your other work. It is a side career again.'];
  return [];
}

export function sportCareerView(sim: Sim) {
  const c = sim.state.sport;
  if (!c || c.sportId === 'football') return undefined;
  const pack = packFor(sim, c.sportId);
  const age = playerAge(sim);
  const currentYear = yearOfDay(sim.state.day);
  const stage = c.career?.stage;
  const level = stage === 'professional' ? 'professional' : stage === 'college' ? 'college' : 'amateur';
  const competition = pack?.competitions.filter((x) => x.level === level && x.from <= currentYear && (x.to === undefined || x.to >= currentYear)).sort((a, b) => a.tier - b.tier)[0];
  const skills = pack?.skills.map((s) => ({ label: s.label, words: [...s.words].filter((w) => w.min <= (c.skills[s.id] ?? 1)).at(-1)?.word ?? s.words[0]!.word })) ?? [];
  const country = c.contract?.weeklyWage.currency ?? currencyOfCountry(sim.state.country);
  const mean = averageSkill(c);
  const estimate = clamp(Math.round(mean + rngFor(sim, c.sportId, `estimate:${sim.state.day}`).int(-3, 3)), 1, 20);
  const scoutEstimate = estimate < 8 ? 'A scout would want more time to judge.' : estimate < 12 ? 'A scout sees a possible route, with plenty to prove.' : estimate < 16 ? 'A scout sees a real chance, but could be wrong.' : 'A scout sees top-level promise, but could be wrong.';
  return { name: pack?.name ?? c.sportId, age, stage: c.career?.stage ?? 'grassroots', form: c.career?.form ?? 0, load: c.career?.trainingLoad ?? 0, injury: c.career?.injury, club: c.clubs[0]?.name ?? 'Local club', competition: competition?.name ?? (stage === 'professional' ? 'Professional circuit' : 'Local circuit'), skills, record: c.career?.season, main: c.isMainCareer, currency: country, events: c.events.slice(-8).reverse(), discipline: c.discipline, afterRoute: c.afterRoute, scoutEstimate, management: c.career?.management, teamSport: TEAM_SPORTS.has(c.sportId), momentWait: tooSoon(sim, `sport_${c.sportId}_moment`, MONTH) };
}
