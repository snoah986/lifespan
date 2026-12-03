/**
 * Factory conveyor — the words around the game: the briefing before a shift, the HUD hint and the result card.
 * Pure (no DOM), so it can be tested headlessly and reworded without touching the host.
 */
import type { MinigamePresentation } from '../presentationTypes';
import { skinForYear } from './logic';

const GRADE_LINES = {
  excellent: 'The charge hand stops by your station, watches for a minute, and leaves without saying anything. High praise.',
  good: 'A solid shift. Nobody remarks on it, which on the line is a compliment.',
  fair: 'Not your best, not your worst. The line does not care either way.',
  poor: 'There are words with the foreman at the end of it. You nod in the right places.',
  fail: 'The rejects bin tells its own story, and the foreman has read it.',
} as const;

export const conveyorPresentation: MinigamePresentation = {
  briefing(input) {
    const skin = skinForYear(input.year);
    const item = skin.itemName[0]!.toUpperCase() + skin.itemName.slice(1);
    return {
      kicker: `Work a shift · ${skin.place}`,
      title: `${input.skin.label}, ${skin.lineName}`,
      body:
        `${item}s come down the belt. Pull the faulty ones as they pass through the gate — ${skin.faults.join(', ')} — ` +
        'and let the good ones go. If the line jams, clear it before the foreman has to. It speeds up as the shift goes on.',
      controls: [
        ['Pull', 'Space, Enter, click the belt, or A'],
        ['Clear a jam', 'J, click the lever, or X'],
        ['Pause', 'Esc or B'],
      ],
      start: 'Start the shift',
    };
  },
  hud: 'Space / A pull a fault · J / X clear a jam · Esc / B pause',
  pause: { title: 'Tea break', body: 'The belt waits. The foreman does not, for long.', resume: 'Back to the line', quit: 'Walk off the line' },
  result(r) {
    const m = r.metrics;
    return {
      kicker: r.completed ? 'End of shift' : 'Walked off',
      title: r.completed ? `A ${r.grade} shift` : 'You walked off the line',
      body: r.completed ? GRADE_LINES[r.grade] : 'Your station is covered by someone who will mention it for weeks.',
      stats: [
        ['Faults caught', `${m.caught ?? 0} of ${m.faults ?? 0}`],
        ['Let through', `${m.missed ?? 0}`],
        ['Good ones pulled', `${m.wrongPulls ?? 0}`],
        ['Jams cleared', `${m.jamsCleared ?? 0} of ${m.jams ?? 0}`],
        ['Longest clean run', `${m.bestStreak ?? 0}`],
      ],
      done: 'Clock off',
    };
  },
};
