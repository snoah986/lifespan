/**
 * Full-screen host for one minigame session. Owns the module's lifetime and translates keyboard, gamepad and mouse
 * into the contract's normalised actions (MINIGAME_ACTIONS) and pointer events. Holding Esc / B for 1.5 s always
 * leaves, even if a module ignores "back".
 */
import { useEffect, useRef, useState } from 'react';
import type { RandomStream } from '../engine/rng';
import type { MinigameAction, MinigameInput, MinigameModule, MinigameResult } from '../minigames/types';

const KEYS: Record<string, MinigameAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
  Escape: 'back',
  Backspace: 'back',
  Shift: 'alt',
  x: 'alt',
  p: 'pause',
  '[': 'tab_prev',
  ']': 'tab_next',
};

// Standard gamepad mapping: A, B, X, LB, RB, Start, D-pad.
const PAD: [number, MinigameAction][] = [
  [0, 'confirm'],
  [1, 'back'],
  [2, 'alt'],
  [4, 'tab_prev'],
  [5, 'tab_next'],
  [9, 'pause'],
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];

const HOLD_TO_QUIT_MS = 1500;

export interface MinigameHostProps {
  module: MinigameModule<HTMLElement>;
  input: MinigameInput;
  rng: RandomStream;
  onFinish: (result: MinigameResult) => void;
  onAbandon: () => void;
}

export function MinigameHost({ module, input, rng, onFinish, onAbandon }: MinigameHostProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [quitting, setQuitting] = useState(false);
  const done = useRef(false);
  const leave = useRef<() => void>(() => undefined);
  const [armed, setArmed] = useState(false);
  const callbacks = useRef({ onFinish, onAbandon });
  callbacks.current = { onFinish, onAbandon };

  useEffect(() => {
    const el = hostRef.current!;
    const finish = (fn: () => void) => {
      if (done.current) return;
      done.current = true;
      fn();
    };
    leave.current = () => finish(() => callbacks.current.onAbandon());
    let handle: ReturnType<typeof module.mount>;
    try {
      handle = module.mount(el, input, {
        rng,
        onFinish: (r) => finish(() => callbacks.current.onFinish(r)),
        onAbandon: () => finish(() => callbacks.current.onAbandon()),
        onProgress: (p) => setProgress(p),
      });
    } catch (error) {
      console.error('Minigame failed to mount; resolving with stats instead.', error);
      finish(() => callbacks.current.onAbandon());
      return () => undefined;
    }
    const size = () => handle.resize(el.clientWidth, el.clientHeight);
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);

    let quitTimer: number | undefined;
    const startQuit = () => {
      if (quitTimer !== undefined) return;
      setQuitting(true);
      quitTimer = window.setTimeout(() => finish(() => callbacks.current.onAbandon()), HOLD_TO_QUIT_MS);
    };
    const stopQuit = () => {
      if (quitTimer !== undefined) window.clearTimeout(quitTimer);
      quitTimer = undefined;
      setQuitting(false);
    };

    const action = (key: string): MinigameAction | undefined => KEYS[key] ?? KEYS[key.toLowerCase()];
    const down = (e: KeyboardEvent) => {
      const a = action(e.key);
      if (!a) return;
      e.preventDefault();
      if (e.repeat) return;
      handle.handleAction(a, true);
      if (a === 'back') startQuit();
    };
    const up = (e: KeyboardEvent) => {
      const a = action(e.key);
      if (!a) return;
      e.preventDefault();
      handle.handleAction(a, false);
      if (a === 'back') stopQuit();
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);

    const pointer = (kind: 'move' | 'down' | 'up') => (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      handle.handlePointer({ x: e.clientX - r.left, y: e.clientY - r.top, kind });
    };
    const pm = pointer('move');
    const pd = pointer('down');
    const pu = pointer('up');
    el.addEventListener('pointermove', pm);
    el.addEventListener('pointerdown', pd);
    el.addEventListener('pointerup', pu);

    const blur = () => handle.pause();
    const focus = () => handle.resume();
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);

    let raf = 0;
    let prev: boolean[] = [];
    let stick: Partial<Record<MinigameAction, boolean>> = {};
    const poll = () => {
      const pad = navigator.getGamepads?.().find((p) => p && p.connected);
      if (pad) {
        const pressed = pad.buttons.map((b) => b.pressed);
        for (const [i, a] of PAD) {
          if (pressed[i] !== Boolean(prev[i])) {
            handle.handleAction(a, Boolean(pressed[i]));
            if (a === 'back') (pressed[i] ? startQuit : stopQuit)();
          }
        }
        const x = pad.axes[0] ?? 0;
        const y = pad.axes[1] ?? 0;
        const now: Partial<Record<MinigameAction, boolean>> = { left: x < -0.5, right: x > 0.5, up: y < -0.5, down: y > 0.5 };
        for (const a of ['left', 'right', 'up', 'down'] as const) {
          if (Boolean(now[a]) !== Boolean(stick[a])) handle.handleAction(a, Boolean(now[a]));
        }
        stick = now;
        prev = pressed;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(raf);
      stopQuit();
      ro.disconnect();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', focus);
      el.removeEventListener('pointermove', pm);
      el.removeEventListener('pointerdown', pd);
      el.removeEventListener('pointerup', pu);
      handle.destroy();
    };
  }, [module, input, rng]);

  // The corner ×: one click arms it, a second within three seconds leaves (counted as walking off).
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);
  const close = () => (armed ? leave.current() : setArmed(true));

  return (
    <div className="minigame-overlay">
      <div className="minigame-host" ref={hostRef} />
      <div className="minigame-hud">
        <span>{input.skin.label}</span>
        <div className="track">
          <div className="fill" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <span className="meta">{quitting ? 'Keep holding to walk off…' : armed ? 'Click × again to leave' : 'Hold Esc / B, or ×, to leave'}</span>
        <button type="button" className={`minigame-close${armed ? ' armed' : ''}`} aria-label={armed ? 'Leave now' : 'Leave this session'} title="Leave (or hold Esc / B)" onClick={close}>
          ×
        </button>
      </div>
    </div>
  );
}
