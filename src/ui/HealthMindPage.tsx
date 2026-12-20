/**
 * Health and mind page (B-LP-03, docs/LIFE_PAGES_REDESIGN.md): body, mind, vices, addiction, doctors, therapy and
 * fitness — all in words. Vices and recovery actions only appear for adults (youPageAccess.showVices).
 */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatDate } from '../engine/calendar';
import { VICE_DEFS, activeInjuries, computeParanoia, recoveryOptions, seekRecovery, useVice } from '../systems/vices';
import { Action, Group, PanelHead } from './kit';
import { addictionWord, fitnessWord, healthWord, moodWord, paranoiaWord, stressWord, viceRiskWord } from './frame/healthWords';
import { youPageAccess } from './lifeGates';

export function HealthMindPage({ game, onChange }: { game: Game; onChange: () => void }) {
  const s = game.state;
  const p = s.player;
  const access = youPageAccess(game.age);
  const [note, setNote] = useState<string>();
  const paranoia = computeParanoia(game.sim);
  const injuries = activeInjuries(game.sim);
  const act = (text: string) => {
    setNote(text);
    onChange();
  };
  return (
    <div className="health-page">
      <PanelHead kicker="Health and mind" title="How you are, in words">
        <p className="meta">No scores here: how you feel and how you sleep, not a number to watch.</p>
      </PanelHead>
      <Group title="Body" meta={healthWord(p.health)}>
        <ul className="path-facts">
          <li>Health: you are {healthWord(p.health)}.</li>
          <li>Fitness: you are {fitnessWord(p.attributes.fitness)}.</li>
          {injuries.length === 0 ? <li>No injuries slowing you down.</li> : injuries.map((injury) => (
            <li key={injury.id}>{injury.label} — out until {formatDate(injury.untilDay, s.region)}.</li>
          ))}
        </ul>
      </Group>
      <Group title="Mind" meta={moodWord(p.happiness)}>
        <ul className="path-facts">
          <li>Mood: {moodWord(p.happiness)}.</li>
          <li>Stress: {stressWord(p.stress)}.</li>
          <li>Paranoia: {paranoiaWord(paranoia)}.</li>
        </ul>
      </Group>
      {note && <p className="shift-note" role="status">{note}</p>}
      {access.showVices ? (
        <>
          <Group title="Doctors and therapy" meta="Paid help">
            <p className="meta">Talking to a doctor or checking in somewhere private is not a failure. It costs money and time and buys back health.</p>
            {Object.entries(recoveryOptions()).map(([id, option]) => (
              <Action key={id} label={option.label} hint={option.hint} onClick={() => act(seekRecovery(game.sim, id as keyof ReturnType<typeof recoveryOptions>))} />
            ))}
          </Group>
          <Group title="Vices" meta={addictionWord(s.vice?.addiction ?? 0)}>
            <p className="meta">A vice buys a few good hours and sends the bill later. Addiction: {addictionWord(s.vice?.addiction ?? 0)}.</p>
            {Object.entries(VICE_DEFS).map(([id, def]) => (
              <Action key={id} label={def.label} hint={`${def.hint} ${viceRiskWord(def.risk)}.`} onClick={() => act(useVice(game.sim, id as keyof typeof VICE_DEFS))} />
            ))}
          </Group>
        </>
      ) : (
        <p className="meta">The adult things that wear a body and mind down are not part of your world yet.</p>
      )}
    </div>
  );
}
