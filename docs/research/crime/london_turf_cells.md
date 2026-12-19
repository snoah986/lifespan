# London — turf cell geography (C-CR-02)

For `docs/CRIME_REDESIGN.md` §4 (turf cells below districts). This is research and geography, not a content pack.
All crews in the game are **fictional**; this file names real postcode districts, real places and real public
boundaries only. No real gang, gang member, victim or living criminal is named.

Confidence: `high` = official/primary geography or the repo's own data; `medium` = reference/secondary source;
`low` = editorial or inferred game mapping. Source ids point to §4.

## 1. Geography layer

- A **cell** is a London outward postcode district plus its named place (e.g. `N22 Wood Green`, `SE15 Peckham`).
  It nests inside a game district from `src/data/london.ts`; one district can contain more than one cell and cells
  can cross borough boundaries.
- The ONS Postcode Directory (ONSPD) links postcodes to statutory geographies (local authority, LSOA, etc.); the
  outward district is the first part of the postcode (the part before the space). [S4, high]
- The GLA publishes a map of postcode districts inside the Greater London Authority boundary; use it to keep
  cells inside London and to see where a district straddles a boundary. [S3, high]
- London postal districts do not map one-to-one to boroughs; some districts are partly in more than one borough
  and some outer districts extend beyond the GLA boundary. [S1, medium]
- Cell ownership in the game is fictional and dynamic. The real geography is fixed; the crew that holds a cell
  changes with the neighbourhood economy sim and the player's own acts.
- `src/data/london.ts` has 30 game neighbourhoods in three editorial class bands (working / middle / upper). Treat
  those bands as the game's starting class tag, not as a historical fact about every street in the cell. [S5, high]

Boundary caveats for the map:
- `N6` Highgate crosses Haringey and Camden; `SE3` Blackheath crosses Lewisham and Greenwich; `SE15` Peckham and
  `SE21` Dulwich are both in Southwark but sit in different class bands in the game data. [S1, S5]
- `E14` Poplar/Isle of Dogs includes the Canary Wharf office district inside the same postcode district as older
  Poplar streets; split the cell by block group if the Map needs a finer layer.
- Outer districts such as `HA0` Wembley and `CR0` Croydon sit outside the old London postal districts but inside
  the GLA boundary; use the GLA map when adding them. [S3]

## 2. Cells (20)

| Id | Cell (outward postcode + place) | Nests in game area | Class tag | Characteristic | Confidence |
|----|----------------------------------|--------------------|-----------|----------------|------------|
| LON-01 | `N22` Wood Green / Alexandra Palace | Wood Green (Haringey) | middle | Outer north London district; Alexandra Palace and Wood Green town centre named in postcode lists. [S1, S2] | high |
| LON-02 | `N17` Tottenham | Tottenham (Haringey) | working | Outer north London district; Tottenham named in the N postcode list. [S1] | high |
| LON-03 | `N6` Highgate | Highgate (Haringey/Camden) | upper | Hilltop district around Highgate village; spans Haringey and Camden boroughs; postcode name Highgate. [S1] | high |
| LON-04 | `E8` Hackney / Dalston | Hackney (Hackney) | working | Inner east London district; GENUKI names Hackney and Dalston. [S2] | high |
| LON-05 | `E2` Bethnal Green / Shoreditch | Bethnal Green (Tower Hamlets/Hackney) | working | Inner east London district; GENUKI names Bethnal Green and Shoreditch. [S2] | high |
| LON-06 | `E1` Whitechapel / Stepney / Mile End | Stepney (Tower Hamlets) | working | Inner east London head district; GENUKI names Whitechapel, Stepney and Mile End. [S2] | high |
| LON-07 | `E14` Poplar / Isle of Dogs | Poplar (Tower Hamlets) | working | Inner east London district; GENUKI names Poplar, Millwall and Isle of Dogs. [S2] | high |
| LON-08 | `SE15` Peckham / Nunhead | Peckham (Southwark) | working | Inner south-east district; GENUKI names Peckham and Nunhead. [S2] | high |
| LON-09 | `SE17` Walworth / Elephant & Castle | Walworth (Southwark) | working | Inner south-east district; GENUKI names Walworth and Elephant & Castle. [S2] | high |
| LON-10 | `SE5` Camberwell | Camberwell (Southwark) | working | Inner south-east district; GENUKI names Camberwell. [S2] | high |
| LON-11 | `SE8` Deptford | Deptford (Lewisham) | working | Inner south-east district; GENUKI names Deptford. [S2] | high |
| LON-12 | `SE13` Lewisham / Hither Green | Lewisham (Lewisham) | middle | South-east district; GENUKI names Lewisham and Hither Green. [S2] | high |
| LON-13 | `SE6` Catford / Hither Green / Bellingham | Catford (Lewisham) | middle | South-east district; GENUKI names Catford, Hither Green and Bellingham. [S2] | high |
| LON-14 | `SE3` Blackheath / Westcombe Park / Kidbrooke | Blackheath (Lewisham/Greenwich) | upper | South-east district; GENUKI names Blackheath, Westcombe Park and Kidbrooke. [S2] | high |
| LON-15 | `SE21` Dulwich / West Dulwich | Dulwich (Southwark) | upper | South-east district; GENUKI names Dulwich and West Dulwich. [S2] | high |
| LON-16 | `SW2` Brixton | Brixton (Lambeth) | working | Inner south-west district; postcode name Brixton. [S1] | high |
| LON-17 | `SW11` Battersea | Battersea (Wandsworth) | working | Inner south-west head district; postcode name Battersea. [S1] | high |
| LON-18 | `SW3` Chelsea | Chelsea (Kensington and Chelsea) | upper | Inner west district; postcode name Chelsea. [S1] | high |
| LON-19 | `W8` Kensington | Kensington (Kensington and Chelsea) | upper | Inner west district; GENUKI names central Kensington. [S2] | high |
| LON-20 | `SW13` Barnes | Barnes (Richmond upon Thames) | upper | West/south-west district; postcode name Barnes. [S1] | high |

