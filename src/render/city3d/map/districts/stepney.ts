import type { DistrictProfile } from './types';

/** Dockside warehouses, brick terraces and newer infill beside the river. */
const profile: DistrictProfile = {
  id: "Stepney",
  slug: "stepney",
  blurb: "Dockside warehouses, brick terraces and newer infill beside the river.",
  palette: 'industrial',
  facade: 'mixed',
  roof: 'mixed',
  shops: 'plain',
  terrace: 5,
  bays: 0.4,
  green: 0.65,
  props: 1.0,
  walls: [
    { surface: 'brick', shade: 'red', weight: 3 },
    { surface: 'stock', shade: 'stock', weight: 3 },
    { surface: 'render', shade: 'stucco', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
  ],
};

export default profile;
