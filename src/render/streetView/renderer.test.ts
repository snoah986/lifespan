import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../../engine/rng';
import { dayFromYmd } from '../../engine/calendar';
import { streetPropsFor } from '../../ui/streetView';

const pixi = vi.hoisted(() => ({ render: vi.fn(), resize: vi.fn(), tickerAdd: vi.fn(), stageChildrenAtRender: [] as number[] }));

vi.mock('pixi.js/unsafe-eval', () => ({}));
vi.mock('pixi.js', () => {
  class FakeContainer {
    x = 0;
    y = 0;
    children: unknown[] = [];
    addChild(...children: unknown[]) { this.children.push(...children); }
  }
  class FakeGraphics {
    visible = true;
    x = 0;
    y = 0;
    scale = { set: vi.fn() };
    clear() { return this; }
    getBounds() { return { x: 0, y: 0, width: 0, height: 0 }; }
  }
  const Graphics = new Proxy(FakeGraphics, {
    construct(Target) {
      const instance = new Target();
      return new Proxy(instance, {
        get(target, key, receiver) {
          if (Reflect.has(target, key)) return Reflect.get(target, key, receiver);
          return () => receiver;
        },
      });
    },
  });
  class FakeText {
    text = '';
    visible = true;
    width = 80;
    height = 20;
    anchor = { set: vi.fn() };
    scale = { set: vi.fn() };
    position = { set: vi.fn() };
    constructor(options: { text?: string }) { this.text = options.text ?? ''; }
  }
  class FakeApplication {
    stage = new FakeContainer();
    renderer = { resize: pixi.resize, render: pixi.render };
    ticker = { add: pixi.tickerAdd, remove: vi.fn() };
    async init() {}
    render() {
      pixi.stageChildrenAtRender.push(this.stage.children.length);
      pixi.render();
    }
    destroy() {}
  }
  return { Application: FakeApplication, Container: FakeContainer, Graphics, Text: FakeText };
});

import { StreetView } from './renderer';

const originalDocument = globalThis.document;

afterEach(() => {
  if (originalDocument) Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
  else Reflect.deleteProperty(globalThis, 'document');
  vi.clearAllMocks();
});

describe('StreetView startup', () => {
  it('draws the populated Pixi stage immediately after its first rebuild', async () => {
    const canvas = { dataset: {} as Record<string, string>, style: {}, parentNode: null };
    const host = {
      clientWidth: 960,
      clientHeight: 220,
      offsetWidth: 960,
      offsetHeight: 220,
      getBoundingClientRect: () => ({ width: 960, height: 220 }),
      appendChild: () => {},
    };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => canvas },
    });
    const view = new StreetView(
      host as unknown as HTMLElement,
      streetPropsFor({ seed: 'fresh-life', day: dayFromYmd(2026, 1, 1), socialClass: 'working', neighbourhood: 'Bermondsey', happiness: 50, health: 50 }),
      { rng: createRng('fresh-life', 'stage_scene') },
    );

    await view.start();

    expect(pixi.resize).toHaveBeenCalledWith(960, 240);
    expect(pixi.render).toHaveBeenCalledTimes(1);
    expect(pixi.stageChildrenAtRender).toEqual([5]);
    expect(pixi.tickerAdd).toHaveBeenCalledTimes(1);
    view.destroy();
  });
});
