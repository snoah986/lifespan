/**
 * The invented clubs of the football world, strongest first. Real league structure, no real clubs (owner decision).
 * `z` marks the home region: the south-east in England, Berlin and the east in Germany, the New York area in the US.
 */
import type { City, Country } from '../world/historyTypes';

export interface ClubSeed {
  name: string;
  home: boolean;
}

/** `*` marks a home-region club. */
const parse = (list: string): ClubSeed[] =>
  list
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => (x.startsWith('*') ? { name: x.slice(1), home: true } : { name: x, home: false }));

const UK = parse(`
Northbridge City, *Thamesmead United, Kingsferry Rovers, Ashworth Albion, *Lea Valley Athletic, Mersebank, Harbour Town,
Calderbrook United, *Wexley Athletic, Tynemoor, Stannerley Wanderers, Coldwater Rovers, *Southmarsh, Aldermoor City,
Trentholme, *Kew Bridge Rovers, Brackendale, Ravensgate United, Sallowfield, Oakhampton Vale, *Vauxmoor, Hexley Town,
Irwell Bank, *Medhurst Town, Dunmere Athletic, Carrow Cross, Wolverley Albion, *Portslade Mariners, Belthorpe, Quarrybank,
*Swanscliffe United, Leamside, Fenwick Dale, *Chalkwell Town, Marlstone Rovers, Harrowgate Spa Town, Netherby County,
*Downsview Albion, Skelbrook, Rothmere, *Hallingbury, Greystoke Town, Whitecross City, *Brightling Rovers, Penhallow Argyle,
Ormsby Vale, *Estuary Town, Clayhanger, Thornaby Moor, *Stourbrook, Longmarsh, Cragside United, *Weald County, Barrowden,
Millom Bridge, *Oxmoor City, Stavely Works, Hatherleigh, *Reedham Town, Kirkby Cross, Selbrook, *Folkesmere, Winterbourne
Athletic, Pikesworth, *Guildmere City, Denholme, Saltersgate, *Ashcombe Forest, Priorsfield, Wharfedale Works,
*Luddesdown, Cobridge Vale, Ansley Colliery, *Basingford Town, Tewksworth, Marram Sands, Ferrybridge Works, Ollerdale, Barmoor Colliery, Clitherdale, Garswick, Haverthwaite, Ribbleside, Tansley Mill, Wickersgill, Cleckthorpe,
Dearnebridge, Loxton Vale, Ainsdale Sands Rovers, Birkmoor, Fleetmere, Hucklow, Ravenscar Cliff, Thorpe Marsh, Wensley Bridge, Alvechase,
Kidsgrove Potters, Blaymoor Miners, Seaburn Shore, Goolewater, Nethercote Loom, Penwortham Moss,
*Crayhurst, Holbeach Moor,
*Epping Vale, Brigham Priory, *Harlington Borough, *Bermondsey Tanners, *Woolwich Reach, *Leyton Marsh, *Tooting Vale,
*Ealing Common, *Hackney Wick Albion, *Dartmoor Heath, *Staines Lock, *Barking Creek, *Kingsbury Green, *Lewisham Hope,
*Purfleet Quay, *Harrow Weald Works, *Romford Market, *Chertsey Lock, *Enfield Chase, *Bromley Common, *Slough Trading,
*Hounslow Heath, *Gravesend Pilots, *Maidenhead Bridge, *Hendon Aero, *Sutton Downs, *Clapton Mills, *Uxbridge Moor,
*Walton Weir, *Canvey Sands, *Tilbury Docks, *Billericay Hill, *Dulwich Mount, *Hitchin Priory, *Cray Paper Mills,
*Carshalton Springs, *Cheshunt Nurseries, *Windsor Great Park, *Erith Marsh, *Finchley Lodge, *Wembley Triangle,
*Ilford Broadway, *Molesey Island, *Leatherhead Mole, *Aveley Marshes, *Boreham Heath, *Croydon Hurst, *Peckham Rye Athletic,
*Millwall Basin, *Brentford Dock, *Tottenham Lock, *Fulham Creek, *Charlton Pits, *Walthamstow Reservoir, *Southall Works`);

