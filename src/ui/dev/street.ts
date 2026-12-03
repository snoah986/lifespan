/**
 * Dev-only street preview (not part of the build): `npm run dev`, then open
 *   /dev/street.html?year=1962&season=winter&class=working&wealth=getting_by&hood=Bermondsey&seed=demo
 */
import { buildStreet, type StreetClass, type Wealth } from '../../render/street/layout';
import type { Season } from '../../render/street/palette';
import { StreetView } from '../../render/street/StreetView';

const q = new URLSearchParams(location.search);
const scene = buildStreet({
  seed: q.get('seed') ?? 'demo',
  neighbourhood: q.get('hood') ?? 'Bermondsey',
  socialClass: (q.get('class') ?? 'working') as StreetClass,
  year: Number(q.get('year') ?? 1962),
  season: (q.get('season') ?? 'summer') as Season,
  wealth: (q.get('wealth') ?? 'getting_by') as Wealth,
});
document.getElementById('label')!.textContent = `${scene.streetName} · ${scene.params.year} ${scene.params.season} · ${scene.weather} · ${scene.palette.era}`;
void StreetView.create(document.getElementById('host')!).then((v) => {
  v.show(scene);
  document.body.dataset.ready = '1';
});
