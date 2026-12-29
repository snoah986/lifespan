import type { DistrictProfile } from './types';

/** Dense late-Victorian terraces and busy shop parades along the High Road. */
const profile: DistrictProfile = {
  id: "Wood Green",
  slug: "wood-green",
  blurb: "Dense late-Victorian terraces and busy shop parades along the High Road.",
  palette: 'high-street',
  facade: 'stock',
  roof: 'slate',
  shops: 'awnings',
  terrace: 7,
  bays: 0.7,
  green: 0.7,
  props: 1.15,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