const DE = parse(`
Borussia Elbufer, Rot-Weiß Rheinau, TSV Isartal, SV Westfalenhöhe, FC Mainbogen, *Union Moabit, SC Hansaport, VfL Ruhrstadt,
Fortuna Niersbach, SV Neckarstern, 1. FC Pegnitztal, SG Taunusblick, VfB Remsgold, Eintracht Leinefeld, FC Schwarzwaldtor,
SV Weserdeich, TSG Kraichblick, FC Lechbrücke, VfL Alleruhn, *FC Havelland 09, Blau-Weiß Emscher, SC Donaustauf, Arminia Senne,
KSV Fuldaaue, FC Saarlohe, Alemannia Wurm, SV Oderhaff, Viktoria Sieglar, SpVgg Rednitz, TuS Moselkern, VfR Bergstraße,
Preußen Aasee, SC Siegerbach, FC Kinzigtal, *Dynamo Elbflorenz Vorstadt, SV Lippeaue, *Chemie Pleißetal, Wacker Innstadt,
Eintracht Nahetal, VfL Hase, *FC Saaletor, SV Ammersee, TSV Nordheide, *Rot-Weiß Gerasee, FC Bodanrück, Holstein Förde,
SC Paderquell, *Hansa Warnow, VfB Lahnaue, SV Darmbach, *Energie Spreewald, FC Illertal, TuS Haardt, *Motor Zwickauer Mulde,
Kickers Bieberer, SV Elversgrund, *SV Spreetal, *Hertha Panke, *Tasmanische Britzer, *Tennis Dahlem 1900, *Wacker Seeufer,
*Blau-Weiß Trabrennbahn, *Spandauer Havel, *Minerva Pankufer, *Viktoria Luftbrücke, *Alemannia Haselhorst, *SC Brunnenviertel,
*Kickers Südring, *VfB Hermsdorf Nord, *Rapide Schäfersee, *BFC Südstern Kreuzberg, *Lichterfelder Kanal, *Concordia Rollberg,
*Sparta Herzberge, *Türkspor Oranien, *Berolina Rummelsburger See, *Adler Mahlsdorf, *Grün-Weiß Neukölln Ufer, *SC Staaken Flugfeld,
*Köpenicker Wald, *Eintracht Friedenau, *Stern Buckower Feld, *Preußen Teltowkanal, *Zehlendorfer Eichen, *Fortuna Pankow Nord,
*Optik Havelstadt, *Stahl Finowtal, *Babelsberg Park, *Lok Rangierbahnhof, *Germania Bülowbogen, *SV Schlachtenufer, *Borussia Friedrichsfelde`);

const US = parse(`
Hudson FC, Bay Union, Lakeshore United, Desert Rangers, Capital City SC, *Brooklyn Harbor SC, Emerald Sound, Lone Star Athletic,
Harbor Colonials, Peachtree SC, Rose City Lumber, Gulf Coast Tides, Mile High Summit, Steel Valley, Golden State Mariners,
Twin Lakes FC, Motor City Forge, *Meadowlands Stars, Liberty Bell SC, Riverbend St. Louis, Queen City Royals, Sunshine Flamingos,
Music Row FC, Salt Flats SC, Prairie Winds, Bluegrass Colts, Magnolia SC, Alamo Lancers, Cascade Loggers, Ocean State Whalers,
*Long Island Sound FC, Cape Fear Pilots, Copper Canyon, Ozark Union, Buckeye Mills, Great Lakes Freight, Palmetto Tide,
High Plains Drovers, Sierra Miners, Keystone Coal, Tidewater SC, *Paterson Silk, *Yonkers Heights, *Newark Ironbound SC,
*Astoria Hellenic, *Ridgewood Germania, *Greenpoint White Eagles, *Bensonhurst Italia, *Bronx Celtic, *Jackson Heights Deportivo,
*Red Hook Longshore, *Hoboken Mariners, *Washington Heights Dominicans, *Flushing Meadow SC, *Bay Ridge Norsemen,
*Inwood Gaels, *Kearny Threadworks, *Harlem Renaissance SC, *Staten Island Ferrymen, *Elizabeth Portuguese`);

