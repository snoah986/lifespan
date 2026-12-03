/**
 * Live street-view panel on the dashboard.
 *
 * Owns the PixiJS instance's lifetime and normalises keyboard, pointer and gamepad into the
 * contract's `StreetViewAction`s (DECISIONS.md #50 — the renderer never reads input devices).
 * While the panel has focus it takes the arrows / D-pad / Enter / A / A-D / Esc / B; the dashboard's
 * `useNav` stands down (see `streetOwnsInput` in nav.ts), so the two never both act on one press.
 * Esc or B hands navigation back to the dashboard.
 */
import { useEffect, useRef, useState } from 'react';
import type { StreetLocation, StreetViewAction, StreetViewHandle, StreetViewProps } from '../contracts/render';
import { createRng } from '../engine/rng';
import streetView from '../render/streetView';
import { focusFirst } from './nav';

export interface StreetViewPanelProps {
  /** Save seed: the render stream is derived from it, so the street looks the same on reload. */
  seed: string;
  snapshot: StreetViewProps;
  onSelectLocation: (location: StreetLocation) => void;
}

const KEYS: Record<string, StreetViewAction> = {
  ArrowRight: 'focus_next',
  ArrowLeft: 'focus_prev',
  Enter: 'select',
  Space: 'select',
  KeyD: 'pan_right',
  KeyA: 'pan_left',
};

/** Standard mapping: D-pad left/right walk the street, A visits, LB/RB pan. */
const PAD: ReadonlyArray<readonly [number, StreetViewAction]> = [
  [14, 'focus_prev'],
  [15, 'focus_next'],
  [0, 'select'],
  [4, 'pan_left'],
  [5, 'pan_right'],
];

const PAN_REPEAT_MS = 260;

function streetHasFocus(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && active.closest('[data-street]') !== null;
}

export function StreetViewPanel({ seed, snapshot, onSelectLocation }: StreetViewPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<StreetViewHandle | null>(null);
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const selectRef = useRef(onSelectLocation);
  selectRef.current = onSelectLocation;

  const [focusName, setFocusName] = useState<string | null>(null);
  const [hoverName, setHoverName] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const handle = streetView.mount(host, snapshotRef.current, {
      rng: createRng(`${seed}:street-view`, 'render:street-view'),
      onFocusChange: (location) => setFocusName(location?.name ?? null),
      onHoverLocation: (location) => setHoverName(location?.name ?? null),
      onSelectLocation: (location) => selectRef.current(location),
    });
    handleRef.current = handle;
    if (host.clientWidth > 0 && host.clientHeight > 0) handle.resize(host.clientWidth, host.clientHeight);

    const leave = () => focusFirst('.card [data-nav], .time [data-nav]');

    const down = (event: KeyboardEvent) => {
      if (!streetHasFocus()) return;
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        event.preventDefault();
        leave();
        return;
      }
      const action = KEYS[event.code];
      if (!action || event.repeat) return;
      // Capture + stop: useNav's window listeners must not also move dashboard focus.
      event.stopImmediatePropagation();
      event.preventDefault();
      handle.handleAction(action, true);
    };
    const up = (event: KeyboardEvent) => {
      if (!streetHasFocus()) return;
      const action = KEYS[event.code];
      if (!action) return;
      event.stopImmediatePropagation();
      handle.handleAction(action, false);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);

    const pointer = (kind: 'move' | 'down' | 'up') => (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      handle.handlePointer({ x: event.clientX - rect.left, y: event.clientY - rect.top, kind });
    };
    const move = pointer('move');
    const press = pointer('down');
    const release = pointer('up');
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerdown', press);
    host.addEventListener('pointerup', release);

    let raf = 0;
    let previous: boolean[] = [];
    let panAfter = 0;
    const poll = (time: number) => {
      const pad = Array.from(navigator.getGamepads?.() ?? []).find((candidate) => candidate?.connected);
      if (pad && streetHasFocus()) {
        for (const [index, action] of PAD) {
          const pressed = Boolean(pad.buttons[index]?.pressed);
          if (pressed !== Boolean(previous[index])) handle.handleAction(action, pressed);
        }
        if (pad.buttons[1]?.pressed && !previous[1]) leave();
        const x = pad.axes[0] ?? 0;
        if (Math.abs(x) > 0.6 && time > panAfter) {
          handle.handleAction(x > 0 ? 'pan_right' : 'pan_left', true);
          panAfter = time + PAN_REPEAT_MS;
        }
        previous = pad.buttons.map((button) => button.pressed);
      } else {
        previous = [];
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerdown', press);
      host.removeEventListener('pointerup', release);
      handle.destroy();
      handleRef.current = null;
    };
  }, [seed]);

  useEffect(() => {
    handleRef.current?.update(snapshot);
  }, [snapshot]);

  const hint = hoverName ?? focusName ?? 'Click a building';

  return (
    <section className="street" data-street data-nav tabIndex={0} aria-label="Street view">
      <div className="street-canvas" ref={hostRef} />
      <p className="street-hint">
        {hint} · Arrows or D-pad to walk · Enter or A to visit · Esc or B to leave
      </p>
    </section>
  );
}
