/**
 * The Chronicle (DESIGN.md §12): the post-death, wiki-style account of a life. Built purely from the final state and
 * its log, so it can be generated headlessly (observer CLI) or shown in the UI.
 *
 * This is the ONLY place hidden traits are revealed (AGENTS.md invariant 6).
 */
import { lovesTold } from '../npc/loves';
import { carriedInWords } from '../npc/heredity';
import { fameRecord } from '../systems/fameLegacy';
import { HIDDEN_ATTRIBUTE_IDS, attributeLabel } from './attributes';
import { formatDate, yearOfDay } from './calendar';
import { formatMoney, type Money } from './money';
import { schoolLevelName } from '../systems/jobMarket';
import { ageOf, fullName, isAlive, netWorth, withArticle } from './sim';
import { describeSchooling } from './schooling';
import { ancestorsOf } from './ancestry';
import type { AncestorEvent, AncestorRecord, GameState, LogEntry, MemoryCard, Npc, SessionRecord } from './state';
import { causeLabel } from '../systems/health';
import type { PathState, PathsState } from '../paths/types';
import { byRegion, cityName, countryOfCity, regionOfCountry, type Region } from '../world/countries';

export interface ChronicleSection {
  heading: string;
  paragraphs: string[];
}

export interface ChronicleLink {
  /** The card that came back to the player. */
  title: string;
  day: number;
  /** The earlier memories that caused it, or an ancestor's event when `ancestor` is set. */
  causes: { interaction: string; day: number; age: number; npc: string; ancestor?: string; generation?: number }[];
}

export interface Chronicle {
  name: string;
  lifespan: string;
  infobox: { label: string; value: string }[];
  obituary: string;
  sections: ChronicleSection[];
  timeline: { year: number; age: number; kind: LogEntry['kind']; title: string; text: string }[];
  memoryCards: MemoryCard[];
  hiddenTraits: { id: string; label: string; value: number }[];
  /** What made them happy, the ones nobody knew included. */
  loves: { id: string; label: string; fed: string; dark: boolean }[];
  /** Said instead, when there was nothing. */
  noLoves?: string;
  causality: ChronicleLink[];
  /** Dead ancestors' key events and causes, carried across generations (A-M2-07). */
  ancestors?: AncestorRecord[];
  people: { name: string; relation: string; alive: boolean; opinion: number; nemesis: boolean }[];
  legacyMap: { name: string; relation: string; generation: number; inherited?: string }[];
  score: { total: number; breakdown: { label: string; points: number }[] };
}

const SCHOOL_NAMES: Record<string, string> = {
  primary: 'primary school',
  grammar: 'the grammar school',
  secondary_modern: 'the secondary modern',
  comprehensive: 'the local comprehensive',
  private: 'a fee-paying school',
};

const schoolWords = (state: GameState): string => {
  const kind = state.player.education.school ?? '';
  const region = regionOfCountry(countryOfCity(state.player.birthplace?.city ?? state.city));
  return kind === 'comprehensive' ? byRegion(region, { uk: 'the local comprehensive', us: 'the local public high school', de: 'the local secondary school' }) : SCHOOL_NAMES[kind] ?? '';
};

/** The papers you left school with, by their name in that country and year. */
function papers(state: GameState): string {
  const p = state.player;
  const home = countryOfCity(p.birthplace?.city ?? state.city);
  const region = regionOfCountry(home);
  const level = p.education.level;
  if (level <= 0) return 'no formal qualifications';
  return schoolLevelName(region, yearOfDay(p.birthDay) + 16, level).replace(/^(A degree|High school)/, (m) => m.toLowerCase()).replace("Bachelor's", 'a bachelor’s').replace(/^high school diploma/, 'a high school diploma');
}

const bornIn = (state: GameState): string => `${state.player.birthplace?.area ?? state.player.neighbourhood}, ${cityName(state.player.birthplace?.city ?? state.city)}`;