const US_WOMEN = parse(`
Hudson Comets, Bay City Current, Lakeshore Belles, Capital Monuments, Emerald Sound Reign, Peachtree Pioneers, Rose City Women,
*Brooklyn Harbor Women, Harbor Colonials Women, Carolina Pines, Lone Star Bluebonnets, Golden State Wave, Mile High Women,
*Meadowlands Sky, Liberty Bell Women, *Queens Borough Women, *Long Island Women, *Westchester Women, *Newark Women,
*Bronx United Women, *Staten Island Women, *Paterson Women, *Riverdale Women, *Bay Ridge Women`);

export const CLUB_SEEDS: Record<Country, { men: ClubSeed[]; women: ClubSeed[] }> = {
  UK: { men: UK, women: UK.slice(0, 26).map((c) => ({ ...c, name: `${c.name} Ladies` })) },
  DE: { men: DE, women: [...DE.filter((c) => c.home).slice(0, 22), ...DE.filter((c) => !c.home).slice(0, 10)].map((c) => ({ ...c, name: `${c.name} Frauen` })) },
  US: { men: US, women: US_WOMEN },
};

/** Districts for park sides, by city. */
export const LOCAL_PLACES: Record<City, readonly string[]> = {
  london: ['Hackney', 'Peckham', 'Walthamstow', 'Ealing', 'Lewisham', 'Brixton', 'Tottenham', 'Croydon', 'Wembley', 'Bermondsey'],
  new_york: ['Queens', 'Bronx', 'Flatbush', 'Astoria', 'Harlem', 'Bay Ridge', 'Jamaica', 'Bushwick', 'Inwood', 'Red Hook'],
  berlin: ['Kreuzberg', 'Wedding', 'Neukölln', 'Pankow', 'Spandau', 'Tempelhof', 'Steglitz', 'Moabit', 'Lichtenberg', 'Britz'],
};
export const LOCAL_SUFFIX: Record<City, { strong: readonly string[]; park: readonly string[] }> = {
  london: { strong: ['Sporting', 'Elite', 'United', 'Lions', 'Phoenix'], park: ['Rangers', 'Rovers', 'Colts', 'Juniors', 'Wanderers'] },
  new_york: { strong: ['Select', 'Sporting', 'United', 'Premier', 'Metros'], park: ['Rangers', 'Kickers', 'Colts', 'Hornets', 'Strikers'] },
  berlin: { strong: ['Sportfreunde', 'Eintracht', 'Fortuna', 'Kickers', 'Union 06'], park: ['Rot-Weiß', 'Blau-Gelb', 'Adler', 'Wacker', 'Olympia'] },
};

export const SCHOOL_NAMES: Record<City, readonly string[]> = {
  london: ['St Saviour’s, Hackney', 'Alleyn Road School', 'Copperfield Secondary', 'Holloway Vale', 'St Winifred’s, Ealing', 'Rye Lane School', 'Marsh Hill', 'Thornton Park'],
  new_york: ['P.S. 219 Queens', 'Fordham Heights', 'Bishop Molloy Prep', 'Bushwick Technical', 'Flatbush Union High', 'Inwood Park School', 'Harlem River High', 'Bay Ridge Academy'],
  berlin: ['Schule am Landwehrkanal', 'Humboldt-Schule Tegel', 'Lindenhof-Schule', 'Schule an der Panke', 'Fichtenberg-Schule', 'Rütli-Ufer-Schule', 'Albrecht-Schule Tempelhof', 'Schule am Plänterwald'],
};
