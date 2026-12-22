/**
 * Street names for home addresses. The areas are real; the street names are the common stock of each city, dealt out
 * by the seed, so an address reads right without pointing at anybody's actual front door.
 */
import type { City } from '../world/historyTypes';

export const STREETS: Readonly<Record<City, readonly string[]>> = {
  london: [
    'Alma Road', 'Mafeking Street', 'Inkerman Terrace', 'Ladysmith Road', 'Tennyson Road', 'Cobden Street', 'Laburnum Grove', 'Station Parade',
    'Chapel Row', 'Sebastopol Road', 'Myrtle Road', 'Gladstone Avenue', 'Rosebery Gardens', 'Balfour Street', 'Orchard Lane', 'Wharf Road',
    'Beaconsfield Road', 'Foundry Lane', 'Albion Villas', 'Priory Road', 'Milton Grove', 'Nightingale Lane', 'Trafalgar Street', 'Vicarage Road',
    'Maple Street', 'Raglan Road', 'Hawthorn Avenue', 'Brewer’s Yard', 'St Anne’s Terrace', 'Palmerston Crescent',
  ],
  new_york: [
    'Linden Street', 'Halsey Place', 'Decatur Avenue', 'Willow Street', 'Hancock Place', 'Tillary Row', 'Madison Place', 'Juniper Avenue',
    'Van Pelt Street', 'Prospect Row', 'Monroe Street', 'Cedar Avenue', 'Sterling Street', 'Kosciusko Place', 'Harbor Street', 'Bleecker Row',
    'Grove Street', 'Carroll Avenue', 'Vernon Place', 'Hudson Terrace', 'Ditmas Row', 'Clinton Avenue', 'Garfield Street', 'Union Avenue',
    'Schermer Street', 'Park Terrace', 'Orchard Avenue', 'Bergen Row', 'Webster Place', 'Fulton Terrace',
  ],
  berlin: [
    'Lindenstraße', 'Bergstraße', 'Gartenstraße', 'Schulstraße', 'Goethestraße', 'Schillerstraße', 'Wilhelmstraße', 'Hafenweg', 'Mühlenstraße',
    'Birkenallee', 'Ahornweg', 'Bahnhofstraße', 'Kirchgasse', 'Uferstraße', 'Lessingstraße', 'Rosenweg', 'Kastanienallee', 'Feldstraße',
    'Brunnenstraße', 'Eichenallee', 'Marktstraße', 'Parkstraße', 'Humboldtstraße', 'Ziegelweg', 'Friedenstraße', 'Kiefernweg', 'Seestraße',
    'Wiesenweg', 'Turmstraße', 'Schleusenweg',
  ],
};
