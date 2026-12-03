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
import { Game, hashPolicy, playToEnd } from '../src/engine/game';
import { ageOf } from '../src/engine/sim';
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
const pathTotals = { crime: 0, fame: 0, military: 0, intelligence: 0 };
const wealth: number[] = [];
const cityCounts = new Map<string, number>();

for (let i = 0; i < lives; i++) {
  const year = from + (i % (to - from + 1));
  const city = i % 2 === 0 ? 'london' : 'new_york';
  const state = createLifeState(`${seed}:${i}`, { year, city }, content, economy);
  cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  const game = playToEnd(Game.start(state, content, { economy }), hashPolicy(seed));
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
  for (const path of Object.keys(pathTotals) as (keyof typeof pathTotals)[]) pathTotals[path] += s.player.paths[path];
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
console.log(`Upper-tier paths: crime ${(pathTotals.crime / lives).toFixed(1)} · fame ${(pathTotals.fame / lives).toFixed(1)} · military ${(pathTotals.military / lives).toFixed(1)} · intelligence ${(pathTotals.intelligence / lives).toFixed(1)} (mean 0–100)`);
console.log(`Missing text:     ${(missing / lives).toFixed(2)} unresolved placeholders per life${missing ? '  ← add the missing grammar rules / data paths' : ''}`);
console.log('Causes of death:');
for (const [cause, n] of [...causes].sort((a, b) => b[1] - a[1])) console.log(`  ${cause.padEnd(30)} ${pct(n)}`);
const unused = [...content.events.keys()].filter((id) => !eventCounts.has(id));
console.log(`Content coverage: ${content.events.size - unused.length}/${content.events.size} events fired at least once`);
if (unused.length) console.log(`  never fired: ${unused.join(', ')}`);
