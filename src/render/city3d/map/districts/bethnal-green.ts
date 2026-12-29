import type { DistrictProfile } from './types';

/** Tight Victorian brick terraces and estates off a crowded high street. */
const profile: DistrictProfile = {
  id: "Bethnal Green",
  slug: "bethnal-green",
  blurb: "Tight Victorian brick terraces and estates off a crowded high street.",
  palette: 'inner-brick',
  facade: 'brick',
  roof: 'slate',
  shops: 'awnings',
  terrace: 7,
  bays: 0.35,
  green: 0.55,
  props: 1.1,
  walls: [
    { surface: 'brick', shade: 'red', weight: 5 },
    { surface: 'brick', shade: 'soot', weight: 2 },
    { surface: 'render', shade: 'dash', weight: 2 },
    { surface: 'stock', shade: 'stock', weight: 1 },
  ],
};

export default profile;