function relationOf(n: Npc): string {
  if (n.relation) return n.relation.replace('_', '-');
  if (n.nemesis) return 'nemesis';
  if (n.isBoss) return 'boss';
  if (n.bond !== 'acquaintance') return n.bond.replace('_', '-');
  return n.context === 'work' ? 'colleague' : n.context === 'school' ? 'schoolmate' : 'acquaintance';
}

function byKind(log: LogEntry[], kinds: LogEntry['kind'][], min = 1): LogEntry[] {
  return log.filter((l) => kinds.includes(l.kind) && l.significance >= min);
}

/** The record made on the day, before the estate was shared out; older saves only have the household figure. */
export function worthAtDeath(state: GameState): Money {
  const last = state.annals?.at(-1);
  return last && last.day === state.player.deathDay ? last.estate : netWorth(state.player);
}

export function buildChronicle(state: GameState): Chronicle {
  const p = state.player;
  const end = p.deathDay ?? state.day;
  const ageAtEnd = ageOf(p, end);
  const born = formatDate(p.birthDay, state.region);
  const died = p.deathDay !== undefined ? formatDate(p.deathDay, state.region) : undefined;
  const npcs = Object.values(state.npcs);
  const spouses = npcs.filter((n) => n.bond === 'spouse' || (n.bond === 'ex_partner' && state.log.some((l) => l.title === 'Married' && l.npcIds?.includes(n.id))));
  const children = npcs.filter((n) => n.relation === 'child');
  const jobs = state.log.filter((l) => l.title === 'New job');
  const lastJobTitle = (() => {
    const promos = state.log.filter((l) => l.eventId === 'promotion');
    const last = promos.at(-1);
    const m = last && /You are now ([^,]+),/.exec(last.text);
    if (m) return m[1]!;
    const firstJob = jobs.at(-1);
    return firstJob ? firstJob.text.replace(/^Started work as an? /, '').replace(/\.$/, '') : undefined;
  })();

  const infobox = [
    { label: 'Born', value: `${born}, ${bornIn(state)}` },
    ...(died ? [{ label: 'Died', value: `${died} (aged ${ageAtEnd})` }] : []),
    ...(p.deathCause ? [{ label: 'Cause of death', value: causeLabel(p.deathCause) }] : []),
    { label: 'Education', value: `${schoolWords(state) || 'none'}; ${papers(state)}` },
    ...(lastJobTitle ? [{ label: 'Occupation', value: lastJobTitle }] : []),
    ...(spouses.length ? [{ label: 'Spouse', value: spouses.map(fullName).join(', ') }] : []),
    { label: 'Children', value: String(children.length) },
    { label: 'Net worth at death', value: formatMoney(worthAtDeath(state), { date: end }) },
  ];

  const parents = npcs.filter((n) => n.relation === 'mother' || n.relation === 'father');
  const siblings = npcs.filter((n) => n.relation === 'sibling');
  const early: string[] = [
    `${fullName(p)} was born on ${born} in ${bornIn(state)}` +
      (parents.length ? `, to ${parents.map((n) => `${fullName(n)}${n.occupation ? `, ${/^(a|an|the) /.test(n.occupation) ? n.occupation : withArticle(n.occupation)}` : ''}`).join(', and ')}` : '') +
      '.' +
      (siblings.length ? ` ${p.pronouns === 'she' ? 'She' : 'He'} grew up with ${siblings.length} older ${siblings.length === 1 ? 'sibling' : 'siblings'}.` : ''),
  ];
  const childhood = byKind(state.log, ['event', 'karma'], 2).filter((l) => l.age < 16).slice(0, 4);
  for (const l of childhood) early.push(`At ${l.age}: ${l.text}`);

  const education: string[] = [];
  if (p.education.elevenPlus) education.push(`${p.education.elevenPlus === 'passed' ? 'Passed' : 'Failed'} the eleven-plus and went to ${schoolWords(state)}.`);
  else if (p.education.school) education.push(`Went to ${schoolWords(state)}.`);
  education.push(`Left education with ${papers(state)}.`);
  education.push(...describeSchooling(p.schooling, state.region));

  const career = byKind(state.log, ['milestone', 'system'])
    .filter((l) => ['New job', 'Promotion', 'Let Go', 'Retirement'].includes(l.title) || l.eventId === 'promotion' || l.eventId === 'dismissed' || l.eventId === 'retirement')
    .map((l) => `${yearOfDay(l.day)} (age ${l.age}): ${l.title === 'New job' ? l.text : `${l.title}. ${l.text}`}`);

  const personal = byKind(state.log, ['milestone', 'event', 'karma', 'system'], 3)
    .filter((l) => l.age >= 16 && !['New job', 'Retirement'].includes(l.title) && l.eventId !== 'promotion' && l.eventId !== 'retirement' && l.eventId !== 'death' && !l.eventId?.startsWith('session_'))
    .map((l) => `${yearOfDay(l.day)} (age ${l.age}): ${l.text}`);

  const sessionSummary = describeSessions(state.sessions ?? []);
  if (sessionSummary) career.push(sessionSummary);

  const history = byKind(state.log, ['history']).map((l) => `${yearOfDay(l.day)}, aged ${l.age}: ${l.title}.`);
  // World State: anchors this life broke, and the history that therefore never happened (anchors.ts).
  const divergence = [
    ...(state.anchorLog ?? []).map((r) => `${yearOfDay(r.day)}: ${r.note ?? `the record parts from the history books (${r.domain})`}`),
    ...(state.headlines ?? []).filter((h) => h.kind === 'counterfactual').map((h) => `${yearOfDay(h.day)}: it never happened here — "${h.title}".`),
  ];
  const pathSummary = describePaths(p.paths, state.region);
  const documentaryMoments = state.log.filter((entry) => entry.significance >= 4 && entry.eventId !== 'death').slice(-8);
  const documentary = [
    ...(pathSummary ? [pathSummary] : []),
    ...documentaryMoments.map((entry) => `${yearOfDay(entry.day)}, age ${entry.age}: ${entry.title}. ${entry.text}`),
  ];

  const fameLegacy = fameRecord(state);
  // What no page would say while they were alive.
  const blood = p.deathDay !== undefined ? carriedInWords(state) : [];
  const sections: ChronicleSection[] = [
    { heading: 'Early life', paragraphs: early },
    { heading: 'Education', paragraphs: education },
    { heading: 'Career', paragraphs: career.length ? career : ['Never held a regular job.'] },
    { heading: 'Personal life', paragraphs: personal.length ? personal : ['A quiet life, as far as the record shows.'] },
    { heading: 'Lived through', paragraphs: history.length ? history : ['Nothing that made the papers.'] },
    ...(divergence.length ? [{ heading: 'How history diverged', paragraphs: divergence }] : []),
    { heading: 'Documentary: a life in the record', paragraphs: documentary.length ? documentary : ['The record is a quiet one: no court lists, no uniform, no headlines.'] },
    ...(blood.length ? [{ heading: 'In the blood', paragraphs: blood }] : []),
    ...(fameLegacy.length ? [{ heading: 'In the public eye', paragraphs: fameLegacy }] : []),
    { heading: 'Estate record', paragraphs: [
      p.will ? `A will was signed in ${yearOfDay(p.will.signedDay)} for ${p.will.beneficiaries.length} named beneficiary${p.will.beneficiaries.length === 1 ? '' : 'ies'}.` : 'No signed will was found in the surviving papers.',
    ] },
  ];

  const memById = new Map(state.memory.map((m) => [m.id, m]));
  const ancestors = ancestorsOf(state);
  const ancestorEvents = new Map<string, { event: AncestorEvent; ancestor: AncestorRecord }>();
  const ancestorEventsByNpc = new Map<string, { event: AncestorEvent; ancestor: AncestorRecord }[]>();
  for (const ancestor of ancestors) {
    for (const event of ancestor.events) {
      ancestorEvents.set(event.id, { event, ancestor });
      for (const npcId of event.npcIds ?? []) {
        const list = ancestorEventsByNpc.get(npcId) ?? ancestorEventsByNpc.set(npcId, []).get(npcId)!;
        list.push({ event, ancestor });
      }
    }
  }
  const resolveCause = (id: string): ChronicleLink['causes'][number] | undefined => {
    const memory = memById.get(id);
    if (memory) {
      const npc = state.npcs[memory.npcId];
      return npc ? { interaction: memory.interaction, day: memory.day, age: memory.playerAge, npc: fullName(npc) } : undefined;
    }
    const prior = ancestorEvents.get(id);
    if (prior) {
      return {
        interaction: prior.event.title,
        day: prior.event.day,
        age: prior.event.age,
        npc: prior.ancestor.name,
        ancestor: prior.ancestor.name,
        generation: prior.ancestor.generation,
      };
    }
    return undefined;
  };
  const causality: ChronicleLink[] = state.log
    .filter((l) => l.causes && l.causes.length > 0)
    .map((l) => ({
      title: l.title,
      day: l.day,
      causes: l.causes!.flatMap((id) => {
        const resolved = resolveCause(id);
        return resolved ? [resolved] : [];
      }),
    }))
    .filter((link) => link.causes.length > 0);
  // Present-day milestones that touch a person (or event) from an ancestor's life link back to that ancestor's event.
  const linkedKeys = new Set(causality.map((link) => `${link.day}:${link.title}`));
  for (const entry of state.log) {
    if (entry.significance < 4) continue;
    const key = `${entry.day}:${entry.title}`;
    if (linkedKeys.has(key)) continue;
    const matches = new Map<string, { event: AncestorEvent; ancestor: AncestorRecord }>();
    for (const npcId of entry.npcIds ?? []) {
      for (const match of ancestorEventsByNpc.get(npcId) ?? []) matches.set(match.event.id, match);
    }
    if (entry.eventId) {
      for (const match of ancestorEvents.values()) {
        if (match.event.eventId === entry.eventId) matches.set(match.event.id, match);
      }
    }
    if (!matches.size) continue;
    const causes = [...matches.values()]
      .sort((a, b) => b.event.significance - a.event.significance || b.event.day - a.event.day)
      .slice(0, 3)
      .map(({ event, ancestor }) => ({
        interaction: event.title,
        day: event.day,
        age: event.age,
        npc: ancestor.name,
        ancestor: ancestor.name,
        generation: ancestor.generation,
      }));
    causality.push({ title: entry.title, day: entry.day, causes });
    linkedKeys.add(key);
  }

  const hiddenTraits = HIDDEN_ATTRIBUTE_IDS.map((id) => ({ id, label: attributeLabel(id), value: p.attributes[id] }));

  const loves = lovesTold(state, p);
  const dark = state.ordinary?.dark?.victims ?? [];
  if (dark.length) {
    const names = dark.map((v) => state.npcs[v.npcId]).filter((n) => n !== undefined).map(fullName);
    sections.push({ heading: 'What nobody knew', paragraphs: [`${names.join(', ')}. ${names.length === 1 ? 'One person' : `${names.length} people`}, and everybody who had been waiting up for them. ${state.ordinary!.dark!.caught !== undefined ? 'It was found out, in the end.' : 'It was never found out. It is written down here because it ought to be written down somewhere.'}`] });
  }

  const people = npcs
    .filter((n) => n.relation || n.bond !== 'acquaintance' || n.nemesis || state.memory.some((m) => m.npcId === n.id))
    .map((n) => ({ name: fullName(n), relation: relationOf(n), alive: isAlive(n), opinion: n.relationship, nemesis: n.nemesis }));

  // Chronicle Score (DESIGN.md §12): a rough "how much of a life was this" number, not a judgement.
  const breakdown = [
    { label: 'Years lived', points: ageAtEnd * 10 },
    { label: 'Education', points: p.education.level * 60 },
    { label: 'Career', points: state.log.filter((l) => l.eventId === 'promotion').length * 80 + (jobs.length ? 50 : 0) },
    { label: 'Family', points: spouses.length * 100 + children.length * 75 },
    { label: 'History witnessed', points: state.firedHistory.length * 5 },
    { label: 'Consequences', points: causality.length * 40 + npcs.filter((n) => n.nemesis).length * 60 },
    { label: 'Memories', points: p.memoryCards.length * 25 },
  ];
  const total = breakdown.reduce((s, b) => s + b.points, 0);

  const job = lastJobTitle ? `, ${lastJobTitle.toLowerCase()},` : '';
  const obituary =
    `${fullName(p)}${job} has died aged ${ageAtEnd}` +
    (p.deathCause ? ` ${p.deathCause}` : '') +
    `. Born in ${p.neighbourhood} in ${yearOfDay(p.birthDay)}, ${p.pronouns === 'she' ? 'she' : 'he'} ` +
    (spouses.length || children.length
      ? `is survived by ${[...spouses.filter(isAlive).map((n) => n.firstName), ...children.filter(isAlive).map((n) => n.firstName)].join(', ') || 'no one'}.`
      : 'leaves no immediate family.');

  return {
    name: fullName(p),
    lifespan: `${yearOfDay(p.birthDay)}–${p.deathDay !== undefined ? yearOfDay(p.deathDay) : ''}`,
    infobox,
    obituary,
    sections,
    timeline: state.log
      .filter((l) => l.significance >= 3 || l.kind === 'history')
      .map((l) => ({ year: yearOfDay(l.day), age: l.age, kind: l.kind, title: l.title, text: l.text })),
    memoryCards: p.memoryCards,
    hiddenTraits,
    loves,
    ...(p.loves && !loves.length ? { noLoves: p.loves.empty === 'cold' ? 'Nothing ever moved them, and they worked hard at hiding it.' : p.loves.empty === 'easy' ? 'Nothing in particular, and it never bothered them.' : 'They never did find it.' } : {}),
    causality,
    ...(ancestors.length ? { ancestors } : {}),
    people,
    legacyMap: state.legacy.map((member) => ({ name: member.name, relation: member.relation, generation: member.generation, ...(member.inherited ? { inherited: formatMoney(member.inherited, { date: end }) } : {}) })),
    score: { total, breakdown },
  };
}

