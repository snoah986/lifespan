import type { DistrictProfile } from './types';

/** Victorian terraces, converted workshops and a lively high street. */
const profile: DistrictProfile = {
  id: "Peckham",
  slug: "peckham",
  blurb: "Victorian terraces, converted workshops and a lively high street.",
  palette: 'high-street',
  facade: 'stock',
  roof: 'slate',
  shops: 'awnings',
  terrace: 8,
  bays: 0.6,
  green: 0.65,
  props: 1.2,
  walls: [
    { surface: 'stock', shade: 'stock', weight: 6 },
    { surface: 'stock', shade: 'yellow', weight: 2 },
    { surface: 'brick', shade: 'red', weight: 1 },
    { surface: 'render', shade: 'render', weight: 1 },
  ],
};

export default profile;
