/**
 * Display settings that belong to the player, not to a life: UI size and reduced motion. Stored in localStorage (the
 * renderer's own storage, in Electron and the browser alike) and applied as attributes on <html> for theme.css.
 */
import { useEffect, useState } from 'react';

export type UiSize = 'small' | 'medium' | 'large';

export interface UiSettings {
  size: UiSize;
  reduceMotion: boolean;
  /** How fast an emergency runs. */
  clock?: 'full' | 'slow' | 'stopped';
}

const KEY = 'lifespan-ui-settings';
const DEFAULTS: UiSettings = { size: 'medium', reduceMotion: false };

export function readUiSettings(): UiSettings {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      size: parsed.size === 'small' || parsed.size === 'large' ? parsed.size : 'medium',
      reduceMotion: parsed.reduceMotion === true,
      ...(parsed.clock === 'slow' || parsed.clock === 'stopped' ? { clock: parsed.clock } : {}),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function applyUiSettings(s: UiSettings): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.uiSize = s.size;
  document.documentElement.dataset.reduceMotion = String(s.reduceMotion);
}

const listeners = new Set<(s: UiSettings) => void>();

export function writeUiSettings(s: UiSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable: the setting still applies for this session.
  }
  applyUiSettings(s);
  for (const l of listeners) l(s);
}

export function useUiSettings(): [UiSettings, (s: UiSettings) => void] {
  const [s, set] = useState(readUiSettings);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return [s, writeUiSettings];
}

/** True when the player asked for less motion, or the OS does. */
export function motionReduced(): boolean {
  if (readUiSettings().reduceMotion) return true;
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
