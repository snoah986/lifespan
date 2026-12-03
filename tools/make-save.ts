/**
 * Dev helper: build a save at a chosen point in a life, for UI testing and screenshots.
 *
 *   npx tsx tools/make-save.ts --year 1940 --age 24 --job factory_worker --out save.json
 *
 * Plays the life headlessly (hash policy) until the given age, optionally puts the player in a job, and writes the
 * save JSON. Load it in the browser build by putting it in localStorage under `lifespan-save:<id>`.
 */
import { writeFileSync } from 'node:fs';
import { loadContentDir } from '../src/content/loader';
import { createLifeState } from '../src/engine/creation';
import { Game, hashPolicy } from '../src/engine/game';
import { startJob } from '../src/systems/career';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const year = Number(arg('year', '1950'));
const age = Number(arg('age', '25'));
const job = arg('job', '');
const seed = arg('seed', `dev-${year}-${age}`);
const out = arg('out', 'save.json');

const content = loadContentDir('content');
const game = Game.start(createLifeState(seed, { year }, content), content);
const policy = hashPolicy(seed);
const clear = () => {
  while (game.currentCard) {
    const card = game.currentCard;
    if (card.choices.length > 0 && !card.outcome) game.choose(policy(card, game));
    game.acknowledge();
  }
};
while (!game.state.ended && game.age < age) {
  clear();
  game.advance('step');
}
clear();
if (game.state.ended) throw new Error(`${seed}: died at ${game.age} before reaching ${age}; try another --seed`);
if (job && game.state.player.job?.careerId !== job) {
  game.state.player.job = undefined;
  game.state.player.retired = false;
  startJob(game.sim, job);
}
writeFileSync(out, game.save());
console.log(`${out}: ${game.state.player.firstName} ${game.state.player.surname}, ${game.age}, ${game.state.player.job?.careerId ?? 'no job'}, mail ${(game.state as { mail?: unknown[] }).mail?.length ?? 0}`);
