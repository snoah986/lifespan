import type { DistrictProfile } from './types';

/** Low stucco and stock-brick villas among trees and greens. */
const profile: DistrictProfile = {
  id: "Barnes",
  slug: "barnes",
  blurb: "Low stucco and stock-brick villas among trees and greens.",
  palette: 'outer-green',
  facade: 'stucco',
  roof: 'slate',
  shops: 'blinds',
  terrace: 4,
  bays: 0.7,
  green: 1.4,
  props: 0.7,
  walls: [
    { surface: 'render', shade: 'stucco', weight: 5 },
    { surface: 'stock', shade: 'stock', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 2 },
    { surface: 'render', shade: 'pale', weight: 1 },
  ],
};

export default profile;
