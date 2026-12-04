/**
 * Headless observer (DESIGN.md §16): simulate many lives with an automatic choice policy and report balance numbers.
 *
 *   npm run observe -- --lives 200 --from 1945 --to 2010 --seed demo
 *   npm run observe -- --lives 1 --chronicle        # print one full Chronicle
 */
import { loadContentDir } from '../src/content/loader';
import { dayFromYmd } from '../src/engine/calendar';
import { createLifeState } from '../src/engine/creation';
import { buildChronicle, chronicleToText } from '../src/engine/chronicle';
import { Game, hashActionPolicy, hashPolicy, hashSchoolPolicy, playToEnd } from '../src/engine/game';
import { ageOf } from '../src/engine/sim';
import { CAREERS } from '../src/data/careers';
import { causeLabel } from '../src/systems/health';
import { Economy } from '../src/world/economy';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const lives = Number(arg('lives', '100'));
const from = Number(arg('from', '1945'));
const to = Number(arg('to', '2010'));
const seed = arg('seed', 'observer');
const contentDir = arg('content', 'content');
const showChronicle = process.argv.includes('--chronicle');

const content = loadContentDir(contentDir);
const economy = new Economy(content.economics);
const started = performance.now();

const ages: number[] = [];
const causes = new Map<string, number>();
const eventCounts = new Map<string, number>();
let karma = 0;
let nemeses = 0;
let missing = 0;
let employed = 0;
let graduates = 0;
let married = 0;
let willsSigned = 0;
let descendantRecords = 0;
const PATHS = ['crime', 'fame', 'military', 'intelligence'] as const;
const pathStats = Object.fromEntries(PATHS.map((id) => [id, { joined: 0, peakSum: 0, top: 0 }])) as Record<(typeof PATHS)[number], { joined: number; peakSum: number; top: number }>;
let convicted = 0;
let imprisoned = 0;
let scandals = 0;
let deployed = 0;
let wounded = 0;
let burned = 0;
let anchors = 0;
let shiftSessions = 0;
let counterfactuals = 0;
let schooled = 0;
let crewed = 0;
const laneCounts = new Map<string, number>();
let fameWorks = 0;
let fameHits = 0;
let fameAwards = 0;
let fronted = 0;
let bribed = 0;
let informers = 0;
const opsDone = new Map<string, number>();
const pipelineJobs = new Map<string, number>();
const pipelineTitles = CAREERS.filter((c) => c.opens).flatMap((c) => c.titles.map((t) => [t.toLowerCase(), c.id] as const));
let qualifications = 0;
let sportsStars = 0;
let expelled = 0;
let honoursFirst = 0;
let reactiveEvents = 0;
let pathSessions = 0;
const wealth: number[] = [];
const cityCounts = new Map<string, number>();

for (let i = 0; i < lives; i++) {
  const year = from + (i % (to - from + 1));
  const city = i % 2 === 0 ? 'london' : 'new_york';
  const state = createLifeState(`${seed}:${i}`, { year, city }, content, economy);
  cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  const game = playToEnd(Game.start(state, content, { economy }), hashPolicy(seed), 20000, hashActionPolicy(seed), hashSchoolPolicy(seed));
  const s = game.state;
  ages.push(ageOf(s.player, s.player.deathDay ?? s.day));
  const cause = s.player.deathCause ? causeLabel(s.player.deathCause) : 'alive';
  causes.set(cause, (causes.get(cause) ?? 0) + 1);
  for (const [id, days] of Object.entries(s.eventHistory)) eventCounts.set(id, (eventCounts.get(id) ?? 0) + days.length);
  karma += s.stats.karmaEvents;
  nemeses += s.stats.nemesesCreated;
  missing += s.stats.missingText;
  if (s.log.some((l) => l.title === 'New job')) employed++;
  if (s.player.education.level === 3) graduates++;
  if (s.log.some((l) => l.title === 'Married')) married++;
  if (s.player.will) willsSigned++;
  descendantRecords += s.legacy.filter((member) => member.generation > 0).length;
  for (const id of PATHS) {
    const path = s.player.paths[id];
    if (path.joinedDay === undefined) continue;
    pathStats[id].joined++;
    pathStats[id].peakSum += path.peakRank;
    if (path.peakRank >= 4) pathStats[id].top++;
  }
  const { crime, fame, military, intelligence } = s.player.paths;
  if ((crime.convictions ?? 0) > 0) convicted++;
  if (s.log.some((l) => l.eventId === 'path_prison')) imprisoned++;
  scandals += fame.scandals ?? 0;
  if ((military.deployments ?? 0) > 0) deployed++;
  if ((military.injuries ?? 0) > 0) wounded++;
  if (intelligence.burned) burned++;
  for (const r of s.sessions ?? []) r.kind === 'shift' ? shiftSessions++ : pathSessions++;
  const held = new Set<string>();
  for (const entry of s.log) if (entry.title === 'New job') for (const [title, id] of pipelineTitles) if (entry.text.includes(` ${title}.`)) held.add(id);
  for (const id of held) pipelineJobs.set(id, (pipelineJobs.get(id) ?? 0) + 1);
  const fp = s.player.paths.fame;
  if (fp.lane) laneCounts.set(fp.lane, (laneCounts.get(fp.lane) ?? 0) + 1);
  fameWorks += fp.works?.length ?? 0;
  fameHits += (fp.works ?? []).filter((w) => w.quality >= 75).length;
  fameAwards += fp.awards ?? 0;
  const deep = s.player.paths.crime;
  if ((deep.crew?.length ?? 0) > 0) crewed++;
  if ((deep.fronts?.length ?? 0) > 0) fronted++;
  if ((deep.contacts?.length ?? 0) > 0) bribed++;
  if (s.player.flags.includes('informer')) informers++;
  for (const [op, n] of Object.entries(deep.expertise ?? {})) opsDone.set(op, (opsDone.get(op) ?? 0) + n);
  if (s.player.schooling) {
    schooled++;
    qualifications += s.player.schooling.qualifications.length;
    if (Object.values(s.player.schooling.sports).some((r) => r.level >= 4)) sportsStars++;
    if (s.player.schooling.record.expulsions > 0) expelled++;
    if (/First|summa/.test(s.player.schooling.honours ?? '')) honoursFirst++;
  }
  counterfactuals += (s.headlines ?? []).filter((h) => h.kind === 'counterfactual').length;
  reactiveEvents += Object.keys(s.eventHistory).filter((id) => id.startsWith('world_')).length;
  anchors += s.brokenAnchors.filter((a) => /^(crime_|public_|military_|intel_)/.test(a)).length;
  // Net worth at death in 2023 pounds, so lives from different eras compare.
  const end = s.player.deathDay ?? s.day;
  const wealthInGbp = economy.convert(s.player.money, 'GBP', end);
  wealth.push(Number(economy.inflate(wealthInGbp, end, dayFromYmd(2023, 7, 1), 'UK').units) / 4800);
  if (showChronicle && i === 0) console.log(chronicleToText(buildChronicle(s)), '\n');
}

