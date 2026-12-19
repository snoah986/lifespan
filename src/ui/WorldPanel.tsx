/**
 * World tab: how this life has bent history (anchors.ts / worldView.ts). Shows the headlines, the anchors broken and
 * the history that therefore never happened, plus the mood of the city (unrest, crackdowns).
 */
import type { Game } from '../engine/game';
import { yearOfDay } from '../engine/calendar';
import { paperName } from '../engine/anchors';
import { crackdownActive } from '../engine/worldView';
import { CYCLE_LABELS, CYCLE_NOTES, macroState, policyRateBp } from '../world/cycles';
import { Group, PanelHead, Pill, Pills } from './kit';
import { DivergenceTimeline } from './Analytics';
import { cityName } from '../world/countries';

const DOMAIN_LABEL: Record<string, string> = { politics: 'Politics', crime: 'Underworld', fame: 'Public life', military: 'Armed forces', intelligence: 'Secret world', history: 'History' };

function unrestWord(bp: number): string {
  return bp >= 1000 ? 'Angry' : bp >= 400 ? 'Restless' : bp >= 100 ? 'Uneasy' : bp <= -300 ? 'Settled' : 'Ordinary';
}

export function WorldPanel({ game }: { game: Game }) {
  const s = game.state;
  const headlines = [...(s.headlines ?? [])].reverse().slice(0, 30);
  const anchors = s.anchorLog ?? [];
  const mood = unrestWord(s.policyModifiers.unrestBp);
  const macro = macroState(s);
  return (
    <div className="world-panel">
      <PanelHead kicker="The world" title={cityName(s.city)}>
        <Pills>
          <Pill label="Street mood" value={mood} tone={mood === 'Angry' ? 'bad' : mood === 'Restless' || mood === 'Uneasy' ? 'warn' : 'neutral'} />
          {crackdownActive(s) && <Pill value="Police crackdown" tone="bad" />}
          <Pill label="History changed" value={anchors.length} tone={anchors.length ? 'accent' : 'neutral'} />
          <Pill label="Economy" value={CYCLE_LABELS[macro.cycle]} tone={macro.cycle === 'crash' || macro.cycle === 'recession' ? 'bad' : macro.cycle === 'boom' ? 'good' : 'warn'} />
          <Pill label="Confidence" value={macro.confidence} />
          <Pill label="Rate" value={`${(policyRateBp(game.sim) / 100).toFixed(1)}%`} />
        </Pills>
      </PanelHead>
      <Group title="The economy" meta={CYCLE_LABELS[macro.cycle]} collapsible open>
        <p className="meta">{CYCLE_NOTES[macro.cycle]}</p>
        <Pills>
          <Pill label="Wages" value={`${macro.wageBp >= 0 ? '+' : ''}${macro.wageBp}bp`} tone={macro.wageBp >= 0 ? 'good' : 'bad'} />
          <Pill label="Rates" value={`${macro.rateBp >= 0 ? '+' : ''}${macro.rateBp}bp`} tone={macro.rateBp > 0 ? 'warn' : 'good'} />
          <Pill label="Property" value={`${macro.propertyBp >= 0 ? '+' : ''}${macro.propertyBp}bp`} tone={macro.propertyBp >= 0 ? 'good' : 'bad'} />
          <Pill label="Markets" value={`${macro.marketBp >= 0 ? '+' : ''}${macro.marketBp}bp`} tone={macro.marketBp >= 0 ? 'good' : 'bad'} />
          <Pill label="Business" value={`${macro.businessBp >= 0 ? '+' : ''}${macro.businessBp}bp`} tone={macro.businessBp >= 0 ? 'good' : 'bad'} />
          <Pill label="Police heat" value={`${macro.heatBp >= 0 ? '+' : ''}${macro.heatBp}bp`} tone={macro.heatBp > 0 ? 'bad' : 'good'} />
        </Pills>
      </Group>
      <DivergenceTimeline state={s} />
      <p className="meta">{anchors.length === 0 ? 'History is running as written.' : `History has gone differently ${anchors.length} time${anchors.length === 1 ? '' : 's'} because of you.`}</p>
      {anchors.length > 0 && (
        <Group title="Where you changed things" meta={`${anchors.length}`} collapsible open>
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
        </Group>
      )}
      <Group title={paperName(s.region)} meta={headlines.length ? `${headlines.length} stories` : undefined}>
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
      </Group>
    </div>
  );
}
