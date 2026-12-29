import type { DistrictProfile } from './types';

/** Long brick terraces and post-war estates round a market street. */
const profile: DistrictProfile = {
  id: "Walworth",
  slug: "walworth",
  blurb: "Long brick terraces and post-war estates round a market street.",
  palette: 'inner-brick',
  facade: 'brick',
  roof: 'slate',
  shops: 'awnings',
  terrace: 8,
  bays: 0.5,
  green: 0.55,
  props: 1.05,
  walls: [
    { surface: 'brick', shade: 'red', weight: 5 },
    { surface: 'brick', shade: 'soot', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
