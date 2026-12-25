/** "How did this happen?": the true chain behind a moment, read back from the thread (systems/echoes/thread.ts). */
import { useMemo, useState } from 'react';
import { yearOfDay } from '../engine/calendar';
import type { GameState, LogEntry } from '../engine/state';
import { hasThread, threadAge, threadFor, type Thread, type ThreadStep } from '../systems/echoes/thread';
import { PersonLink } from './frame/Profiles';
import './howItHappened.css';

function Step({ state, step }: { state: GameState; step: ThreadStep }) {
  const age = threadAge(state, step.day);
  const people = step.npcIds.slice(0, 3).filter((id) => state.npcs[id]);
  return (
    <li className={`trail-${step.kind}`}>
      <span className="trail-when">{yearOfDay(step.day)}{age !== undefined && <small>age {age}</small>}</span>
      <div>
        <strong>{step.title}</strong>
        <p>{step.text}</p>
        {step.more !== undefined && <p className="meta">And {step.more} more on the same file.</p>}
        {people.length > 0 && <p className="meta">{people.map((id, i) => <span key={id}>{i > 0 && ', '}<PersonLink id={id}>{state.npcs[id]!.firstName} {state.npcs[id]!.surname}</PersonLink></span>)}</p>}
      </div>
    </li>
  );
}

export function Trail({ state, moment, thread }: { state: GameState; moment: LogEntry; thread: Thread }) {
  return (
    <ol className="trail">
      {thread.before.map((s, i) => <Step key={`b${i}`} state={state} step={s} />)}
      <li className="trail-here"><span className="trail-when">{yearOfDay(moment.day)}<small>age {moment.age}</small></span><div><strong>{moment.title}</strong></div></li>
      {thread.after.map((s, i) => <Step key={`a${i}`} state={state} step={s} />)}
    </ol>
  );
}

/** The button, only where there is something true to say. */
export function HowItHappened({ state, entry }: { state: GameState; entry: LogEntry }) {
  const [open, setOpen] = useState(false);
  const thread = useMemo(() => threadFor(state, entry), [state, entry, state.day, state.log.length]);
  if (!hasThread(thread)) return null;
  const label = thread.before.length ? 'How did this happen?' : 'What came of this?';
  return (
    <div className="how">
      <button type="button" data-nav className="ghost how-open" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : label}</button>
      {open && <Trail state={state} moment={entry} thread={thread} />}
    </div>
  );
}
