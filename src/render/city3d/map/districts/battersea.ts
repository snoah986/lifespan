import type { DistrictProfile } from './types';

/** Victorian terraces between the park, the river and the railway. */
const profile: DistrictProfile = {
  id: "Battersea",
  slug: "battersea",
  blurb: "Victorian terraces between the park, the river and the railway.",
  palette: 'inner-brick',
  facade: 'stock',
  roof: 'slate',
  shops: 'blinds',
  terrace: 8,
  bays: 0.75,
  green: 0.9,
  props: 1.0,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
