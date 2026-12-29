import type { DistrictProfile } from './types';

/** Georgian and stock-brick terraces beside the creek and newer blocks. */
const profile: DistrictProfile = {
  id: "Deptford",
  slug: "deptford",
  blurb: "Georgian and stock-brick terraces beside the creek and newer blocks.",
  palette: 'riverside-pale',
  facade: 'stock',
  roof: 'slate',
  shops: 'mixed',
  terrace: 7,
  bays: 0.5,
  green: 0.75,
  props: 1.0,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
