/**
 * Football — the locker room and matchday workspace.
 *
 * Deliberately spatial: a dressing-room header with form/fitness/trust dials, the live matchday brief, then the
 * existing FootballGroup for training and club decisions. Reads state and calls Game.footballAction only.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { PanelHead, Pill, Pills } from './kit';
import { FootballGroup } from './FootballPanel';
import { matchLines } from './footballLines';

function Dial({ label, value, tone = 'cyan' }: { label: string; value: number; tone?: 'cyan' | 'emerald' | 'crimson' }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`dial dial-${tone}`} title={`${label}: ${Math.round(v)}/100`}>
      <div className="dial-ring" style={{ ['--dial' as string]: `${v}%` }}>
        <span>{Math.round(v)}</span>
      </div>
      <small>{label}</small>
    </div>
  );
}

export function FootballWorkspace({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const f = game.football();
  const raw = game.state.player.football;
  const matchday = raw?.matchday;

  return (
    <div className="locker-room">
      <PanelHead kicker="Locker room" title={f.joined ? (f.club ?? 'No club yet') : 'No club yet'}>
        <Pills>
          <Pill label="Tier" value={f.tierLabel} tone="accent" />
          <Pill label="Bracket" value={f.bracket} />
          {f.role && <Pill label="Role" value={f.role} tone={f.role === 'starter' ? 'good' : 'warn'} />}
          {f.outWeeks ? <Pill label="Out" value={`${f.outWeeks} wk`} tone="bad" /> : null}
        </Pills>
      </PanelHead>

      {matchday ? (
        <section className="matchday-brief" aria-label="Matchday">
          <p className="matchday-kicker">Matchday · {matchday.comp}</p>
          <h3>vs {matchday.opponent}</h3>
          <p className="meta">
            {matchday.stakes ? `${matchday.stakes} stakes` : 'League business'}
            {matchday.knock ? ' · carrying a knock' : ' · fit'}
            {matchday.scenario ? ` · ${matchday.scenario}` : ''}
          </p>
          <p className="matchday-note">Answer the matchday card on the stage to play it. Training this week sets your legs.</p>
        </section>
      ) : (
        <section className="matchday-brief matchday-quiet" aria-label="Matchday">
          <p className="matchday-kicker">No fixture waiting</p>
          <p className="meta">Train, keep the dressing room onside, and the next team sheet picks itself.</p>
        </section>
      )}

      <div className="locker-dials">
        <Dial label="Form" value={f.form ?? 0} tone="emerald" />
        <Dial label="Fitness" value={100 - (f.fatigue ?? 0)} tone="cyan" />
        <Dial label="Trust" value={f.trust ?? 50} tone="cyan" />
        <Dial label="Mood" value={f.mood ?? 60} tone="emerald" />
        <Dial label="Scouts" value={f.buzz ?? 0} tone="crimson" />
      </div>

      <dl className="locker-record">
        <div><dt>Apps</dt><dd>{f.apps}</dd></div>
        <div><dt>Goals</dt><dd>{f.goals}</dd></div>
        <div><dt>Standouts</dt><dd>{f.standouts}</dd></div>
        <div><dt>Pay</dt><dd>{f.pay ?? '—'}</dd></div>
      </dl>

      {f.ladderNote && <p className="gate-note">{f.ladderNote}</p>}
      {note && <p className="shift-note" role="status">{note}</p>}
      <FootballGroup game={game} onChange={() => { setNote(undefined); onChange(); }} />

      {matchLines(f.recent, 5).length > 0 && (
        <section className="locker-form">
          <h3>Last matches</h3>
          <ol>
            {matchLines(f.recent, 5).map((line, i) => (
              <li key={`${i}-${line}`}>{line}</li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
