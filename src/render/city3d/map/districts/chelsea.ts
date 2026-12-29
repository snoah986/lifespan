import type { DistrictProfile } from './types';

/** Painted stucco terraces, red-brick mansion flats and King’s Road shopfronts. */
const profile: DistrictProfile = {
  id: "Chelsea",
  slug: "chelsea",
  blurb: "Painted stucco terraces, red-brick mansion flats and King’s Road shopfronts.",
  palette: 'stucco-cream',
  facade: 'stucco',
  roof: 'slate',
  shops: 'awnings',
  terrace: 8,
  bays: 0.4,
  green: 0.95,
  props: 1.0,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
