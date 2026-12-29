import type { DistrictProfile } from './types';

/** Georgian and Victorian terraces in stock brick and stucco. */
const profile: DistrictProfile = {
  id: "Camberwell",
  slug: "camberwell",
  blurb: "Georgian and Victorian terraces in stock brick and stucco.",
  palette: 'stock-ochre',
  facade: 'mixed',
  roof: 'slate',
  shops: 'mixed',
  terrace: 9,
  bays: 0.55,
  green: 0.75,
  props: 1.05,
  walls: [
    { surface: 'brick', shade: 'red', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 3 },
    { surface: 'render', shade: 'stucco', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
  ],
};

export default profile;
