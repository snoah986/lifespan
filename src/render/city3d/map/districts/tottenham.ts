import type { DistrictProfile } from './types';

/** Long stock-brick terraces mixed with post-war estates and a wide high street. */
const profile: DistrictProfile = {
  id: "Tottenham",
  slug: "tottenham",
  blurb: "Long stock-brick terraces mixed with post-war estates and a wide high street.",
  palette: 'inner-brick',
  facade: 'stock',
  roof: 'slate',
  shops: 'awnings',
  terrace: 6,
  bays: 0.55,
  green: 0.75,
  props: 1.05,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
