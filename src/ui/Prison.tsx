/** Prison on one page: the place, how long, who you share it with, what a day is, and what you do with this month. */
import { useEffect, useState } from 'react';
import type { Game } from '../engine/game';
import type { PathActionView } from '../paths/paths';
import { insideView } from '../systems/prisonLife';
import { Portrait } from './frame/Portrait';
import { PersonLink } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { findPlayable } from './minigames';
import { Action, Group } from './kit';
import './prison.css';

/** Which heading each choice sits under. Anything new falls into "On the landing". */
const GROUPS: { title: string; from: readonly string[] }[] = [
  { title: 'Get through it', from: ['prison_head_down', 'prison_work_workshop', 'prison_work_kitchen', 'prison_work_library', 'prison_course', 'prison_study', 'prison_gym', 'prison_rehab'] },
  { title: 'People outside', from: ['prison_letter', 'prison_business_remote', 'prison_business_manager'] },
  { title: 'Get out', from: ['prison_parole_prepare', 'prison_appeal', 'prison_escape'] },
  { title: 'On the landing', from: [] },
];
const INSIDE = new Set(['Prison', 'Routine & rehabilitation', 'Yard politics & hustles', 'Legal & escape routes', 'People & correspondence']);
const titleFor = (id: string) => GROUPS.find((g) => g.from.includes(id))?.title ?? 'On the landing';

export function PrisonPage({ game, onChange, onPlay }: { game: Game; onChange: () => void; onPlay: (actionId: string) => void }) {
  const s = game.state;
  const pr = s.player.paths.crime.prison;
  const view = insideView(game.sim);
  const actions = game.pathActions().filter((a) => a.group && INSIDE.has(a.group));
  const [playable, setPlayable] = useState<Record<string, boolean>>({});
  const key = actions.map((a) => a.id).join(',');
  useEffect(() => {
    let live = true;
    void Promise.all(actions.map(async (a) => [a.id, await findPlayable(game.pathSessionArchetypes(a.id)) !== undefined] as const))
      .then((pairs) => { if (live) setPlayable(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [game, key]);
  if (!pr || !view) return null;
  const run = (a: PathActionView) => { if (game.takePathAction(a.id)) onChange(); };
  const visitors = (pr.visitors ?? []).flatMap((id) => (s.npcs[id] && s.npcs[id]!.deathDay === undefined ? [s.npcs[id]!] : []));
  const used = actions.length > 0 && actions.every((a) => !a.available) ? actions[0]!.reason : undefined;
  const person = (npc: NonNullable<typeof view.cellmate>, what: string) => (
    <div className="prison-person" key={npc.id}>
      <Portrait who={subjectOf(npc, s.day)} size={60} />
      <div><strong><PersonLink id={npc.id}>{npc.firstName} {npc.surname}</PersonLink></strong><p className="meta">{what}</p></div>
    </div>
  );
  return (
    <div className="prison-page">
      <header>
        <h1>{view.name.replace(/^./, (c) => c.toUpperCase())}</h1>
        <p className="prison-time">{view.left} {view.parole}</p>
        <p>{view.day}</p>
        <p>{view.safe} {view.record}</p>
      </header>
      <div className="prison-people">
        {view.cellmate && person(view.cellmate, view.cellmate.relationship >= 20 ? 'The other bunk. You talk, some nights.' : view.cellmate.relationship >= 0 ? 'The other bunk. Snores.' : 'The other bunk. You do not speak.')}
        {view.officer && person(view.officer, 'The officer on your landing.')}
        {visitors.map((v) => person(v, 'Came to see you this month.'))}
      </div>
      <h2>This month</h2>
      {used && <p className="meta">{used}</p>}
      {GROUPS.map((g) => {
        const mine = actions.filter((a) => titleFor(a.id) === g.title);
        return mine.length > 0 && (
          <Group key={g.title} title={g.title}>
            <div className="acts">
              {mine.map((a) => (
                <div key={a.id} className="prison-act">
                  <Action label={a.label} hint={a.hint} reason={a.available || used ? undefined : a.reason} onClick={() => run(a)} />
                  {playable[a.id] && <button data-nav type="button" className="play-btn" disabled={!a.available} onClick={() => onPlay(a.id)}>Play it</button>}
                </div>
              ))}
            </div>
          </Group>
        );
      })}
    </div>
  );
}