/** Plain-text rendering (observer CLI, debugging, export). */
export function chronicleToText(c: Chronicle): string {
  const out: string[] = [`${c.name} (${c.lifespan})`, '='.repeat(40), c.obituary, ''];
  for (const row of c.infobox) out.push(`${row.label.padEnd(20)} ${row.value}`);
  for (const s of c.sections) out.push('', `## ${s.heading}`, ...s.paragraphs);
  if (c.causality.length) {
    out.push('', '## What came back');
    for (const link of c.causality) {
      out.push(`${link.title} ← ${link.causes.map((x) => `${x.interaction} (${x.npc}${x.ancestor ? `, an ancestor from generation ${(x.generation ?? 0) + 1}` : ''}, age ${x.age})`).join('; ')}`);
    }
  }
  if (c.ancestors?.length) {
    out.push('', '## Family record');
    for (const ancestor of c.ancestors) {
      const moments = ancestor.events.filter((event) => event.significance >= 4).slice(-5);
      if (!moments.length) continue;
      for (const event of moments) out.push(`${ancestor.name} (${yearOfDay(event.day)}, age ${event.age}): ${event.title}`);
    }
  }
  out.push('', '## Who they really were');
  for (const t of c.hiddenTraits) out.push(`${t.label.padEnd(24)} ${t.value}`);
  if (c.loves.length || c.noLoves) out.push('', '## What made them happy', ...(c.loves.length ? c.loves.map((l) => `${l.label}. ${l.fed}.`) : [c.noLoves!]));
  out.push('', `Chronicle Score: ${c.score.total}`);
  return out.join('\n');
}


