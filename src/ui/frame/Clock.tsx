/**
 * The clock you hold (docs/UI_DESIGN.md): tap for the next event; hold and time runs on, month by month, until you let
 * go or something needs you. A small menu offers a fixed month or year.
 */
import { useEffect, useRef, useState } from 'react';

const HOLD_DELAY_MS = 380;
const STEP_MS = 230;

export function Clock({
  date,
  age,
  blocked,
  onNext,
  onStep,
  onMonth,
  onYear,
}: {
  date: string;
  age: number;
  blocked: boolean;
  /** One tap: run to the next event. */
  onNext: () => void;
  /** One step of a hold; return false to stop (a card arrived). */
  onStep: () => boolean;
  onMonth: () => void;
  onYear: () => void;
}) {
  const [running, setRunning] = useState(false);
  const [menu, setMenu] = useState(false);
  const holdTimer = useRef<number>(undefined);
  const stepTimer = useRef<number>(undefined);
  const held = useRef(false);
  const pressed = useRef(false);
  const suppressClick = useRef(false);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;

  const stop = () => {
    window.clearTimeout(holdTimer.current);
    window.clearInterval(stepTimer.current);
    holdTimer.current = undefined;
    stepTimer.current = undefined;
    setRunning(false);
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (blocked) stop();
  }, [blocked]);

  const down = (e: React.PointerEvent) => {
    if (blocked || e.button !== 0) return;
    held.current = false;
    pressed.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    holdTimer.current = window.setTimeout(() => {
      held.current = true;
      setRunning(true);
      if (!stepRef.current()) return stop();
      stepTimer.current = window.setInterval(() => {
        if (!stepRef.current()) stop();
      }, STEP_MS);
    }, HOLD_DELAY_MS);
  };
  const up = () => {
    if (!pressed.current) return;
    pressed.current = false;
    const wasHold = held.current;
    held.current = false;
    stop();
    if (!wasHold && !blocked) onNext();
  };

  return (
    <div className={`clock${running ? ' running' : ''}${blocked ? ' blocked' : ''}`}>
      <button
        data-nav
        data-autofocus
        className="clock-face"
        disabled={blocked}
        onPointerDown={down}
        onPointerUp={up}
        onPointerCancel={stop}
        onClick={(e) => {
          // Keyboard and gamepad presses arrive as clicks with no pointer detail; the mouse is handled by pointer up.
          if (e.detail !== 0 || suppressClick.current || blocked) return;
          onNext();
        }}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && e.repeat) {
            e.preventDefault();
            setRunning(true);
            if (!onStep()) stop();
          }
        }}
        onKeyUp={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && running) {
            stop();
            suppressClick.current = true;
            window.setTimeout(() => (suppressClick.current = false), 0);
          }
        }}
        title={blocked ? 'Answer the card on screen to carry on' : undefined}
        aria-label={blocked ? 'A card is waiting for your answer' : 'Tap for the next event, hold to run time on'}
      >
        <span className="clock-dial" aria-hidden>
          <span className="clock-hand" />
        </span>
        <span className="clock-text">
          <strong>{date}</strong>
          <small>{blocked ? 'Answer the card on screen' : running ? 'Time running… let go to stop' : `Age ${age} · tap or hold`}</small>
        </span>
      </button>
      <button data-nav className="clock-more" aria-expanded={menu} aria-label="More time options" onClick={() => setMenu((m) => !m)} disabled={blocked}>
        ⋯
      </button>
      {menu && !blocked && (
        <div className="clock-menu" role="menu">
          <button data-nav role="menuitem" onClick={() => { setMenu(false); onMonth(); }}>
            A month on
          </button>
          <button data-nav role="menuitem" onClick={() => { setMenu(false); onYear(); }}>
            A year on
            <small>Stops early at a decision</small>
          </button>
        </div>
      )}
    </div>
  );
}
