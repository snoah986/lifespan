/** Somebody as they are in the street, near enough to look at. Falls back to nothing at all where 3D cannot be drawn. */
import { useEffect, useRef, useState } from 'react';
import type { PersonView } from '../../render/people/view';
import type { PortraitSubject } from './Portrait';
import { motionReduced } from './uiSettings';

export function InPerson({ who }: { who: PortraitSubject }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<PersonView>(undefined);
  const [face, setFace] = useState(true);
  const [state, setState] = useState<'coming' | 'here' | 'failed'>('coming');
  const key = `${who.id}:${who.age}:${who.year}:${who.looks?.dyed ?? ''}:${who.looks?.pierced ?? ''}:${who.looks?.ink?.join() ?? ''}`;
  useEffect(() => {
    let gone = false;
    setState('coming');
    void import('../../render/people/view')
      .then(({ mountPerson }) => (gone || !host.current ? undefined : mountPerson(host.current, who, { calm: motionReduced(), face, gone: () => gone })))
      .then((v) => { if (gone) { v?.destroy(); return; } view.current = v; setState('here'); })
      .catch((e: unknown) => { console.error('This person could not be drawn', e); if (!gone) setState('failed'); });
    return () => { gone = true; view.current?.destroy(); view.current = undefined; };
    // One drawing for each look somebody has.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (state === 'failed') return <p className="empty">This computer could not draw them.</p>;
  const step = (n: number) => () => view.current?.turn(n * 0.6);
  return (
    <div className="in-person">
      <div ref={host} className="in-person-view" role="img" aria-label={`${who.firstName} ${who.surname}, in person`}>{state === 'coming' && <span className="meta">Coming…</span>}</div>
      <div className="in-person-keys">
        <button type="button" data-nav className="link" onClick={step(-1)}>Turn left</button>
        <button type="button" data-nav className="link" onClick={() => { view.current?.closer(!face); setFace(!face); }}>{face ? 'Step back' : 'Look closer'}</button>
        <button type="button" data-nav className="link" onClick={step(1)}>Turn right</button>
      </div>
    </div>
  );
}

/** A button that brings them in. Nothing for the dead, or for a baby who cannot stand yet. */
export function SeeInPerson({ who, label = 'See them in person' }: { who: PortraitSubject; label?: string }) {
  const [open, setOpen] = useState(false);
  if (who.dead || who.age < 3) return null;
  return (
    <div className="see-in-person">
      <button type="button" data-nav className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Put the picture away' : label}</button>
      {open && <InPerson who={who} />}
    </div>
  );
}
