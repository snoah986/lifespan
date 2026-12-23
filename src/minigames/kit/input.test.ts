import { describe, expect, it } from 'vitest';
import { Camera } from './camera';
import { InputState, PRESS_BUFFER_MS, TAP_SPLIT_MS } from './input';

describe('kit input', () => {
  it('latches just-pressed for exactly one step', () => {
    const input = new InputState();
    input.press('confirm');
    expect(input.wasPressed('confirm')).toBe(false);
    input.update(16);
    expect(input.wasPressed('confirm')).toBe(true);
    expect(input.held('confirm')).toBe(true);
    input.update(16);
    expect(input.wasPressed('confirm')).toBe(false);
    expect(input.held('confirm')).toBe(true);
    input.release('confirm');
    input.update(16);
    expect(input.wasReleased('confirm')).toBe(true);
    expect(input.held('confirm')).toBe(false);
    expect(input.wasReleased('confirm')).toBe(true);
    input.update(16);
    expect(input.wasReleased('confirm')).toBe(false);
  });

  it('ignores repeat presses while held and releases of unheld buttons', () => {
    const input = new InputState();
    input.release('left');
    input.press('left');
    input.press('left');
    input.update(16);
    input.release('left');
    input.update(16);
    input.release('left');
    input.update(16);
    expect(input.wasReleased('left')).toBe(false);
  });

  it('keeps a press in the buffer for 120 ms and lets a game consume it', () => {
    const input = new InputState();
    input.press('confirm');
    input.update(50);
    expect(input.buffered('confirm')).toBe(true);
    input.update(50);
    expect(input.buffered('confirm')).toBe(true);
    input.update(PRESS_BUFFER_MS - 100 + 1);
    expect(input.buffered('confirm')).toBe(false);
    expect(input.consume('confirm')).toBe(false);

    input.press('alt');
    input.update(20);
    expect(input.consume('alt')).toBe(true);
    expect(input.consume('alt')).toBe(false);
  });

  it('splits a short tap from a hold at 100 ms', () => {
    const input = new InputState();
    input.press('alt');
    input.update(TAP_SPLIT_MS - 30);
    input.release('alt');
    input.update(16);
    expect(input.wasTapped('alt')).toBe(true);
    expect(input.wasHoldReleased('alt')).toBe(false);

    input.press('confirm');
    input.update(TAP_SPLIT_MS + 5);
    expect(input.holding('confirm')).toBe(true);
    expect(input.holdMs('confirm')).toBeCloseTo(TAP_SPLIT_MS + 5, 5);
    input.release('confirm');
    input.update(16);
    expect(input.wasHoldReleased('confirm')).toBe(true);
    expect(input.holdReleasedMs('confirm')).toBeCloseTo(TAP_SPLIT_MS + 5, 5);
    expect(input.wasTapped('confirm')).toBe(false);
  });

  it('turns held directions into a normalised move vector', () => {
    const input = new InputState();
    expect(input.moveVector()).toEqual({ x: 0, y: 0 });
    input.press('right');
    input.press('up');
    input.update(16);
    const v = input.moveVector();
    expect(v.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(v.y).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(input.moveX()).toBe(1);
    expect(input.moveY()).toBe(-1);
    expect(input.anyPressed(['up'])).toBe(true);
    expect(input.sincePress('right')).toBe(16);
  });

  it('maps pointer screen coordinates into world space through a camera', () => {
    const camera = new Camera({ x: 0, y: 0, zoom: 2, width: 200, height: 100 });
    const input = new InputState();
    input.setPointer({ x: 150, y: 70, kind: 'down' }, camera);
    expect(input.pointer.down).toBe(true);
    expect(input.pointer.x).toBeCloseTo(25, 6);
    expect(input.pointer.y).toBeCloseTo(10, 6);
    input.update(16);
    expect(input.pointer.justDown).toBe(true);
    expect(input.pointer.down).toBe(true);
    expect(input.pointer.moved).toBe(true);
    input.setPointer({ x: 150, y: 70, kind: 'up' }, camera);
    input.update(16);
    expect(input.pointer.justUp).toBe(true);
    expect(input.pointer.justDown).toBe(false);
    expect(input.pointer.down).toBe(false);
    expect(input.pointerWorld(camera)).toEqual({ x: 25, y: 10 });
  });

  it('reset clears held keys and buffers', () => {
    const input = new InputState();
    input.press('confirm');
    input.update(16);
    input.reset();
    expect(input.held('confirm')).toBe(false);
    expect(input.wasPressed('confirm')).toBe(false);
    expect(input.buffered('confirm')).toBe(false);
    expect(input.elapsedMs).toBe(0);
  });
});
