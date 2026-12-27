/**
 * Street furniture (owned by Freebuff: docs/agents/FREEBUFF_PROPS.md). Every prop is one function that returns one
 * coloured shape: standing on the ground at 0,0, facing +z, one unit is a metre. No textures, no lights, no state.
 */
import type { BufferGeometry } from 'three';
import { ball, box, melt, tube } from '../shapes';
import type { Style } from '../look';

export const PROP_KINDS = ['lamp', 'postbox', 'bench', 'bin', 'phone', 'busstop', 'hydrant', 'planter', 'newsstand', 'stall', 'bikerack', 'charger', 'camera', 'skip'] as const;
export type PropKind = (typeof PROP_KINDS)[number];
export interface PropAsk { year: number; style: Style; /** Lamps are lit. */ lit: boolean }

const METAL = '#3a4147';
export const PROPS: Record<PropKind, (ask: PropAsk) => BufferGeometry> = {
  lamp: ({ year, style, lit }) => {
    const glow = lit ? '#ffe2a0' : '#e8e4d6';
    // 1. Before 1965: a cast-iron post with a lantern on top.
    if (year < 1965) {
      const iron = style === 'american' ? '#23282a' : style === 'german' ? '#1f2623' : '#2e4038';
      const post = [
        tube(0.16, 0.26, 0.24, 0, 0.12, 0, iron, 10),
        tube(0.09, 0.13, 0.16, 0, 0.32, 0, iron, 10),
        tube(0.06, 0.08, 3.33, 0, 2.065, 0, iron, 8),
        box(style === 'german' ? 0.56 : style === 'american' ? 0.44 : 0.5, 0.06, 0.06, 0, 3.66, 0, iron),
        tube(0.12, 0.07, 0.1, 0, 3.78, 0, iron, 10),
      ];
      const finial = ball(0.04, 0, 4.5, 0, iron);
      if (style === 'british') return melt([...post, tube(0.17, 0.25, 0.46, 0, 4.03, 0, glow, 6), tube(0.03, 0.27, 0.22, 0, 4.37, 0, iron, 6), finial]);
      if (style === 'american') return melt([...post, ball(0.24, 0, 4.04, 0, glow, 0.95), tube(0.03, 0.2, 0.24, 0, 4.38, 0, iron, 8), finial]);
      return melt([...post, tube(0.19, 0.29, 0.42, 0, 4.01, 0, glow, 4), tube(0.02, 0.34, 0.27, 0, 4.355, 0, iron, 4), finial]);
    }
    // 2. 1965 to 2005: a plain column with one arm over the road.
    if (year <= 2005) {
      if (style === 'british') return melt([tube(0.07, 0.13, 6, 0, 3, 0, '#9a9c95', 8), tube(0.15, 0.2, 0.34, 0, 0.17, 0, '#85877f', 8), box(0.09, 0.09, 1.65, 0, 5.96, 0.8, '#8f918b'), box(0.3, 0.12, 0.64, 0, 5.9, 1.5, '#787e7d'), box(0.24, 0.03, 0.54, 0, 5.83, 1.5, glow)]);
      if (style === 'american') return melt([tube(0.065, 0.11, 6, 0, 3, 0, '#4d5860', 8), tube(0.14, 0.17, 0.5, 0, 0.25, 0, '#414b52', 8), box(0.08, 0.08, 1.6, 0, 5.92, 0.8, '#4d5860'), tube(0.09, 0.23, 0.18, 0, 5.88, 1.5, '#465057', 10), tube(0.16, 0.16, 0.04, 0, 5.78, 1.5, glow, 10)]);
      return melt([tube(0.06, 0.11, 6, 0, 3, 0, '#8c918c', 8), tube(0.13, 0.16, 0.42, 0, 0.21, 0, '#7f8581', 8), box(0.07, 0.07, 1.6, 0, 5.97, 0.8, '#7f8581'), box(0.22, 0.1, 0.72, 0, 5.93, 1.5, '#3c4246'), box(0.17, 0.03, 0.6, 0, 5.87, 1.5, glow)]);
    }
    // 3. After 2005: slim dark steel with a flat thin head.
    if (style === 'british') return melt([tube(0.04, 0.075, 6, 0, 3, 0, '#3b4247', 8), tube(0.1, 0.13, 0.42, 0, 0.21, 0, '#343b40', 8), box(0.055, 0.055, 1.62, 0, 5.96, 0.8, '#3b4247'), box(0.3, 0.045, 0.56, 0, 5.945, 1.5, '#33393d'), box(0.24, 0.02, 0.48, 0, 5.916, 1.5, glow)]);
    if (style === 'american') return melt([tube(0.04, 0.075, 6, 0, 3, 0, '#22272b', 8), tube(0.1, 0.13, 0.42, 0, 0.21, 0, '#1e2326', 8), box(0.055, 0.055, 1.62, 0, 5.96, 0.8, '#22272b'), box(0.25, 0.05, 0.62, 0, 5.947, 1.5, '#1d2225'), box(0.19, 0.02, 0.54, 0, 5.915, 1.5, glow)]);
    return melt([tube(0.04, 0.07, 6, 0, 3, 0, '#2f393b', 8), tube(0.1, 0.12, 0.42, 0, 0.21, 0, '#2a3335', 8), box(0.05, 0.05, 1.62, 0, 5.96, 0.8, '#2f393b'), box(0.34, 0.04, 0.5, 0, 5.943, 1.5, '#283234'), box(0.28, 0.02, 0.42, 0, 5.916, 1.5, glow)]);
  },
  postbox: ({ style }) => style === 'british' ? melt([
    tube(0.24, 0.22, 1.2, 0, 0.65, 0, '#c22a26', 14),
    tube(0.28, 0.28, 0.12, 0, 0.06, 0, '#1f1f22', 14),
    tube(0.28, 0.22, 0.12, 0, 1.31, 0, '#c22a26', 14),
    box(0.26, 0.05, 0.06, 0, 1.24, 0.23, '#1f1f22'),
    box(0.18, 0.12, 0.02, 0, 1.12, 0.24, '#e9e4d6')
  ]) : style === 'american' ? melt([
    box(0.55, 0.9, 0.45, 0, 0.8, 0, '#2a4b8d'),
    ball(0.27, 0, 1.3, 0, '#2a4b8d', 0.5),
    box(0.4, 0.05, 0.06, 0, 1.05, 0.23, '#1f1f22'),
    box(0.06, 0.35, 0.06, -0.2, 0.175, 0.14, METAL),
    box(0.06, 0.35, 0.06, 0.2, 0.175, 0.14, METAL),
    box(0.06, 0.35, 0.06, -0.2, 0.175, -0.14, METAL),
    box(0.06, 0.35, 0.06, 0.2, 0.175, -0.14, METAL)
  ]) : melt([
    box(0.45, 0.6, 0.35, 0, 0.9, 0, '#e6b522'),
    box(0.3, 0.05, 0.06, 0, 1.05, 0.18, '#1f1f22'),
    box(0.06, 0.8, 0.06, 0, 0.4, 0, METAL)
  ]),
  bench: ({ year, style }) => {
    const end = year < 1985 ? '#2e3438' : '#8c918c';
    const wood = style === 'american' ? '#3f6b57' : style === 'german' ? '#a67c4e' : '#94673f';
    return melt([
      ...[-0.15, 0, 0.15].map((z) => box(1.6, 0.05, 0.12, 0, 0.45, z, wood)),
      ...[0.66, 0.82].map((y) => box(1.6, 0.12, 0.05, 0, y, -0.24, wood)),
      ...[-0.68, 0.68].flatMap((x) => [box(0.07, 0.425, 0.44, x, 0.2125, 0, end), box(0.07, 0.5, 0.05, x, 0.65, -0.28, end)]),
    ]);
  },
  bin: ({ year, style }) => {
    // Until the mid-1970s: a ribbed metal dustbin with a lid and a handle.
    if (year < 1975) return melt([
      tube(0.26, 0.22, 0.72, 0, 0.36, 0, '#8d9492', 14),
      ...[0.18, 0.36, 0.54].map((y) => tube(0.265, 0.265, 0.03, 0, y, 0, '#737a78', 14)),
      tube(0.1, 0.29, 0.09, 0, 0.77, 0, '#9ba29f', 14),
      box(0.16, 0.04, 0.03, 0, 0.84, 0, '#5d6462'),
    ]);
    // After that: a post-mounted litter bin, in the colour that country's councils like.
    const body = style === 'german' ? '#d9742b' : style === 'american' ? '#2f5d46' : '#23272c';
    return melt([
      tube(0.24, 0.21, 0.82, 0, 0.45, 0, body, 14),
      tube(0.19, 0.19, 0.05, 0, 0.03, 0, '#3a4147', 14),
      tube(0.265, 0.265, 0.05, 0, 0.88, 0, '#c9b16a', 14),
      box(0.3, 0.12, 0.03, 0, 0.7, 0.23, '#e9e4d6'),
    ]);
  },
  phone: ({ year, style }) => {
    if (year > 2016) return melt([box(0.7, 2.2, 0.25, 0, 1.1, 0, '#24282d'), box(0.56, 1.3, 0.02, 0, 1.35, 0.14, '#6fb7c9'), box(0.5, 0.04, 0.22, 0, 0.72, 0.12, '#3a4147')]);
    const c = style === 'british' ? '#c22a26' : style === 'german' ? '#e6b522' : '#b8c0c4';
    const band = style === 'american' ? [box(0.88, 0.12, 0.88, 0, 2.28, 0, '#2f5d8a')] : [];
    // British booth: thin painted bars make three panes across and two down on every face.
    const panes = style === 'british' ? [
      ...[-0.123, 0.123].flatMap((x) => [box(0.026, 2.1, 0.024, x, 1.2, 0.376, c), box(0.026, 2.1, 0.024, x, 1.2, -0.376, c)]),
      ...[-0.123, 0.123].flatMap((z) => [box(0.024, 2.1, 0.026, 0.376, 1.2, z, c), box(0.024, 2.1, 0.026, -0.376, 1.2, z, c)]),
      box(0.75, 0.026, 0.024, 0, 1.2, 0.376, c), box(0.75, 0.026, 0.024, 0, 1.2, -0.376, c),
      box(0.024, 0.026, 0.75, 0.376, 1.2, 0, c), box(0.024, 0.026, 0.75, -0.376, 1.2, 0, c),
    ] : [];
    const rails = style === 'british' ? [] : [box(0.86, 0.05, 0.86, 0, 0.9, 0, c), box(0.86, 0.05, 0.86, 0, 1.55, 0, c)];
    return melt([box(0.86, 0.12, 0.86, 0, 0.06, 0, c), box(0.86, 0.05, 0.86, 0, 0.145, 0, c), box(0.86, 0.3, 0.86, 0, 2.35, 0, c), ball(0.36, 0, 2.48, 0, c, 0.4), box(0.74, 2.1, 0.74, 0, 1.2, 0, '#a9c3c7'), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => box(0.09, 2.2, 0.09, x! * 0.39, 1.2, z! * 0.39, c)), ...rails, ...band, ...panes]);
  },
  busstop: ({ year, style }) => {
    const accent = style === 'british' ? '#c22a26' : style === 'american' ? '#2a4b8d' : '#e6b522';
    if (year < 1975) return melt([
      tube(0.04, 0.055, 2.7, 0, 1.35, 0, METAL),
      box(0.46, 0.46, 0.05, 0, 2.55, 0.04, accent),
      box(0.34, 0.12, 0.03, 0, 2.55, 0.068, '#e9e4d6'),
      box(0.32, 0.24, 0.04, 0, 1.45, 0.045, '#e9e4d6'),
      box(0.24, 0.04, 0.02, 0, 1.51, 0.07, '#3a4147'),
      box(0.18, 0.03, 0.02, 0, 1.4, 0.07, '#3a4147'),
    ]);
    return melt([
      box(2.6, 0.08, 1.2, 0, 2.4, -0.2, '#c7ced1'),
      box(2.6, 0.09, 0.06, 0, 2.4, 0.41, accent),
      box(2.5, 2.36, 0.05, 0, 1.18, -0.75, '#a9c3c7'),
      box(0.05, 2.36, 1.2, -1.25, 1.18, -0.2, '#a9c3c7'),
      box(0.07, 2.4, 0.07, -1.25, 1.2, 0.3, METAL),
      box(0.07, 2.4, 0.07, 1.25, 1.2, 0.3, METAL),
      box(1.6, 0.06, 0.35, 0, 0.45, -0.5, '#94673f'),
      box(1.6, 0.35, 0.05, 0, 0.65, -0.7, '#94673f'),
      box(0.05, 0.42, 0.05, -0.62, 0.21, -0.45, METAL),
      box(0.05, 0.42, 0.05, 0.62, 0.21, -0.45, METAL),
      box(0.42, 0.3, 0.05, 1.1, 2.3, 0.35, accent),
      box(0.3, 0.09, 0.03, 1.1, 2.3, 0.43, '#e9e4d6'),
    ]);
  },
  hydrant: ({ style }) => style === 'american' ? melt([
    tube(0.13, 0.15, 0.6, 0, 0.3, 0, '#c8342c', 10),
    ball(0.14, 0, 0.62, 0, '#c8342c', 0.8),
    box(0.42, 0.12, 0.12, 0, 0.42, 0, '#e3d7b4'),
    box(0.12, 0.12, 0.42, 0, 0.42, 0, '#e3d7b4'),
    box(0.08, 0.08, 0.08, 0, 0.72, 0, '#c8342c')
  ]) : melt([
    tube(0.09, 0.1, 0.9, 0, 0.45, 0, '#26282c', 10),
    ball(0.1, 0, 0.92, 0, '#26282c'),
    tube(0.105, 0.105, 0.06, 0, 0.82, 0, '#d9d4c7', 10)
  ]),
  planter: ({ year }) => year < 1985 ? melt([
    box(1.2, 0.45, 0.5, 0, 0.22, 0, '#8a6a4c'),
    ...[-0.45, -0.22, 0, 0.22, 0.45].map((x, i) => ball(0.16, x, 0.52, 0, ['#6fa552', '#d8708a', '#e8b84a', '#c96a7a', '#7fae5a'][i] as string, 0.7))
  ]) : melt([
    tube(0.48, 0.42, 0.42, 0, 0.21, 0, '#c9c2b6', 12),
    tube(0.5, 0.5, 0.05, 0, 0.44, 0, '#b8b1a5', 12),
    ...[-0.28, -0.14, 0, 0.14, 0.28].map((x, i) => ball(0.15, x, 0.5, (i % 2 ? 0.08 : -0.08), ['#6fa552', '#d8708a', '#e8b84a', '#c96a7a', '#7fae5a'][i] as string, 0.7))
  ]),

  // Second set: one each beside the door it belongs to, or along the kerb once the year has them (street.ts).
  newsstand: ({ year, style }) => {
    const body = style === 'british' ? (year < 1970 ? '#3f5a4a' : '#8c3a34') : style === 'american' ? (year < 1970 ? '#355a63' : '#2f5d8a') : (year < 1970 ? '#5f6b4a' : '#b8862b');
    const accent = style === 'british' ? '#c22a26' : style === 'american' ? '#2a4b8d' : '#e6b522';
    return melt([
      box(1.6, 2, 1, 0, 1, -0.15, body),
      box(1.4, 0.9, 0.04, 0, 1.45, 0.36, '#2b2622'),
      box(1.7, 0.08, 1.5, 0, 2.05, 0, '#e9e4d6'),
      box(1.7, 0.13, 0.06, 0, 1.98, 0.74, accent),
      box(1.6, 0.06, 0.5, 0, 0.9, 0.55, '#94673f'),
      ...[-0.55, -0.18, 0.18, 0.55].map((x, i) => box(0.3, 0.05, 0.38, x, 0.96, 0.55, ['#e9e4d6', '#c9503f', '#8fa7b0', '#e8b84a'][i]!)),
      ...[-0.45, 0, 0.45].map((x) => box(0.32, 0.42, 0.03, x, 1.6, 0.39, '#d9d4c7')),
    ]);
  },
  stall: ({ year, style }) => {
    const stripe = style === 'british' ? (year < 1980 ? '#2f6b4f' : '#c9503f') : style === 'american' ? (year < 1980 ? '#2f6d7a' : '#2a4b8d') : (year < 1980 ? '#7f8a52' : '#d9a13a');
    return melt([
      box(2.2, 0.08, 1, 0, 0.85, 0, '#94673f'),
      box(2.1, 0.72, 0.05, 0, 0.45, 0.45, stripe),
      ...[-1.05, 1.05].flatMap((x) => [-0.45, 0.45].map((z) => box(0.06, 2.2, 0.06, x, 1.1, z, METAL))),
      ...[-1, -0.6, -0.2, 0.2, 0.6, 1].map((x, i) => box(0.4, 0.06, 1.4, x, 2.2, 0, i % 2 ? '#e9e4d6' : stripe)),
      ...[-0.8, -0.27, 0.27, 0.8].map((x) => box(0.48, 0.14, 0.8, x, 0.96, 0, '#b98b5a')),
      ...[-0.8, -0.27, 0.27, 0.8].map((x, i) => ball(0.22, x, 1.04, 0, ['#c9503f', '#7fae5a', '#e8b84a', '#d9742b'][i]!, 0.6)),
    ]);
  },
  bikerack: ({ year, style }) => {
    const metal = style === 'british' ? '#30363a' : style === 'american' ? '#8c918c' : '#4f6b58';
    return melt([
      ...[-0.6, 0, 0.6].flatMap((x) => [box(0.05, 0.8, 0.05, x, 0.4, -0.3, metal), box(0.05, 0.8, 0.05, x, 0.4, 0.3, metal), box(0.05, 0.05, 0.65, x, 0.8, 0, metal)]),
      ...(year >= 2005 ? [box(1.3, 0.05, 0.05, 0, 0.32, 0.3, metal)] : []),
    ]);
  },
  charger: ({ year, style }) => {
    const body = year < 2030 ? '#e9ecec' : '#24282d';
    const band = style === 'british' ? '#2f8f5b' : style === 'american' ? '#2f6fb0' : '#e0a52e';
    return melt([
      box(0.4, 0.08, 0.3, 0, 0.04, 0, METAL),
      box(0.35, 1.4, 0.22, 0, 0.75, 0, body),
      box(0.24, 0.2, 0.02, 0, 1.2, 0.12, '#6fb7c9'),
      box(0.35, 0.05, 0.24, 0, 0.95, 0, band),
      box(0.1, 0.16, 0.08, 0, 0.72, 0.14, '#1f1f22'),
      box(0.03, 0.5, 0.03, 0.12, 0.5, 0.13, '#1f1f22'),
    ]);
  },
  camera: ({ year, style }) => {
    const pole = style === 'british' ? '#3a4147' : style === 'american' ? '#8f9697' : '#4f5a52';
    const cabinet = style === 'british' ? '#33393d' : style === 'american' ? '#6f7779' : '#465048';
    return year < 2030 ? melt([
      tube(0.05, 0.08, 4, 0, 2, 0, pole),
      box(0.3, 0.5, 0.2, 0, 0.8, 0, cabinet),
      box(0.05, 0.05, 0.4, 0, 3.9, 0.2, pole),
      box(0.16, 0.16, 0.45, 0, 4.05, 0.35, '#e9ecec'),
      box(0.12, 0.12, 0.03, 0, 4.05, 0.59, '#1f1f22'),
    ]) : melt([
      tube(0.05, 0.08, 4, 0, 2, 0, '#e9ecec'),
      tube(0.2, 0.2, 0.08, 0, 4.04, 0, '#e9ecec', 12),
      ball(0.17, 0, 3.98, 0, '#1f1f22', 0.9),
    ]);
  },
  skip: ({ year, style }) => {
    const body = style === 'british' ? '#d8a03a' : style === 'american' ? '#2f5d46' : '#d9742b';
    const trim = style === 'british' ? '#8a6a2f' : style === 'american' ? '#1f4030' : '#a3541c';
    return melt([
      box(1.74, 0.1, 0.94, 0, 0.05, 0, body),
      box(1.8, 0.8, 0.06, 0, 0.5, 0.5, body), box(1.8, 0.8, 0.06, 0, 0.5, -0.5, body),
      box(0.06, 0.8, 1, -0.88, 0.5, 0, body), box(0.06, 0.8, 1, 0.88, 0.5, 0, body),
      ...(year >= 1985 ? [box(1.8, 0.08, 0.08, 0, 0.82, 0.5, trim), box(0.08, 0.08, 1.04, -0.88, 0.82, 0, trim), box(0.08, 0.08, 1.04, 0.88, 0.82, 0, trim), box(1.8, 0.08, 0.08, 0, 0.82, -0.5, trim)] : []),
      box(1.7, 0.5, 0.9, 0, 0.4, 0, '#6d665c'),
      box(1.2, 0.06, 0.2, -0.1, 0.8, 0.1, '#94673f'), box(0.5, 0.3, 0.4, 0.45, 0.75, -0.15, '#b9b3a6'), box(0.08, 0.9, 0.3, -0.5, 0.75, -0.2, '#e9e4d6'),
    ]);
  },
};
