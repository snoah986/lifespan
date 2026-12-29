import type { DistrictProfile } from './types';

/** Victorian and 1930s terraces with gardens and local parades. */
const profile: DistrictProfile = {
  id: "Catford",
  slug: "catford",
  blurb: "Victorian and 1930s terraces with gardens and local parades.",
  palette: 'suburban-warm',
  facade: 'brick',
  roof: 'clay',
  shops: 'blinds',
  terrace: 6,
  bays: 0.62,
  green: 1.05,
  props: 0.85,
  walls: [
    { surface: 'brick', shade: 'red', weight: 5 },
    { surface: 'brick', shade: 'soot', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
