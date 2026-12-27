/** What comes to the door of a life that has its own page, above it, and what else could be done, below it. Rules: systems/seats.ts. */
import { useState, type ReactNode } from 'react';
import type { Game } from '../engine/game';
import type { SeatId } from '../engine/state';
import { formatDate } from '../engine/calendar';
import { fill } from '../systems/bigJobs';
import { seatPowers, seatView, settleSeat, useSeatPower } from '../systems/seats';
import { Portrait } from './frame/Portrait';
import { subjectOf } from './frame/YouPanel';
import { Action, Group } from './kit';
import './law.css';

const GROUPS = [['climb', 'You and the people around you'], ['country', 'Change something'], ['quiet', 'Things nobody should hear about']] as const;
const talk = (n: number) => (n >= 60 ? 'Too many people know something. It will come out.' : n >= 30 ? 'There are things in a drawer that somebody could find.' : n >= 10 ? 'There is one thing you would rather nobody asked about.' : '');

export function WithSeat({ game, id, onChange, children }: { game: Game; id: SeatId; onChange: () => void; children: ReactNode }) {
  const [note, setNote] = useState<string>();
  const v = seatView(game.sim, id);
  if (!v) return <>{children}</>;
  const s = game.state;
  const locked = game.blocked ? 'Answer what is waiting for you first.' : undefined;
  const say = (text: string) => { setNote(text); onChange(); };
  const who = v.me.matter ? s.npcs[v.me.matter.npcId] : undefined;
  const powers = seatPowers(game.sim, id);
  return (
    <>
      {(note || (v.matter && who)) && (
        <div className="law-page seat-door">
          {note && <p className="result-note" role="status">{note}</p>}
          {v.matter && who && (
            <Group title={v.matter.title} meta={`Since ${formatDate(v.me.matter!.day, s.region)}`} tone="active">
              <div className="law-file">
                <Portrait who={subjectOf(who, s.day)} size={64} />
                <div>
                  <p className="law-note">{fill(v.matter.body, who)}</p>
                  <div className="acts">{v.matter.ways.map((w) => <Action key={w.id} label={fill(w.label, who)} hint={fill(w.hint, who)} reason={locked} onClick={() => say(settleSeat(game.sim, id, w.id).text)} />)}</div>
                </div>
              </div>
            </Group>
          )}
        </div>
      )}
      {children}
      <div className="law-page big-job seat-more">
        {talk(v.me.dirt) && <p>{talk(v.me.dirt)}</p>}
        {GROUPS.map(([g, title]) => (
          <Group key={g} title={title} collapsible>
            <div className="acts">{powers.filter((p) => p.group === g).map((p) => <Action key={p.id} label={p.label} hint={p.hint} reason={locked ?? p.reason} onClick={() => { say(useSeatPower(game.sim, id, p.id).text); document.querySelector('.seat-door')?.scrollIntoView({ block: 'nearest' }); }} />)}</div>
          </Group>
        ))}
      </div>
    </>
  );
}