/**
 * The four upper-tier tracks in prose, mentioning only those that moved. Untouched tracks say nothing; a life
 * with none returns undefined so the documentary doesn't open on a list of zeroes.
 */
export function describePaths(paths: PathsState, region: Region): string | undefined {
  const touched = (p: PathState) => p.joinedDay !== undefined || p.peakRank > 0 || p.standing > 0 || (p.convictions ?? 0) > 0;
  const parts: string[] = [];
  const crime = paths.crime;
  if (touched(crime)) {
    const convictions = crime.convictions ?? 0;
    const record = convictions >= 2 ? `${convictions} convictions` : convictions === 1 ? 'a criminal conviction' : '';
    const standing = crime.peakRank >= 4 ? `a place near the top of ${byRegion(region, { uk: 'a London firm', us: 'a New York crew', de: 'a Berlin ring' })}` : crime.peakRank >= 2 ? 'years in organised crime' : '';
    if (standing && record) parts.push(standing, record);
    else if (standing) parts.push(`${standing} that the police never quite proved`);
    else parts.push(record || 'a brush with the underworld');
  }
  const fame = paths.fame;
  if (touched(fame)) {
    const base = fame.peakRank >= 4 ? 'genuine fame' : fame.peakRank >= 2 ? 'a public profile' : 'a moment in the local paper';
    const publicLife = fame.fallen ? `${base}, and a fall from grace` : base;
    const audience = (fame.fanbase ?? 0) >= 70 ? 'a devoted audience' : (fame.fanbase ?? 0) >= 30 ? 'a following' : '';
    const attention = (fame.clout ?? 0) >= 70 ? 'high public attention' : (fame.clout ?? 0) >= 30 ? 'a run of headlines' : '';
    parts.push([publicLife, audience, attention].filter(Boolean).join(' with '));
  }
  const mil = paths.military;
  if (touched(mil)) {
    const tours = mil.deployments ?? 0;
    const base = mil.pensioned || mil.peakRank >= 3 ? 'a long military career' : mil.conscript || mil.peakRank >= 1 || tours > 0 ? 'a service record' : 'a brief time in uniform';
    const extra = mil.disability ? ' that ended with a wound' : tours > 0 ? ` with ${tours === 1 ? 'one tour' : `${tours} tours`} overseas` : '';
    parts.push(base + extra);
  }
  const intel = paths.intelligence;
  if (touched(intel)) {
    if (intel.burned) parts.push('a career in intelligence that ended abruptly, for reasons still classified');
    else if (intel.peakRank >= 3) parts.push("a career in intelligence that the files still won't discuss");
    else if (intel.peakRank >= 1 || intel.pensioned) parts.push(byRegion(region, { uk: 'years under the Official Secrets Act', us: 'years behind a security clearance', de: 'years of classified files and security vetting' }));
    else parts.push('a little quiet work for the state');
  }
  if (parts.length === 0) return undefined;
  const list = parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `The surviving records show ${list}.`;
}

/** One line on the work the player did with their own hands (played sessions), for the Career section. */
export function describeSessions(sessions: readonly SessionRecord[]): string | undefined {
  const played = sessions.filter((r) => r.played);
  if (played.length === 0) return undefined;
  const shifts = played.filter((r) => r.kind === 'shift').length;
  const other = played.length - shifts;
  const best = played.reduce((a, b) => (b.score > a.score ? b : a));
  const parts = [shifts ? `${shifts} shift${shifts === 1 ? '' : 's'}` : '', other ? `${other} other piece${other === 1 ? '' : 's'} of work` : ''].filter(Boolean);
  const finest = best.grade === 'excellent' || best.grade === 'good' ? ` The finest: ${best.label.toLowerCase()}, in ${yearOfDay(best.day)}.` : '';
  return `Saw to ${parts.join(' and ')} personally rather than leaving it to chance.${finest}`;
}
