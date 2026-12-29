import type { DistrictProfile } from './types';

/** Georgian and stock-brick villas beside the heath. */
const profile: DistrictProfile = {
  id: "Blackheath",
  slug: "blackheath",
  blurb: "Georgian and stock-brick villas beside the heath.",
  palette: 'outer-green',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 3,
  bays: 0.68,
  green: 1.4,
  props: 0.75,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
