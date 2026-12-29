import type { DistrictProfile } from './types';

/** Dense Victorian terraces and a busy high street. */
const profile: DistrictProfile = {
  id: "Brixton",
  slug: "brixton",
  blurb: "Dense Victorian terraces and a busy high street.",
  palette: 'high-street',
  facade: 'brick',
  roof: 'slate',
  shops: 'awnings',
  terrace: 9,
  bays: 0.65,
  green: 0.65,
  props: 1.2,
  walls: [
    { surface: 'brick', shade: 'red', weight: 5 },
    { surface: 'brick', shade: 'soot', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