const ms = performance.now() - started;
ages.sort((a, b) => a - b);
const mean = ages.reduce((a, b) => a + b, 0) / ages.length;
const pct = (n: number) => `${((n / lives) * 100).toFixed(1)}%`;

console.log(`LIFESPAN observer — ${lives} lives, born ${from}–${to}, seed "${seed}"`);
console.log(`Cities:           ${cityCounts.get('london') ?? 0} London / ${cityCounts.get('new_york') ?? 0} New York`);
console.log(`Speed:            ${(ms / lives).toFixed(1)} ms per life (${(ms / 1000).toFixed(1)} s total)`);
console.log(`Lifespan:         mean ${mean.toFixed(1)}, median ${ages[Math.floor(ages.length / 2)]}, min ${ages[0]}, max ${ages.at(-1)}`);
console.log(`Ever employed:    ${pct(employed)}   graduates: ${pct(graduates)}   ever married: ${pct(married)}`);
wealth.sort((a, b) => a - b);
const q = (f: number) => `£${Math.round(wealth[Math.floor(f * (wealth.length - 1))]!).toLocaleString('en-GB')}`;
console.log(`Net worth at death (2023 £): median ${q(0.5)}, 10th pct ${q(0.1)}, 90th pct ${q(0.9)}`);
console.log(`Karma events:     ${(karma / lives).toFixed(2)} per life   nemeses: ${(nemeses / lives).toFixed(2)} per life`);
console.log(`Legacy records:   ${(descendantRecords / lives).toFixed(2)} descendants per life   wills: ${pct(willsSigned)}`);
console.log(`Upper-tier paths: ${PATHS.map((id) => `${id} ${pct(pathStats[id].joined)} (mean peak ${pathStats[id].joined ? (pathStats[id].peakSum / pathStats[id].joined).toFixed(1) : '–'}, top ${pathStats[id].top})`).join(' · ')}`);
console.log(`Path outcomes:    convicted ${pct(convicted)} · released from prison ${pct(imprisoned)} · scandals ${(scandals / lives).toFixed(2)}/life · deployed ${pct(deployed)} · wounded ${pct(wounded)} · burned ${burned} · divergence anchors ${(anchors / lives).toFixed(2)}/life`);
console.log(`School life:      ${pct(schooled)} have a school record · ${(qualifications / Math.max(1, schooled)).toFixed(2)} qualifications each · academy/varsity sport ${pct(sportsStars)} · expelled ${pct(expelled)} · firsts/summa ${pct(honoursFirst)}`);
console.log(`Pipeline jobs:    ${[...pipelineJobs].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} ${pct(n)}`).join(' · ') || 'none'}`);
console.log(`Crime depth:      crew ${pct(crewed)} · fronts ${pct(fronted)} · officials paid ${pct(bribed)} · informers ${pct(informers)} · ops ${[...opsDone].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => `${id} ${(n / lives).toFixed(2)}`).join(' ')}`);
console.log(`Fame depth:       lanes ${[...laneCounts].map(([id, n]) => `${id} ${pct(n)}`).join(' · ') || 'none'} · ${(fameWorks / lives).toFixed(2)} works (${(fameHits / lives).toFixed(2)} hits) · ${(fameAwards / lives).toFixed(2)} awards per life`);
console.log(`World state:      ${(counterfactuals / lives).toFixed(2)} counterfactual headlines · ${(reactiveEvents / lives).toFixed(2)} anchor-reactive events per life`);
console.log(`Sessions:         ${(pathSessions / lives).toFixed(2)} path sessions per life, auto-resolved (played shifts: ${shiftSessions})`);
console.log(`Missing text:     ${(missing / lives).toFixed(2)} unresolved placeholders per life${missing ? '  ← add the missing grammar rules / data paths' : ''}`);
console.log('Causes of death:');
for (const [cause, n] of [...causes].sort((a, b) => b[1] - a[1])) console.log(`  ${cause.padEnd(30)} ${pct(n)}`);
const unused = [...content.events.keys()].filter((id) => !eventCounts.has(id));
console.log(`Content coverage: ${content.events.size - unused.length}/${content.events.size} events fired at least once`);
if (unused.length) console.log(`  never fired: ${unused.join(', ')}`);
