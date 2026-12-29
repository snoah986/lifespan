import type { DistrictProfile } from './types';

/** 1930s suburban semis and post-war estates. */
const profile: DistrictProfile = {
  id: "Eltham",
  slug: "eltham",
  blurb: "1930s suburban semis and post-war estates.",
  palette: 'suburban-green',
  facade: 'pebbledash',
  roof: 'clay',
  shops: 'blinds',
  terrace: 2,
  bays: 0.5,
  green: 1.2,
  props: 0.75,
  walls: [
    { surface: 'render', shade: 'dash', weight: 4 },
    { surface: 'brick', shade: 'red', weight: 4 },
    { surface: 'render', shade: 'stucco', weight: 1 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
