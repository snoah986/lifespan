/**
 * Gamepad + keyboard navigation (DECISIONS.md: full gamepad support on the Legion Go).
 *
 * Every interactive element that should be reachable with a controller carries `data-nav`. D-pad / left stick /
 * arrow keys move focus through them in reading order; A (or Enter / Space) activates; B (or Escape) fires the
 * screen's back action; Start toggles the menu. Focus is always visible (see styles.css).
 */
import { useEffect, useRef } from 'react';

export interface NavHandlers {
  back?: () => void;
  menu?: () => void;
  /** Number keys 1–9 (choice shortcuts). */
  digit?: (n: number) => void;
  /** Bumpers LB/RB, or [ and ] (switch tabs). */
  bumper?: (dir: -1 | 1) => void;
  /**
   * The component reads input itself (e.g. a minigame): while it is the top layer, generic navigation is off —
   * no focus moves, no A-to-click, no handlers.
   */
  capture?: boolean;
}

/**
 * Only the most recently mounted `useNav` (the top layer: a full-screen overlay over the play screen) reacts to
 * input, so Escape in an overlay never also quits the screen underneath it.
 */
const layers: symbol[] = [];
const isTop = (id: symbol): boolean => layers[layers.length - 1] === id;

function navigables(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-nav]')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null,
  );
}

export function moveFocus(dir: -1 | 1): void {
  const els = navigables();
  if (els.length === 0) return;
  const i = els.indexOf(document.activeElement as HTMLElement);
  const next = i === -1 ? (dir === 1 ? 0 : els.length - 1) : (i + dir + els.length) % els.length;
  els[next]!.focus();
  els[next]!.scrollIntoView({ block: 'nearest' });
}

/** Focus the first navigable element (call after a screen or card changes). */
export function focusFirst(selector = '[data-nav][data-autofocus], [data-nav]'): void {
  requestAnimationFrame(() => {
    const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => !(e as HTMLButtonElement).disabled);
    el?.focus();
  });
}

export const BUTTON = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
const REPEAT_MS = 180;

export function useNav(handlers: NavHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const id = Symbol('nav');
    layers.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (!isTop(id) || ref.current.capture) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range' && !e.key.startsWith('Arrow')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range' && e.key === 'ArrowRight') return;
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range' && e.key === 'ArrowLeft') return;
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'Escape') ref.current.back?.();
      else if (e.key === '[') ref.current.bumper?.(-1);
      else if (e.key === ']') ref.current.bumper?.(1);
      else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) ref.current.digit?.(Number(e.key));
    };
    window.addEventListener('keydown', onKey);

    let raf = 0;
    let prev: boolean[] = [];
    let lastMove = 0;
    const poll = (t: number) => {
      const pad = navigator.getGamepads?.().find((p) => p && p.connected);
      if (pad && (!isTop(id) || ref.current.capture)) {
        // Not ours: just track button state so nothing fires when we become the top layer again.
        prev = pad.buttons.map((b) => b.pressed);
        lastMove = t;
      } else if (pad) {
        const pressed = pad.buttons.map((b) => b.pressed);
        const down = (i: number) => pressed[i] && !prev[i];
        const stickY = pad.axes[1] ?? 0;
        const stickX = pad.axes[0] ?? 0;
        const wantNext = pressed[BUTTON.DOWN] || pressed[BUTTON.RIGHT] || stickY > 0.6 || stickX > 0.6;
        const wantPrev = pressed[BUTTON.UP] || pressed[BUTTON.LEFT] || stickY < -0.6 || stickX < -0.6;
        if ((wantNext || wantPrev) && t - lastMove > REPEAT_MS) {
          moveFocus(wantNext ? 1 : -1);
          lastMove = t;
        }
        if (!wantNext && !wantPrev) lastMove = 0;
        if (down(BUTTON.A)) (document.activeElement as HTMLElement | null)?.click();
        if (down(BUTTON.B)) ref.current.back?.();
        if (down(BUTTON.START)) ref.current.menu?.();
        if (down(BUTTON.LB)) ref.current.bumper?.(-1);
        if (down(BUTTON.RB)) ref.current.bumper?.(1);
        prev = pressed;
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
      layers.splice(layers.indexOf(id), 1);
    };
  }, []);
}