Additional districts that can be split into cells later: `N3` Finchley, `N12` North Finchley, `E17` Walthamstow,
`HA0` Wembley, `CR0` Croydon, `SE9` Eltham, `NW3` Hampstead, `SE22` East Dulwich, `SW16` Streatham. [S1, S2]

## 3. How packs should use this

1. Use the outward postcode as the stable cell id; store the place name and the game district separately.
2. Do not give all cells the same rent or class. C-PT-05 has 2024/25 ONS median rents by borough; cells inside the
   same borough (e.g. `SE15` Peckham and `SE21` Dulwich in Southwark) still differ sharply on the ground. Mark
   cell-level rent as `low` unless a district source backs it.
3. Do not name real crews on real postcodes as if they were historical organisations. Crew names, colours and
   alliances are invented; the postcode and place are real.
4. Keep class and ethnicity separate: the game's class tag is an editorial starting point; race is never a cell
   stat or a crew input.
5. Postcode districts cross borough boundaries (`N6` Highgate, `SE3` Blackheath). Store the borough or list of
   boroughs on the cell, not on the district alone.
6. For older eras, use the same cells but let ownership, deprivation and policing change by era. Do not assume a
   cell was always a drug market or always a gang cell.

## 4. Sources

| Id | Title | Publisher | URL | Exact quote / cell |
|----|-------|-----------|-----|--------------------|
| S1 | London postal district | Wikipedia | https://en.wikipedia.org/wiki/London_postcode_district | "List of London postal districts": N6 Highgate; N17 Tottenham; N22 Wood Green; E8 Hackney; E14 Poplar; SE3 Blackheath; SE15 Peckham; SE17 Walworth; SE21 Dulwich; SW2 Brixton; SW3 Chelsea; SW11 Battersea; SW13 Barnes; W8 Kensington. Relationship to London boundary: some districts are partly in boroughs. |
| S2 | London Postal Districts | GENUKI | https://www.genuki.org.uk/big/eng/LND/postaldistricts | "E1 Whitechapel, Stepney, Mile End"; "E2 Bethnal Green, Shoreditch"; "E8 Hackney, Dalston"; "E14 Poplar, Millwall (also covers Isle of Dogs)"; "SE3 Blackheath, Westcombe Park (also covers Kidbrooke)"; "SE5 Camberwell"; "SE6 Catford, Hither Green (also covers Bellingham)"; "SE8 Deptford"; "SE13 Lewisham (also covers Hither Green)"; "SE15 Peckham (also covers Nunhead)"; "SE17 Walworth (also covers Elephant & Castle)"; "SE21 Dulwich (includes West Dulwich)"; "W8 Kensington (central)". |
| S3 | Map 1: Postcode districts within Greater London Authority | Greater London Authority | https://www.london.gov.uk/sites/default/files/gla_postcode_map_a3_map1.pdf | Map title "POSTCODE DISTRICTS WITHIN GREATER LONDON AUTHORITY"; shows postcode district labels across the GLA boundary (N22, N17, SE15, SE3, SW3, W8, etc.). |
| S4 | Mapping of all UK postcode districts (FOI-2023-1689) | ONS | https://www.ons.gov.uk/aboutus/transparencyandgovernance/freedomofinformationfoi/mappingofallukpostcodedistricts | "The ONSPD provides up-to-date full postcode information... You can map from postcode to a range of variables e.g., Local Authorities, LSOAs, IMD etc." |
| S5 | London game data | LIFESPAN `src/data/london.ts` | repo file `src/data/london.ts` | `LONDON_NEIGHBOURHOODS` lists 30 neighbourhoods in working / middle / upper bands (e.g. working: Tottenham, Peckham, Hackney; middle: Wood Green, Catford, Lewisham; upper: Blackheath, Chelsea, Kensington, Barnes). |
