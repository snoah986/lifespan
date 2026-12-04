/**
 * World tab: how this life has bent history (anchors.ts / worldView.ts). Shows the headlines, the anchors broken and
 * the history that therefore never happened, plus the mood of the city (unrest, crackdowns).
 */
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { paperName } from '../engine/anchors';
import { crackdownActive } from '../engine/worldView';

const DOMAIN_LABEL: Record<string, string> = { politics: 'Politics', crime: 'Underworld', fame: 'Public life', military: 'Armed forces', intelligence: 'Secret world', history: 'History' };

function unrestWord(bp: number): string {
  return bp >= 1000 ? 'Angry' : bp >= 400 ? 'Restless' : bp >= 100 ? 'Uneasy' : bp <= -300 ? 'Settled' : 'Ordinary';
}

export function WorldPanel({ game }: { game: Game }) {
  const s = game.state;
  const headlines = [...(s.headlines ?? [])].reverse().slice(0, 30);
  const anchors = s.anchorLog ?? [];
  return (
    <div className="world-panel">
      <h3>The world</h3>
      <ul className="path-facts">
        <li>Mood on the street: {unrestWord(s.policyModifiers.unrestBp)}</li>
        {crackdownActive(s) && <li>A police crackdown is on in {s.city === 'london' ? 'London' : 'New York'}.</li>}
        <li>{anchors.length === 0 ? 'History is running as written.' : `History has gone differently ${anchors.length} time${anchors.length === 1 ? '' : 's'} because of you.`}</li>
      </ul>
      {anchors.length > 0 && (
        <section>
          <h3>Where you changed things</h3>
          <ol className="career-entries">
            {anchors.map((r) => (
              <li key={r.anchor}>
                <span className="meta">
                  {yearOfDay(r.day)} · {DOMAIN_LABEL[r.domain] ?? r.domain}
                </span>
                <p>{r.note ?? 'The record parts company with the history books.'}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section>
        <h3>{paperName(s.region)}</h3>
        {headlines.length === 0 ? (
          <p className="meta">Nothing about you, or because of you, has made the papers yet.</p>
        ) : (
          <ol className="career-entries">
            {headlines.map((h, i) => (
              <li key={`${h.day}-${i}`}>
                <span className="meta">
                  {yearOfDay(h.day)} · {h.kind === 'counterfactual' ? 'What did not happen' : 'Front page'}
                </span>
                <strong>{h.title}</strong>
                <p>{h.text}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
