/**
 * Job market view: which jobs the player's education has opened (pipelines.ts), why, and at what level they would
 * start; plus what in their schooling helps on the upper-tier paths. Read-only; jobs are taken from the adverts.
 */
import type { Game } from '../engine/game';
import { PATH_LABELS } from '../paths/types';
import { Group } from './kit';

export function CareerDoors({ game }: { game: Game }) {
  const doors = game.careerDoors().filter((d) => d.career.opens || d.startLevel > 0);
  const open = doors.filter((d) => d.open);
  const closed = doors.filter((d) => !d.open);
  const boosts = Object.entries(game.pathEducationBoosts()).filter(([, reasons]) => reasons.length > 0);
  if (!game.state.player.schooling && open.length === 0) return null;
  return (
    <Group title="Doors your education opened" meta={`${open.length} open`} collapsible open={open.length > 0 && open.length <= 6}>
      {open.length === 0 ? (
        <p className="meta">Nothing specialised yet: a degree, a track, a club or a sport can open particular jobs.</p>
      ) : (
        <ul className="path-facts">
          {open.map((d) => (
            <li key={d.career.id}>
              <strong>{d.career.titles[d.startLevel]}</strong> — {d.reasons.join('; ')}
              {d.startLevel > 0 && <span className="meta"> · starts above the bottom rung</span>}
            </li>
          ))}
        </ul>
      )}
      {boosts.length > 0 && (
        <ul className="path-facts">
          {boosts.map(([id, reasons]) => (
            <li key={id}>
              {PATH_LABELS[id as keyof typeof PATH_LABELS].name}: helped by {reasons.join(', ')}
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details className="sub-details">
          <summary data-nav>Still closed ({closed.length})</summary>
          <ul className="path-facts">
            {closed.map((d) => (
              <li key={d.career.id}>
                {d.career.titles[0]} — {d.reasons.join('; ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Group>
  );
}
