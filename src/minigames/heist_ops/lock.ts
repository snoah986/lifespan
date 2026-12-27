/**
 * The lock: turn left or right until the picture shivers, wait for the pin to lift, and set it. Nothing here is how a
 * real lock works; it is only how one feels.
 */
import type { RandomStream } from '../../engine/rng';

export const LIFT_EVERY = 1150;
const TELL = 150;
export interface Lock {
  readonly pins: number; set: number;
  /** Where the dial is and where this pin wants it, in turns. */
  at: number; aim: number; turn: number;
  /** Time since the pin last began to lift, once the dial is on it; -1 while it is not. */
  lift: number;
  lifts: number;
  jamMs: number; rattles: number; clickMs: number;
  /** How far off still counts, in turns, and how long the pin stays up. */
  readonly slack: number; readonly up: number;
}

export function newLock(pins: number, forgive: number, rng: RandomStream): Lock {
  return { pins, set: 0, at: 0.25, aim: next(0.25, rng), turn: 0, lift: -1, lifts: 0, jamMs: 0, rattles: 0, clickMs: 0, slack: 0.035 * (1 + 0.25 * forgive), up: 330 * (1 + 0.25 * forgive) };
}
function next(at: number, rng: RandomStream): number { const go = 0.13 + rng.next() * 0.2; return rng.next() < 0.5 && at - go > 0.02 ? at - go : at + go < 0.98 ? at + go : at - go; }

/** 0 to 1: how hard the picture shivers. It grows as you come near. */
export const shiver = (l: Lock): number => Math.max(0, 1 - Math.abs(l.aim - l.at) / 0.14);
export const onIt = (l: Lock): boolean => Math.abs(l.aim - l.at) <= l.slack;
/** The pin is up: this is the moment. */
export const lifted = (l: Lock): boolean => l.lift >= TELL && l.lift <= TELL + l.up;

export function stepLock(l: Lock, dir: number, ms: number): void {
  const dt = ms / 1000;
  l.jamMs = Math.max(0, l.jamMs - ms); l.clickMs = Math.max(0, l.clickMs - ms);
  l.turn += (dir * 0.34 - l.turn) * Math.min(1, dt * 11);
  if (l.jamMs > 0) l.turn *= 0.8;
  l.at = Math.max(0, Math.min(1, l.at + l.turn * dt));
  if (!onIt(l) || l.jamMs > 0) { l.lift = -1; return; }
  if (l.lift < 0) { l.lift = 0; l.lifts++; } else { l.lift += ms; if (l.lift >= LIFT_EVERY) { l.lift = 0; l.lifts++; } }
}
/** Set the pin. True if it went. */
export function setPin(l: Lock, rng: RandomStream): 'set' | 'open' | 'rattle' | 'none' {
  if (l.jamMs > 0) return 'none';
  if (!lifted(l)) { l.jamMs = 520; l.rattles++; l.lift = -1; return 'rattle'; }
  l.set++; l.clickMs = 260; l.lift = -1; l.aim = next(l.at, rng);
  return l.set >= l.pins ? 'open' : 'set';
}
