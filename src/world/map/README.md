# The real map

The squares in `london/` (and any other city's folder) are made from OpenStreetMap by `tools/map/fetch.ts`.

**Map data © OpenStreetMap contributors**, available under the Open Database Licence: https://www.openstreetmap.org/copyright

The squares are a derived database and stay under that licence. The game must say "Map data © OpenStreetMap contributors"
wherever these streets are shown. Do not edit a square by hand: change the baker and bake it again.

The map is today's. A building only knows when it was built if somebody has written it down, so older years need care.

## Fuel-station POIs

`pois.ts` exposes a small stable station list for the first Wembley–Neasden–Finchley corridor. Display names are fictional;
the location records point to present-day forecourts and are available in game only from 2026. Coordinates are approximate
address/postcode positions, not surveyed pump entrances, so the street (`src/render/city3d/map/live.ts`) puts each forecourt on
the nearest clear roadside ground within 140 m. The fill button only shows with your car stopped at the pump. Older opening dates are not established here.

Location references checked for this pass:

- Empire Way forecourt, HA9 0EW: [Esso station listing](https://www.esso.co.uk/en-gb/find-station/100370791), plus [postcode coordinates](https://www.getthedata.com/postcode/HA9-0EW).
- North Circular Road forecourt, 369 North Circular Road, Neasden: [station address](https://www.ukmotoring.co.uk/fuel-prices/stations/shell-neasdon-nw10-0ph/) and [postcode coordinates](https://www.getthedata.com/postcode/NW10-0PH).
- 407 High Road, North Finchley: [station address](https://www.allinlondon.co.uk/directory/petrol-stations/73330-bp-connect) and [postcode coordinates](https://www.getthedata.com/postcode/N12-0AP).

## What is drawn on top of it (Wembley first)

`src/render/city3d/map` adds what the map does not say, by rules that work for any district: shops with made-up names along anything
called a High Road, High Street, Broadway or Parade (`shopSigns.ts`); trees, lamps, banners and people on footpaths 12 m wide or more;
marked bays in car parks; planters on open paving. Close up a square has full detail, to 340 m plain walls, and to 900 m only shapes, so
there is always a skyline. The stadium is a landmark (`stadium.ts`) and is drawn at any distance.
