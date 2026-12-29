import type { DistrictProfile } from './types';

/** Docklands towers and modern infill among older terraces and water. */
const profile: DistrictProfile = {
  id: "Poplar",
  slug: "poplar",
  blurb: "Docklands towers and modern infill among older terraces and water.",
  palette: 'riverside-pale',
  facade: 'panel',
  roof: 'flat',
  shops: 'plain',
  terrace: 4,
  bays: 0.35,
  green: 0.7,
  props: 0.9,
  walls: [
    { surface: 'concrete', shade: 'pale', weight: 3 },
    { surface: 'render', shade: 'render', weight: 3 },
    { surface: 'brick', shade: 'soot', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
