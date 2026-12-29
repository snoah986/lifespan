import type { DistrictProfile } from './types';

/** Georgian and Edwardian villas, stucco fronts and garden walls under mature trees. */
const profile: DistrictProfile = {
  id: "Hampstead",
  slug: "hampstead",
  blurb: "Georgian and Edwardian villas, stucco fronts and garden walls under mature trees.",
  palette: 'stucco-cream',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 6,
  bays: 0.7,
  green: 1.35,
  props: 0.8,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
