import { describe, expect, it } from 'vitest';
import { streetKey } from './streetKeys';

const at = (over: Partial<{ hidden: boolean; phoneOut: boolean; chartOpen: boolean; typing: boolean }> = {}) => ({ hidden: false, phoneOut: false, chartOpen: false, typing: false, ...over });

describe('street keyboard shortcuts', () => {
  it('lets the map search box have its letters: typing m, v or p is not a shortcut', () => {
    for (const key of ['m', 'M', 'v', 'V', 'p', 'P']) expect(streetKey({ key }, at({ chartOpen: true, typing: true })), key).toBe('none');
    expect(streetKey({ key: 'Escape' }, at({ chartOpen: true, typing: true }))).toBe('close-map');
  });

  it('opens the full map with M, the small mini-map with V, and the phone with P', () => {
    expect(streetKey({ key: 'm' }, at())).toBe('toggle-map');
    expect(streetKey({ key: 'M' }, at())).toBe('toggle-map');
    expect(streetKey({ key: 'v' }, at())).toBe('toggle-mini-map');
    expect(streetKey({ key: 'p' }, at())).toBe('phone');
    expect(streetKey({ key: 'm' }, at({ chartOpen: true }))).toBe('toggle-map');
    expect(streetKey({ key: 'v' }, at({ chartOpen: true }))).toBe('none');
    expect(streetKey({ key: 'p' }, at({ chartOpen: true }))).toBe('none');
    expect(streetKey({ key: 'm' }, at({ phoneOut: true }))).toBe('none');
  });

  it('closes the map first, then the phone, then pauses; ignores hidden, held and modified keys', () => {
    expect(streetKey({ key: 'Escape' }, at({ chartOpen: true, phoneOut: true }))).toBe('close-map');
    expect(streetKey({ key: 'Escape' }, at({ phoneOut: true }))).toBe('close-phone');
    expect(streetKey({ key: 'Escape' }, at())).toBe('toggle-pause');
    expect(streetKey({ key: 'm' }, at({ hidden: true }))).toBe('none');
    expect(streetKey({ key: 'm', repeat: true }, at())).toBe('none');
    expect(streetKey({ key: 'm', ctrlKey: true }, at())).toBe('none');
    expect(streetKey({ key: 'v', metaKey: true }, at())).toBe('none');
    expect(streetKey({ key: 'q' }, at())).toBe('none');
  });
});
