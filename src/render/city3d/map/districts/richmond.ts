import type { DistrictProfile } from './types';

/** Georgian and Edwardian fronts on the hill and by the river. */
const profile: DistrictProfile = {
  id: "Richmond",
  slug: "richmond",
  blurb: "Georgian and Edwardian fronts on the hill and by the river.",
  palette: 'outer-green',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 5,
  bays: 0.72,
  green: 1.5,
  props: 0.75,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
