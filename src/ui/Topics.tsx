/** Matters of ordinary life, shown on the page they belong to: how each one stands, and what can be done about it. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { fullName } from '../engine/sim';
import { doOrdinary, topicOf, type Deed, type Topic, type TopicId } from '../systems/ordinary';
import { PersonLink } from './frame/Profiles';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import './topics.css';

export function Topics({ game, ids, onChange }: { game: Game; ids: readonly TopicId[]; onChange: () => void }) {
  return <TopicList game={game} topics={ids.map((id) => topicOf(game.sim, id)).filter((t): t is Topic => Boolean(t))} onChange={onChange} />;
}

export function TopicList({ game, topics, onChange }: { game: Game; topics: readonly Topic[]; onChange: () => void }) {
  const [said, setSaid] = useState<{ at: string; text: string }>();
  const s = game.state;
  const locked = game.blocked || s.ended ? 'Answer the card in front of you first.' : undefined;
  const gone = said && !topics.some((t) => (t.key ?? t.id) === said.at);
  return (
    <div className="topics">
      {gone && <p className="result-note" role="status">{said.text}</p>}
      {topics.map((t) => {
        // What can be done now comes first; the rest says why not.
        const deeds: Deed[] = [...t.deeds.filter((d) => !d.reason), ...t.deeds.filter((d) => d.reason)];
        const people = [...new Set(t.people ?? [])].filter((id) => s.npcs[id]);
        return (
          <Group key={t.key ?? t.id} title={t.title} meta={t.meta}>
            {people.length > 0 && (
              <ul className="topic-people">
                {people.map((id) => (
                  <li key={id}><Portrait who={subjectOf(s.npcs[id]!, s.day)} size={48} /><PersonLink id={id}>{fullName(s.npcs[id]!)}</PersonLink></li>
                ))}
              </ul>
            )}
            {t.rows && t.rows.length > 0 && (
              <dl className="topic-rows">
                {t.rows.map((r) => (
                  <div key={`${r.who}:${r.id ?? r.name}`}>
                    <dt>{r.who}{r.name && <span className="meta">{r.id && s.npcs[r.id] ? <PersonLink id={r.id}>{r.name}</PersonLink> : r.name}</span>}</dt>
                    <dd>{r.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {t.lines.map((line) => <p key={line} className="topic-line">{line}</p>)}
            {said?.at === (t.key ?? t.id) && <p className="result-note" role="status">{said.text}</p>}
            {deeds.length > 0 && (
              <div className="acts">
                {deeds.map((d) => (
                  <Action key={d.id} label={d.label} hint={d.hint} primary={d.primary} reason={d.reason ?? locked} onClick={() => { setSaid({ at: t.key ?? t.id, text: doOrdinary(game.sim, d.id) }); onChange(); }} />
                ))}
              </div>
            )}
          </Group>
        );
      })}
    </div>
  );
}
