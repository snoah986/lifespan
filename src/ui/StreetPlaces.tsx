/** Tappable street places (B-S-05): buttons on the Feed street that open the matching page. */
import type { Game } from '../engine/game';
import type { PageId } from './frame/sections';
import { streetPlaces } from './streetPlaceModel';

export function StreetPlaces({ game, onPage }: { game: Game; onPage: (p: PageId) => void }) {
  const places = streetPlaces(game);
  return (
    <section className="street-places" aria-label="Around your street">
      <h2 className="eyebrow">Around your street</h2>
      <div className="street-places-row">
        {places.map((place) => (
          <button key={place.id} data-nav type="button" className="street-place" title={place.hint} onClick={() => onPage(place.page)}>
            <strong>{place.label}</strong>
            <small>{place.hint}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
