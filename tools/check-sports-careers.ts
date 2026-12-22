/** Small deterministic career smoke pass for the five non-football sport packs. */
import { loadContentDir } from '../src/content/loader';
import { createLifeState } from '../src/engine/creation';
import { dayFromIso } from '../src/engine/calendar';
import { Game } from '../src/engine/game';
import { tickSport, type SportId } from '../src/systems/sportCareer';

const content = loadContentDir('content');
const cases: readonly { id: SportId; city: 'london' | 'new_york' | 'berlin' }[] = [
  { id: 'boxing', city: 'london' }, { id: 'rugby_union', city: 'london' }, { id: 'basketball', city: 'new_york' },
  { id: 'athletics', city: 'london' }, { id: 'handball', city: 'berlin' },
];
for (const { id, city } of cases) {
  const state = createLifeState(`sport-smoke-${id}`, { year: 1972, city }, content);
  state.day = dayFromIso('1990-01-01'); state.player.birthDay = dayFromIso('1972-01-01');
  state.player.education = { ...state.player.education, stage: 'finished' }; state.queue = [];
  const game = Game.start(state, content);
  const joined = game.startSport(id);
  if (!joined) throw new Error(`${id}: could not start`);
  const live = game.state;
  const retired = () => live.sport?.career?.stage === 'retired';
  for (const skill of Object.keys(live.sport!.skills)) live.sport!.skills[skill] = 18;
  if (id === 'boxing') game.sportAction('turn_pro');
  if (id !== 'rugby_union' && id !== 'boxing') game.sportAction('trial');
  for (let year = 1990; year <= 2026 && !retired(); year++) {
    if (year > 1990 && year % 2 === 0) game.sportAction('trial');
    for (let month = 1; month <= 12 && !retired(); month++) {
      live.day = dayFromIso(`${year}-${String(month).padStart(2, '0')}-15`);
      tickSport(game.sim, year * 12 + month);
    }
  }
  if (!live.sport?.career || !retired()) throw new Error(`${id}: did not reach retirement by 2026`);
  console.log(`${id}: reached retirement; ${live.sport.events.length} result and career notes, ${live.sport.career.retirementReason}`);
}
