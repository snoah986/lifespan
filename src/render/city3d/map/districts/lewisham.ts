import type { DistrictProfile } from './types';

/** Victorian terraces and estates round a busy town-centre crossing. */
const profile: DistrictProfile = {
  id: "Lewisham",
  slug: "lewisham",
  blurb: "Victorian terraces and estates round a busy town-centre crossing.",
  palette: 'high-street',
  facade: 'stock',
  roof: 'mixed',
  shops: 'awnings',
  terrace: 6,
  bays: 0.55,
  green: 1.0,
  props: 1.0,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
