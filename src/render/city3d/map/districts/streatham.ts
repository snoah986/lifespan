import type { DistrictProfile } from './types';

/** Interwar semis and Victorian terraces along the high road. */
const profile: DistrictProfile = {
  id: "Streatham",
  slug: "streatham",
  blurb: "Interwar semis and Victorian terraces along the high road.",
  palette: 'suburban-warm',
  facade: 'pebbledash',
  roof: 'clay',
  shops: 'awnings',
  terrace: 6,
  bays: 0.65,
  green: 0.95,
  props: 0.9,
  walls: [
    { surface: 'render', shade: 'dash', weight: 4 },
    { surface: 'brick', shade: 'red', weight: 4 },
    { surface: 'render', shade: 'stucco', weight: 1 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
