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
  lamp: ({ year, lit }) => {
    const glow = lit ? '#ffe2a0' : '#e8e4d6';
    if (year < 1965) return melt([tube(0.06, 0.12, 4, 0, 2, 0, '#2e4038'), box(0.5, 0.06, 0.06, 0, 3.7, 0, '#2e4038'), tube(0.24, 0.14, 0.42, 0, 4.2, 0, glow, 6), tube(0.03, 0.27, 0.2, 0, 4.5, 0, '#2e4038', 6)]);
    if (year <= 2005) return melt([tube(0.07, 0.12, 6, 0, 3, 0, '#8c918c'), box(0.1, 0.09, 1.7, 0, 6, 0.8, '#8c918c'), box(0.28, 0.1, 0.64, 0, 5.94, 1.5, glow)]);
    return melt([tube(0.04, 0.07, 6, 0, 3, 0, '#565d64'), box(0.06, 0.05, 1.7, 0, 6, 0.8, '#565d64'), box(0.34, 0.04, 0.5, 0, 5.97, 1.5, glow)]);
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
    box(0.06, 0.35, 0.06, -0.2, 0.17, 0.14, METAL),
    box(0.06, 0.35, 0.06, 0.2, 0.17, -0.14, METAL)
  ]) : melt([
    box(0.45, 0.6, 0.35, 0, 0.9, 0, '#e6b522'),
    box(0.3, 0.05, 0.06, 0, 1.05, 0.18, '#1f1f22'),
    box(0.06, 0.8, 0.06, 0, 0.4, 0, METAL)
  ]),
  bench: ({ year }) => {
    const end = year < 1985 ? '#2e3438' : '#8c918c';
    return melt([
      ...[-0.15, 0, 0.15].map((z) => box(1.6, 0.05, 0.12, 0, 0.45, z, '#94673f')),
      ...[0.66, 0.82].map((y) => box(1.6, 0.12, 0.05, 0, y, -0.24, '#94673f')),
      ...[-0.68, 0.68].flatMap((x) => [box(0.07, 0.42, 0.44, x, 0.21, 0, end), box(0.07, 0.5, 0.05, x, 0.65, -0.28, end)]),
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
    const panes = style === 'british' ? [
      box(0.03, 2.1, 0.02, -0.24, 1.2, 0.38, c), box(0.03, 2.1, 0.02, 0.24, 1.2, 0.38, c),
      box(0.03, 2.1, 0.02, -0.24, 1.2, -0.38, c), box(0.03, 2.1, 0.02, 0.24, 1.2, -0.38, c),
      box(0.02, 2.1, 0.03, 0.38, 1.2, -0.24, c), box(0.02, 2.1, 0.03, 0.38, 1.2, 0.24, c),
      box(0.02, 2.1, 0.03, -0.38, 1.2, -0.24, c), box(0.02, 2.1, 0.03, -0.38, 1.2, 0.24, c)
    ] : [];
    return melt([box(0.86, 0.12, 0.86, 0, 0.06, 0, c), box(0.86, 0.3, 0.86, 0, 2.35, 0, c), ball(0.36, 0, 2.48, 0, c, 0.4), box(0.74, 2.1, 0.74, 0, 1.2, 0, '#a9c3c7'), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => box(0.09, 2.2, 0.09, x! * 0.39, 1.2, z! * 0.39, c)), box(0.86, 0.05, 0.86, 0, 0.9, 0, c), box(0.86, 0.05, 0.86, 0, 1.55, 0, c), ...band, ...panes]);
  },
  busstop: ({ year, style }) => year < 1975 ? melt([tube(0.04, 0.05, 2.7, 0, 1.35, 0, METAL), box(0.42, 0.42, 0.05, 0, 2.6, 0.04, style === 'british' ? '#c22a26' : '#2f6b4f'), box(0.3, 0.22, 0.04, 0, 1.45, 0.04, '#e9e4d6')])
    : melt([box(2.6, 0.08, 1.2, 0, 2.4, -0.2, '#c7ced1'), box(2.5, 1.7, 0.05, 0, 1.4, -0.75, '#a9c3c7'), box(0.05, 1.6, 1.2, -1.25, 0.8, -0.2, '#a9c3c7'), box(0.07, 2.4, 0.07, -1.25, 1.2, 0.3, METAL), box(0.07, 2.4, 0.07, 1.25, 1.2, 0.3, METAL), box(1.6, 0.06, 0.35, 0, 0.45, -0.5, '#94673f'), box(1.6, 0.35, 0.05, 0, 0.65, -0.7, '#94673f'), box(0.42, 0.3, 0.05, 1.1, 2.3, 0.35, style === 'british' ? '#c22a26' : '#2f6b4f')]),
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
  newsstand: ({ year }) => {
    const body = year < 1970 ? '#3f5a4a' : '#8c3a34';
    return melt([
      box(1.6, 2, 1, 0, 1, -0.15, body),
      box(1.4, 0.9, 0.04, 0, 1.45, 0.36, '#2b2622'),
      box(1.7, 0.08, 1.5, 0, 2.05, 0, '#e9e4d6'),
      box(1.6, 0.06, 0.5, 0, 0.9, 0.55, '#94673f'),
      ...[-0.55, -0.18, 0.18, 0.55].map((x, i) => box(0.3, 0.05, 0.38, x, 0.96, 0.55, ['#e9e4d6', '#c9503f', '#8fa7b0', '#e8b84a'][i]!)),
      ...[-0.45, 0, 0.45].map((x) => box(0.32, 0.42, 0.03, x, 1.6, 0.39, '#d9d4c7')),
    ]);
  },
  stall: ({ year }) => {
    const stripe = year < 1980 ? '#2f6b4f' : '#c9503f';
    return melt([
      box(2.2, 0.08, 1, 0, 0.85, 0, '#94673f'),
      box(2.1, 0.7, 0.05, 0, 0.45, 0.45, '#2f6b4f'),
      ...[-1.05, 1.05].flatMap((x) => [-0.45, 0.45].map((z) => box(0.06, 2.2, 0.06, x, 1.1, z, METAL))),
      ...[-1, -0.6, -0.2, 0.2, 0.6, 1].map((x, i) => box(0.4, 0.06, 1.4, x, 2.2, 0, i % 2 ? '#e9e4d6' : stripe)),
      ...[-0.8, -0.27, 0.27, 0.8].map((x) => box(0.48, 0.14, 0.8, x, 0.96, 0, '#b98b5a')),
      ...[-0.8, -0.27, 0.27, 0.8].map((x, i) => ball(0.22, x, 1.04, 0, ['#c9503f', '#7fae5a', '#e8b84a', '#d9742b'][i]!, 0.6)),
    ]);
  },
  bikerack: () => melt([
    ...[-0.6, 0, 0.6].flatMap((x) => [box(0.05, 0.8, 0.05, x, 0.4, -0.3, '#8c918c'), box(0.05, 0.8, 0.05, x, 0.4, 0.3, '#8c918c'), box(0.05, 0.05, 0.65, x, 0.8, 0, '#8c918c')]),
  ]),
  charger: ({ year }) => {
    const body = year < 2030 ? '#e9ecec' : '#24282d';
    return melt([
      box(0.4, 0.08, 0.3, 0, 0.04, 0, METAL),
      box(0.35, 1.4, 0.22, 0, 0.75, 0, body),
      box(0.24, 0.2, 0.02, 0, 1.2, 0.12, '#6fb7c9'),
      box(0.35, 0.05, 0.23, 0, 0.95, 0, '#5fae6a'),
      box(0.1, 0.16, 0.08, 0, 0.72, 0.14, '#1f1f22'),
      box(0.03, 0.5, 0.03, 0.12, 0.5, 0.13, '#1f1f22'),
    ]);
  },
  camera: ({ year }) => year < 2030 ? melt([
    tube(0.05, 0.08, 4, 0, 2, 0, METAL),
    box(0.3, 0.5, 0.2, 0, 0.8, 0, '#8c918c'),
    box(0.05, 0.05, 0.4, 0, 3.9, 0.2, METAL),
    box(0.16, 0.16, 0.45, 0, 4.05, 0.35, '#e9ecec'),
    box(0.12, 0.12, 0.03, 0, 4.05, 0.59, '#1f1f22'),
  ]) : melt([
    tube(0.05, 0.08, 4, 0, 2, 0, '#e9ecec'),
    tube(0.2, 0.2, 0.08, 0, 4.04, 0, '#e9ecec', 12),
    ball(0.17, 0, 3.98, 0, '#1f1f22', 0.9),
  ]),
  skip: ({ style }) => {
    const c = style === 'american' ? '#2f5d46' : '#d8a03a';
    return melt([
      box(1.4, 0.1, 0.9, 0, 0.05, 0, c), box(1.8, 0.8, 0.06, 0, 0.5, 0.5, c), box(1.8, 0.8, 0.06, 0, 0.5, -0.5, c),
      box(0.06, 0.8, 1, -0.88, 0.5, 0, c), box(0.06, 0.8, 1, 0.88, 0.5, 0, c),
      box(1.7, 0.5, 0.9, 0, 0.4, 0, '#6d665c'),
      box(1.2, 0.06, 0.2, -0.1, 0.8, 0.1, '#94673f'), box(0.5, 0.3, 0.4, 0.45, 0.75, -0.15, '#b9b3a6'), box(0.08, 0.9, 0.3, -0.5, 0.75, -0.2, '#e9e4d6'),
    ]);
  },
};
