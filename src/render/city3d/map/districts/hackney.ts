import type { DistrictProfile } from './types';

/** Georgian and Victorian stock-brick terraces, warehouses and canal-side streets. */
const profile: DistrictProfile = {
  id: "Hackney",
  slug: "hackney",
  blurb: "Georgian and Victorian stock-brick terraces, warehouses and canal-side streets.",
  palette: 'inner-brick',
  facade: 'stock',
  roof: 'slate',
  shops: 'mixed',
  terrace: 9,
  bays: 0.5,
  green: 0.8,
  props: 1.15,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
