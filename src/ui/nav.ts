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
  /** Right trigger: skip to the next event from anywhere in the workspace. */
  timeAdvance?: () => void;
  /** Right trigger (or Enter) held down: run time on, one step per call, until released. */
  timeRepeat?: () => void;
}

function navigables(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-nav]')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null,
  );
}

/**
 * A focused street view (any element inside [data-street]) translates its own arrows/D-pad. The street canvas in the
 * scene header is decorative ([aria-hidden], never focusable), so in Play today nothing inside [data-street] can hold
 * focus and this stays false; a future interactive street surface only has to add the attribute.
 */
function streetOwnsInput(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && active.closest('[data-street]') !== null;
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
export function focusFirst(selector = '[data-nav][data-autofocus], [data-nav]', preventScroll = false): void {
  requestAnimationFrame(() => {
    const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => !(e as HTMLButtonElement).disabled);
    el?.focus({ preventScroll });
  });
}

const BUTTON = { A: 0, B: 1, LB: 4, RB: 5, RT: 7, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
const REPEAT_MS = 180;
const HOLD_DELAY_MS = 420;
const HOLD_STEP_MS = 240;

export function useNav(handlers: NavHandlers, enabled = true): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range' && !e.key.startsWith('Arrow')) return;
      // The street panel owns the pad and arrows while it is focused; Esc/B there hands focus back.
      if (streetOwnsInput()) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range' && e.key === 'ArrowRight') return;
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        if (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'range' && e.key === 'ArrowLeft') return;
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'Escape') ref.current.back?.();
      else if (e.key === 'Enter' && !['BUTTON', 'A'].includes(target.tagName)) (e.repeat ? ref.current.timeRepeat ?? ref.current.timeAdvance : ref.current.timeAdvance)?.();
      else if (e.key === '[') ref.current.bumper?.(-1);
      else if (e.key === ']') ref.current.bumper?.(1);
      else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey) ref.current.digit?.(Number(e.key));
    };
    window.addEventListener('keydown', onKey);

    let raf = 0;
    let prev: boolean[] = [];
    let lastMove = 0;
    let rtSince = 0;
    let rtLast = 0;
    const poll = (t: number) => {
      const pad = navigator.getGamepads?.().find((p) => p && p.connected);
      if (pad) {
        const pressed = pad.buttons.map((b) => b.pressed);
        const down = (i: number) => pressed[i] && !prev[i];
        const stickY = pad.axes[1] ?? 0;
        const stickX = pad.axes[0] ?? 0;
        const street = streetOwnsInput();
        const wantNext = !street && (pressed[BUTTON.DOWN] || pressed[BUTTON.RIGHT] || stickY > 0.6 || stickX > 0.6);
        const wantPrev = !street && (pressed[BUTTON.UP] || pressed[BUTTON.LEFT] || stickY < -0.6 || stickX < -0.6);
        if ((wantNext || wantPrev) && t - lastMove > REPEAT_MS) {
          moveFocus(wantNext ? 1 : -1);
          lastMove = t;
        }
        if (!wantNext && !wantPrev) lastMove = 0;
        if (!street && down(BUTTON.A)) (document.activeElement as HTMLElement | null)?.click();
        if (!street && down(BUTTON.B)) ref.current.back?.();
        if (!street && down(BUTTON.RT)) {
          ref.current.timeAdvance?.();
          rtSince = t;
          rtLast = t;
        }
        // Holding RT runs time on: after a short pause, one step every HOLD_STEP_MS until it is let go.
        if (!street && pressed[BUTTON.RT] && prev[BUTTON.RT] && t - rtSince > HOLD_DELAY_MS && t - rtLast > HOLD_STEP_MS) {
          ref.current.timeRepeat?.();
          rtLast = t;
        }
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
    };
  }, [enabled]);
}
