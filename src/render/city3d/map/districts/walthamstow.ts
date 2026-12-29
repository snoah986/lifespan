import type { DistrictProfile } from './types';

/** Village-feel Victorian terraces in yellow stock brick. */
const profile: DistrictProfile = {
  id: "Walthamstow",
  slug: "walthamstow",
  blurb: "Village-feel Victorian terraces in yellow stock brick.",
  palette: 'stock-ochre',
  facade: 'stock',
  roof: 'slate',
  shops: 'blinds',
  terrace: 8,
  bays: 0.72,
  green: 0.9,
  props: 0.95,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
