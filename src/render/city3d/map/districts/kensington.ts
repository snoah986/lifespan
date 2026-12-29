import type { DistrictProfile } from './types';

/** Stucco terraces, mansion blocks and embassy frontages. */
const profile: DistrictProfile = {
  id: "Kensington",
  slug: "kensington",
  blurb: "Stucco terraces, mansion blocks and embassy frontages.",
  palette: 'stucco-cream',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 9,
  bays: 0.35,
  green: 1.1,
  props: 0.9,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
