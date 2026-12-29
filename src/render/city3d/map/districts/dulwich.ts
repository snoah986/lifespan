import type { DistrictProfile } from './types';

/** Villas and stucco fronts in leafy streets around the village. */
const profile: DistrictProfile = {
  id: "Dulwich",
  slug: "dulwich",
  blurb: "Villas and stucco fronts in leafy streets around the village.",
  palette: 'outer-green',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 3,
  bays: 0.75,
  green: 1.45,
  props: 0.7,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
