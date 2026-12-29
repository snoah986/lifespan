import type { DistrictProfile } from './types';

/** Wharves, warehouses and brick terraces near the river. */
const profile: DistrictProfile = {
  id: "Bermondsey",
  slug: "bermondsey",
  blurb: "Wharves, warehouses and brick terraces near the river.",
  palette: 'industrial',
  facade: 'brick',
  roof: 'mixed',
  shops: 'plain',
  terrace: 6,
  bays: 0.4,
  green: 0.7,
  props: 0.95,
  walls: [
    { surface: 'brick', shade: 'red', weight: 5 },
    { surface: 'brick', shade: 'soot', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
