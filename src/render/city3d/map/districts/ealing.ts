import type { DistrictProfile } from './types';

/** Leafy Edwardian and interwar streets of red brick and pale render, with white stucco bays and wide buff pavements. */
const profile: DistrictProfile = {
  id: "Ealing",
  slug: "ealing",
  blurb: "Leafy Edwardian and interwar streets of red brick and pale render, with white stucco bays and wide buff pavements.",
  palette: 'suburban-green',
  facade: 'mixed',
  roof: 'slate',
  shops: 'blinds',
  terrace: 4,
  bays: 0.8,
  green: 1.25,
  props: 0.85,
  walls: [
    { surface: 'brick', shade: 'red', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 3 },
    { surface: 'render', shade: 'stucco', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
  ],
  street: {
    paving: '#c2b59b',
    kerb: '#a99c84',
    hedges: 0.3,
    verge: 0,
    trees: 1.25,
    bay: 'stucco',
  },
};

export default profile;
