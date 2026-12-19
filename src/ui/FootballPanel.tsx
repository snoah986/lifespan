/**
 * Football (src/systems/football.ts): join a club from U6, one tap for the week's training, club-only or club and
 * school, and the season at a glance. Matchdays, trials and setbacks arrive as cards on the main stage.
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { TRAINING, type TrainingFocus } from '../systems/football';
import { Action, Group, Meter, Pill, Pills } from './kit';
import { matchLines } from './footballLines';

const FOCUSES = Object.keys(TRAINING) as TrainingFocus[];

export function FootballGroup({ game, onChange }: { game: Game; onChange: () => void }) {
  const [note, setNote] = useState<string>();
  const v = game.football();
  const blocked = game.blocked ? 'Answer the card in front of you first.' : undefined;
  const act = (action: Parameters<Game['footballAction']>[0], focus?: TrainingFocus) => {
    const text = game.footballAction(action, focus);
    if (text) {
      setNote(text);
      onChange();
    }
  };
  if (!v.joined) {
    if (v.canJoin && !v.stopped && game.age > 25) return null;
    return (
      <Group title="Football" meta={v.stopped ?? v.bracket}>
        {note && <p className="shift-note">{note}</p>}
        {v.stopped && <p className="meta">{v.apps} games, {v.goals} goals.</p>}
        <Action label="Join a local club" hint="Training midweek, games at the weekend. Scouts watch." reason={v.canJoin ?? blocked} onClick={() => act('join')} primary />
      </Group>
    );
  }
  return (
    <Group title="Football" meta={`${v.tierLabel} · ${v.bracket}`}>
      {note && <p className="shift-note" role="status">{note}</p>}
      {v.ladderNote && <p className="meta">{v.ladderNote}</p>}
      {v.trialBar && <p className="meta gate-note">{v.trialBar}</p>}
      <Pills>
        <Pill label="Club" value={v.club} />
        <Pill label="Pay" value={v.pay} />
        {v.outWeeks ? <Pill label="Out" value={`${v.outWeeks} wk`} tone="bad" /> : null}
      </Pills>
      <Meter label="Form" value={v.form ?? 0} word={(v.form ?? 0) >= 65 ? 'flying' : (v.form ?? 0) >= 45 ? 'steady' : 'struggling'} />
      <Meter label="Fatigue" value={v.fatigue ?? 0} tone={(v.fatigue ?? 0) > 60 ? 'bad' : 'accent'} word={(v.fatigue ?? 0) > 60 ? 'knock risk up' : 'fresh enough'} />
      <Meter label="Scouts" value={v.buzz ?? 0} tone="accent" word={(v.buzz ?? 0) >= 25 ? 'watching' : 'not yet'} />
      {v.role && (
        <>
          <Meter label="Manager trust" value={v.trust ?? 50} tone={(v.trust ?? 50) >= 40 ? 'good' : 'bad'} word={v.role === 'starter' ? 'starter' : v.role === 'rotation' ? 'rotation' : 'bench'} />
          <Meter label="Dressing room" value={v.mood ?? 60} tone={(v.mood ?? 60) >= 45 ? 'good' : 'bad'} word={(v.mood ?? 60) >= 65 ? 'with you' : (v.mood ?? 60) >= 45 ? 'neutral' : 'cold'} />
          <Pills>
            {v.contract && <Pill label="Contract" value={v.contract} />}
            {v.rival && <Pill label="Rival" value={v.rival} tone="bad" />}
          </Pills>
        </>
      )}
      <p className="meta">This week’s training</p>
      <div className="segmented" role="group" aria-label="Training focus">
        {FOCUSES.map((focus) => (
          <button key={focus} data-nav type="button" className={v.focus === focus ? 'active' : ''} aria-pressed={v.focus === focus} title={TRAINING[focus].hint} disabled={Boolean(blocked)} onClick={() => act('focus', focus)}>
            {TRAINING[focus].label}
          </button>
        ))}
      </div>
      {v.focus && <p className="meta">{TRAINING[v.focus].hint}</p>}
      {v.doubleUp ? (
        <Action label="Club only" hint="Drop school and cup games. Fresher legs, fewer scouts." reason={blocked} onClick={() => act('club_only')} />
      ) : (
        <Action label="Play for school too" hint="More games and cup ties. More scouts, more fatigue, less homework." reason={blocked ?? (v.schoolOpen ? undefined : 'No school team right now.')} onClick={() => act('double_up')} />
      )}
      <p className="meta">
        {v.apps} games · {v.goals} goals · {v.standouts} standouts
      </p>
      {matchLines(v.recent).length > 0 && (
        <ul className="path-facts">
          {matchLines(v.recent).map((line, i) => (
            <li key={`${i}-${line}`}>{line}</li>
          ))}
        </ul>
      )}
      <Action label="Hang up the boots" hint="Stop playing. The record stays." reason={blocked} onClick={() => act('leave')} />
    </Group>
  );
}
