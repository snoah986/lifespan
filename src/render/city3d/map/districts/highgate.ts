import type { DistrictProfile } from './types';

/** Stock brick and stucco villas stepping up towards the Heath. */
const profile: DistrictProfile = {
  id: "Highgate",
  slug: "highgate",
  blurb: "Stock brick and stucco villas stepping up towards the Heath.",
  palette: 'suburban-green',
  facade: 'mixed',
  roof: 'slate',
  shops: 'blinds',
  terrace: 5,
  bays: 0.68,
  green: 1.3,
  props: 0.75,
  walls: [
    { surface: 'brick', shade: 'red', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 3 },
    { surface: 'render', shade: 'stucco', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
  ],
};

export default profile;
