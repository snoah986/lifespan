// `npm run minigames` reports every minigame against docs/MINIGAME_STANDARD.md; `npm run minigames -- driving` does one.
import { spawnSync } from 'node:child_process';

const only = process.argv.slice(2).join(' ');
const run = spawnSync('npx vitest run src/minigames/standard.test.ts --silent=false', {
  shell: true, encoding: 'utf8', env: { ...process.env, MINIGAME_REPORT: '1', ...(only ? { MINIGAME: only } : {}) },
});
const lines = (run.stdout ?? '').split('\n').filter((l) => /^\S.* — \d+ of \d+$/.test(l) || /^ {2}(pass|FAIL) {2}/.test(l));
if (!lines.length) {
  console.log(only ? `No minigame is called "${only}", or it could not start.` : 'The report could not run.');
  console.log(run.stdout, run.stderr);
  process.exit(1);
}
for (const l of lines) console.log(/ — /.test(l) ? `\n${l}` : l);
process.exit(run.status ?? 1);
