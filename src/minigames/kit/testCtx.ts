/** Shared fake 2D context for kit tests (not collected: no `.test.` in the name). */
export interface FakeCtx {
  readonly ctx: CanvasRenderingContext2D;
  /** Every string passed to fillText/strokeText, in order. */
  readonly texts: string[];
  /** Method names called on the context, in order. */
  readonly ops: string[];
  /** Method calls with arguments, for geometry assertions. */
  readonly calls: Array<{ name: string; args: unknown[] }>;
}

const GRADIENT = { addColorStop: () => undefined };

export function makeFakeCtx(): FakeCtx {
  const store: Record<string, unknown> = {};
  const texts: string[] = [];
  const ops: string[] = [];
  const calls: Array<{ name: string; args: unknown[] }> = [];
  let font = '12px Arial';

  const proxy = new Proxy(store, {
    get(target, prop) {
      if (prop === 'canvas') return { width: 1280, height: 720 };
      if (prop === 'font') return font;
      if (prop === 'measureText') {
        return (text: string) => {
          const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 12);
          return { width: String(text).length * Math.max(5, size * 0.56) };
        };
      }
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createConicGradient') {
        return (...args: unknown[]) => {
          ops.push(String(prop));
          calls.push({ name: String(prop), args });
          return GRADIENT;
        };
      }
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      if (prop === 'fillText' || prop === 'strokeText') {
        return (...args: unknown[]) => {
          ops.push(String(prop));
          calls.push({ name: String(prop), args });
          texts.push(String(args[0] ?? ''));
        };
      }
      if (prop in target) return target[prop as string];
      if (typeof prop === 'symbol') return undefined;
      return (...args: unknown[]) => {
        ops.push(String(prop));
        calls.push({ name: String(prop), args });
        return undefined;
      };
    },
    set(target, prop, value) {
      if (prop === 'font') font = String(value);
      else target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return { ctx: proxy, texts, ops, calls };
}
