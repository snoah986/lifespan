/** The clock on an emergency: a bar that runs down, and buttons to slow it or stop it. The choice is remembered. */
import { useEffect, useRef, useState } from 'react';
import type { Card } from '../../engine/state';
import { useUiSettings } from './uiSettings';

const TICK = 100;

export function BadMinute({ clock, onLate }: { clock: NonNullable<Card['clock']>; onLate: () => void }) {
  const [settings, set] = useUiSettings();
  const [left, setLeft] = useState(clock.seconds);
  const late = useRef(onLate);
  late.current = onLate;
  const pace = settings.clock;
  const rate = pace === 'stopped' ? 0 : pace === 'slow' ? 0.4 : 1;
  useEffect(() => {
    if (!rate) return;
    let last = performance.now();
    // Real time, however slowly the screen is drawing. A hidden window stops the clock.
    const id = setInterval(() => {
      const now = performance.now();
      const gone = document.hidden ? 0 : ((now - last) / 1000) * rate;
      last = now;
      setLeft((n) => Math.max(0, n - gone));
    }, TICK);
    return () => clearInterval(id);
  }, [rate]);
  const over = left <= 0;
  useEffect(() => { if (over) late.current(); }, [over]);
  return (
    <div className={`bad-minute${left < 10 && rate ? ' last' : ''}`}>
      <div className="bad-bar" role="timer" aria-label={rate ? `${Math.ceil(left)} seconds left` : 'The clock is stopped'}><i style={{ transform: `scaleX(${left / clock.seconds})` }} /></div>
      <p>
        <strong>{rate ? `${Math.ceil(left)} seconds` : 'Stopped'}</strong>
        <span>Decision {clock.step} of {clock.of}</span>
        <button data-nav type="button" aria-pressed={pace === 'slow'} onClick={() => set({ ...settings, clock: pace === 'slow' ? 'full' : 'slow' })}>Slow it down</button>
        <button data-nav type="button" aria-pressed={pace === 'stopped'} onClick={() => set({ ...settings, clock: pace === 'stopped' ? 'full' : 'stopped' })}>Stop the clock</button>
      </p>
    </div>
  );
}
