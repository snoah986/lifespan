/**
 * The body everybody is made from: MakeHuman's free one (CC0, see CREDITS.md), packed by tools/people/pack.py. It is one
 * shape and a list of nudges to it (older, heavier, longer nose), so a person is a handful of numbers.
 * Units here are decimetres, feet down, facing +z. No DOM: this runs in tests too.
 */
export interface Body {
  /** Points on the body; the joints of the skeleton follow them in every array of positions. */
  points: number;
  bones: string[];
  parents: number[];
  rest: Float32Array;
  bone: Uint8Array;
  weight: Uint8Array;
  lip: Uint8Array;
  part: Record<'bust' | 'arms' | 'legs' | 'suit' | 'skirt' | 'eyes' | 'lashes', Uint16Array>;
  shapes: Map<string, { at: Uint16Array; by: Int16Array }>;
  unit: number;
}
interface Packed { unit: number; points: number; bones: string[]; parents: number[]; shapes: string[]; table: Record<string, [number, number, string]>; data: string }

async function unzip(b64: string): Promise<ArrayBuffer> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
let once: Promise<Body> | undefined;
/** Read once, and only when somebody is about to be drawn. */
export const loadBody = (): Promise<Body> => (once ??= read());
async function read(): Promise<Body> {
  const file = (await import('./body.json')).default as unknown as Packed;
  const buf = await unzip(file.data);
  const at = (n: string): [number, number] => { const t = file.table[n]!; return [t[0], t[1]]; };
  const u8 = (n: string): Uint8Array => new Uint8Array(buf, ...at(n));
  const u16 = (n: string): Uint16Array => new Uint16Array(buf, ...at(n));
  const i16 = (n: string): Int16Array => new Int16Array(buf, ...at(n));
  return {
    points: file.points, bones: file.bones, parents: file.parents, unit: file.unit,
    rest: Float32Array.from(i16('rest'), (v) => v / file.unit), bone: u8('bone'), weight: u8('weight'), lip: u8('lip'),
    part: { bust: u16('bust'), arms: u16('arms'), legs: u16('legs'), suit: u16('suit'), skirt: u16('skirt'), eyes: u16('eyes'), lashes: u16('lashes') },
    shapes: new Map(file.shapes.map((n) => [n, { at: u16(`m:${n}`), by: i16(`d:${n}`) }])),
  };
}

/** The body with every nudge applied: points, then joints. */
export function mould(body: Body, mix: Readonly<Record<string, number>>): Float32Array {
  const out = body.rest.slice();
  for (const [name, much] of Object.entries(mix)) {
    if (!much) continue;
    const s = body.shapes.get(name);
    if (!s) throw new Error(`No such shape: ${name}`);
    const n = s.at.length; const k = much / body.unit;
    for (let i = 0; i < n; i++) { const o = s.at[i]! * 3; out[o]! += s.by[i]! * k; out[o + 1]! += s.by[n + i]! * k; out[o + 2]! += s.by[2 * n + i]! * k; }
  }
  return out;
}
export const jointAt = (body: Body, p: Float32Array, bone: string): [number, number, number] => { const o = (body.points + body.bones.indexOf(bone)) * 3; return [p[o]!, p[o + 1]!, p[o + 2]!]; };
