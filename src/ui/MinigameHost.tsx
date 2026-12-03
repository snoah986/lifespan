/**
 * Full-screen host for a playable minigame (DESIGN.md §4.3): intro → play → result, then the result is banked on the
 * job and feeds the next month's work session. Normalises keyboard, mouse and gamepad into the contract's actions.
 */
import { useEffect, useRef, useState } from 'react';
import type { Game } from '../engine/game';
import { createRng } from '../engine/rng';
import type { PlayableMinigame } from '../minigames/registry';
import type { MinigameAction, MinigameHandle, MinigameInput, MinigameResult } from '../minigames/types';
import { BUTTON, focusFirst, useNav } from './nav';

type Phase = 'intro' | 'playing' | 'paused' | 'done';

const KEYS: Record<string, MinigameAction> = {
  ' ': 'confirm',
  Enter: 'confirm',
  ArrowDown: 'down',
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  j: 'alt',
  J: 'alt',
  x: 'alt',
  X: 'alt',
};

const PAD: [number, MinigameAction][] = [
  [BUTTON.A, 'confirm'],
  [BUTTON.X, 'alt'],
  [BUTTON.Y, 'alt'],
  [BUTTON.UP, 'up'],
  [BUTTON.DOWN, 'down'],
  [BUTTON.LEFT, 'left'],
  [BUTTON.RIGHT, 'right'],
];

export function MinigameHost({ game, playable, input, onClose }: { game: Game; playable: PlayableMinigame; input: MinigameInput; onClose: (played: boolean) => void }) {
  const { module, presentation: words } = playable;
  const brief = words.briefing(input);
  const [phase, setPhase] = useState<Phase>('intro');
  const [result, setResult] = useState<MinigameResult>();
  const [progress, setProgress] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<MinigameHandle | undefined>(undefined);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const pause = () => {
    handleRef.current?.pause();
    setPhase('paused');
  };
  const resume = () => {
    setPhase('playing');
    handleRef.current?.resume();
  };
  const walkOff = () => {
    handleRef.current?.resume();
    handleRef.current?.handleAction('back', true);
  };
  const clockOff = () => {
    if (result) game.bankShift(result);
    onClose(true);
  };

  useNav({
    capture: phase === 'playing',
    back: phase === 'intro' ? () => onClose(false) : phase === 'paused' ? resume : undefined,
    menu: phase === 'paused' ? resume : undefined,
  });

  useEffect(() => {
    if (phase !== 'playing') focusFirst('.mg-overlay [data-nav]');
  }, [phase]);

  // Mount the module once play starts; it stays mounted (paused) under the pause menu and result card.
  const started = phase !== 'intro';
  useEffect(() => {
    if (!started) return;
    const host = hostRef.current!;
    const handle = module.mount(host, input, {
      rng: createRng(game.state.seed, input.sessionId),
      onFinish: (r) => {
        setResult(r);
        setPhase('done');
      },
      onAbandon: () => onClose(false),
      onProgress: setProgress,
    });
    handleRef.current = handle;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) handle.resize(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(host);

    const onKey = (e: KeyboardEvent, pressed: boolean) => {
      if (phaseRef.current !== 'playing') return;
      if (pressed && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        pause();
        return;
      }
      const action = KEYS[e.key];
      if (!action) return;
      e.preventDefault();
      if (pressed && e.repeat) return;
      handle.handleAction(action, pressed);
    };
    const down = (e: KeyboardEvent) => onKey(e, true);
    const up = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);

    const pointer = (kind: 'down' | 'up' | 'move') => (e: PointerEvent) => {
      if (phaseRef.current !== 'playing') return;
      const r = host.getBoundingClientRect();
      handle.handlePointer({ x: e.clientX - r.left, y: e.clientY - r.top, kind });
    };
    const pd = pointer('down');
    const pu = pointer('up');
    host.addEventListener('pointerdown', pd);
    host.addEventListener('pointerup', pu);

    let raf = 0;
    let prev: boolean[] = [];
    const poll = () => {
      const pad = navigator.getGamepads?.().find((p) => p && p.connected);
      if (pad) {
        const now = pad.buttons.map((b) => b.pressed);
        if (phaseRef.current === 'playing') {
          for (const [i, action] of PAD) if (now[i] !== !!prev[i]) handle.handleAction(action, !!now[i]);
          if ((now[BUTTON.B] && !prev[BUTTON.B]) || (now[BUTTON.START] && !prev[BUTTON.START])) pause();
        }
        prev = now;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      host.removeEventListener('pointerdown', pd);
      host.removeEventListener('pointerup', pu);
      ro.disconnect();
      handle.destroy();
      handleRef.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  const res = result && words.result(result);
  return (
    <div className="mg-root">
      <div className="mg-host" ref={hostRef} />
      {phase === 'playing' && (
        <div className="mg-hud">
          <div className="mg-progress">
            <div style={{ width: `${progress * 100}%` }} />
          </div>
          <span>{words.hud}</span>
        </div>
      )}
      {phase === 'intro' && (
        <div className="mg-overlay">
          <article className="card">
            <p className="card-kicker">{brief.kicker}</p>
            <h2>{brief.title}</h2>
            <p className="card-body">{brief.body}</p>
            <ul className="mg-controls">
              {brief.controls.map(([what, keys]) => (
                <li key={what}>
                  <b>{what}</b> {keys}
                </li>
              ))}
            </ul>
            <p className="meta mg-note">
              How you do counts towards this month's work instead of the usual average. Skipping it costs nothing: the month is
              worked for you, but never better than "good".
            </p>
            <div className="choices">
              <button data-nav data-autofocus className="primary" onClick={() => setPhase('playing')}>
                {brief.start}
              </button>
              <button data-nav onClick={() => onClose(false)}>
                Not today
              </button>
            </div>
          </article>
        </div>
      )}
      {phase === 'paused' && (
        <div className="mg-overlay">
          <article className="card">
            <h2>{words.pause.title}</h2>
            <p className="card-body">{words.pause.body}</p>
            <div className="choices">
              <button data-nav className="primary" onClick={resume}>
                {words.pause.resume}
              </button>
              <button data-nav onClick={walkOff}>
                {words.pause.quit}
              </button>
            </div>
          </article>
        </div>
      )}
      {phase === 'done' && res && (
        <div className="mg-overlay">
          <article className="card">
            <p className="card-kicker">{res.kicker}</p>
            <h2>{res.title}</h2>
            <p className="card-body">{res.body}</p>
            <dl className="mg-stats">
              {res.stats.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <button data-nav className="primary" onClick={clockOff}>
              {res.done}
            </button>
          </article>
        </div>
      )}
    </div>
  );
}
