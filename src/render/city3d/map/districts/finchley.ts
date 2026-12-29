import type { DistrictProfile } from './types';

/** Low 1930s semis with front gardens and hedge-lined avenues. */
const profile: DistrictProfile = {
  id: "Finchley",
  slug: "finchley",
  blurb: "Low 1930s semis with front gardens and hedge-lined avenues.",
  palette: 'suburban-warm',
  facade: 'pebbledash',
  roof: 'clay',
  shops: 'blinds',
  terrace: 1,
  bays: 0.55,
  green: 1.15,
  props: 0.75,
  walls: [
    { surface: 'render', shade: 'dash', weight: 4 },
    { surface: 'brick', shade: 'red', weight: 4 },
    { surface: 'render', shade: 'stucco', weight: 1 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
