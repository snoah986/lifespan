import type { DistrictProfile } from './types';

/** Interwar semis in pebbledash and red brick, with the High Road and the stadium as its landmarks. */
const profile: DistrictProfile = {
  id: "Wembley",
  slug: "wembley",
  blurb: "Interwar semis in pebbledash and red brick, with the High Road and the stadium as its landmarks.",
  palette: 'suburban-warm',
  facade: 'pebbledash',
  roof: 'clay',
  shops: 'awnings',
  terrace: 2,
  bays: 0.65,
  green: 0.9,
  props: 0.95,
  walls: [
    { surface: 'render', shade: 'dash', weight: 4 },
    { surface: 'brick', shade: 'red', weight: 4 },
    { surface: 'render', shade: 'stucco', weight: 1 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
