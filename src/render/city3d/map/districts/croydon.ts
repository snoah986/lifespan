import type { DistrictProfile } from './types';

/** Town-centre blocks and interwar suburbs with wide shopping streets. */
const profile: DistrictProfile = {
  id: "Croydon",
  slug: "croydon",
  blurb: "Town-centre blocks and interwar suburbs with wide shopping streets.",
  palette: 'high-street',
  facade: 'mixed',
  roof: 'flat',
  shops: 'awnings',
  terrace: 4,
  bays: 0.5,
  green: 1.0,
  props: 0.95,
  walls: [
    { surface: 'brick', shade: 'red', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 3 },
    { surface: 'render', shade: 'stucco', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
  ],
};

export default profile;
