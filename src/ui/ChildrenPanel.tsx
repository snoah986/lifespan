/** Your children, one card each: what they are like, what is on their mind, and this month's afternoon. */
import { useState } from 'react';
import type { Game } from '../engine/game';
import { formatMoney } from '../engine/money';
import { childAge, childBlocker, childLife, childrenOf, thingsFor, withChild } from '../systems/parenting';
import { Portrait } from './frame/Portrait';
import { PersonLink, useProfiles } from './frame/Profiles';
import { subjectOf } from './frame/YouPanel';
import { Action } from './kit';
import './household.css';

export function ChildrenPanel({ game, onChange }: { game: Game; onChange: () => void }) {
  const { sim } = game;
  const s = game.state;
  const { openPerson } = useProfiles();
  const [note, setNote] = useState<{ id: string; text: string }>();
  const locked = game.blocked || s.ended ? 'Answer the card first.' : undefined;
  return (
    <div className="household">
      {childrenOf(sim).map((child) => {
        const life = childLife(sim, child);
        const why = locked ?? childBlocker(sim, child);
        return (
          <section key={child.id} className="child-card">
            <header className="household-top">
              <Portrait who={subjectOf(child, s.day)} size={84} onClick={() => openPerson(child.id)} />
              <div>
                <h2><PersonLink id={child.id}>{`${child.firstName} ${child.surname}`}</PersonLink> <span className="meta">{childAge(sim, child) < 1 ? 'born this year' : childAge(sim, child)}</span></h2>
                <p>{life.now}{life.report ? ` ${life.report}` : ''}</p>
                <p className="household-how">{life.between}</p>
              </div>
            </header>
            {life.loves && (
              <dl className="child-facts">
                <div><dt>Loves</dt><dd>{life.loves}.</dd></div>
                <div><dt>Best friend</dt><dd>{life.friend}</dd></div>
                <div><dt>On their mind</dt><dd>{life.worry}.</dd></div>
              </dl>
            )}
            {note?.id === child.id && <p className="household-note" role="status">{note.text}</p>}
            {why && !locked ? <p className="meta">{why}</p> : (
              <div className="acts">
                {thingsFor(sim, child).map((t) => <Action key={t.id} label={t.label} hint={`${t.hint}${t.cost.units > 0n ? ` ${formatMoney(t.cost, { date: s.day })}.` : ''}`} reason={locked} onClick={() => { setNote({ id: child.id, text: withChild(sim, child.id, t.id) }); onChange(); }} />)}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
