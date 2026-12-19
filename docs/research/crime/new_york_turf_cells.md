# New York City — turf cell geography (C-CR-02)

For `docs/CRIME_REDESIGN.md` §4 (turf cells below districts). This is research and geography, not a content pack.
All crews in the game are **fictional**; this file names real police precincts, real neighbourhoods and real
public boundaries only. No real gang, gang member, victim or living criminal is named.

Confidence: `high` = official NYPD/NYC geography or the repo's own data; `medium` = reference/secondary source;
`low` = editorial or inferred game mapping. Source ids point to §4.

## 1. Geography layer

- A **cell** is an NYPD precinct (or a sector inside it) plus the named blocks/neighbourhood it covers. New York
  City has 78 police precincts; the NYPD says each precinct is divided into sectors that "correspond, as much as
  possible, with the boundaries of actual established neighborhoods". [S1, high]
- The Department of City Planning publishes the official Police Precinct boundaries (clipped to shoreline) with a
  quarterly release; use the current GeoJSON/shapefile for cell geometry. [S2, high]
- Precincts are police commands, not perfect neighbourhood boundaries: one precinct can cover several neighbourhoods
  and one neighbourhood can straddle two precincts (e.g. East Harlem in the 23rd and 25th; Jackson Heights in the
  114th and 115th). Store the game district and the precinct separately. [S1, S14, S15, S16]
- Below the precinct, use the precinct's sectors or block groups as the fine turf cell for the Map's Turf & heat
  layer. Keep the real precinct number and the real place name; ownership by a crew is fictional and dynamic.
- `src/data/locations.ts` has 24 game neighbourhoods in three editorial class bands (working / middle / upper).
  Treat those bands as the game's starting class tag, not as a census fact about every block. [S3, high]

## 2. Cells (20)

| Id | Cell (precinct + place) | Nests in game area | Class tag | Characteristic | Confidence |
|----|--------------------------|--------------------|-----------|----------------|------------|
| NYC-01 | `1st Precinct` — Tribeca / Wall Street / SoHo | Tribeca (Manhattan) | upper | "The precinct is home to the World Trade Center, SOHO, Tribeca, and Wall Street." [S4] | high |
| NYC-02 | `7th Precinct` — Lower East Side | Lower East Side (Manhattan) | working | "The 7th Precinct serves Manhattan's Lower East Side... only .62 square miles." [S5] | high |
| NYC-03 | `17th Precinct` — Sutton Area / Kipps Bay / Turtle Bay / Murray Hill | Sutton Place (Manhattan) | upper | "Some of the neighborhoods it covers are Sutton Area, Beekman Place, Kipps Bay, Turtle Bay, Murray Hill, and the Rose Hill Community." [S6] | high |
| NYC-04 | `19th Precinct` — Upper East Side (incl. Carnegie Hill) | Upper East Side / Carnegie Hill (Manhattan) | upper | "The 19th Precinct command serves the Upper East Side of Manhattan... one of the most densely populated residential areas in Manhattan." [S7] | high |
| NYC-05 | `20th Precinct` — Upper West Side | Upper West Side (Manhattan) | upper | "The 20th Precinct serves the Upper West Side of Manhattan... Lincoln Center... American Museum of Natural History." [S8] | high |
| NYC-06 | `23rd Precinct` — East Harlem / El Barrio (south) | East Harlem (Manhattan) | working | "The 23rd Precinct serves East Harlem, or El Barrio, north of East 96th Street... primarily a residential area, with some small commercial districts." [S9] | high |
| NYC-07 | `34th Precinct` — Washington Heights / Inwood | Washington Heights (Manhattan) | middle | "The 34th Precinct serves the communities of Washington Heights and Inwood, north of West 179th Street... 500 acres of parkland." [S10] | high |
| NYC-08 | `40th Precinct` — Port Morris / Mott Haven / Melrose | South Bronx (Bronx) | working | "The 40th Precinct is the southernmost precinct in the borough of the Bronx. The precinct serves Port Morris, Mott Haven, and Melrose." [S11] | high |
| NYC-09 | `41st Precinct` — Hunts Point / Longwood | South Bronx (Bronx) | working | "The 41st Precinct serves Hunts Point and Longwood." Main shopping area Southern Blvd. [S12] | high |
| NYC-10 | `50th Precinct` — Riverdale / Fieldston / Kingsbridge / Marble Hill / Spuyten Duyvil | Riverdale (Bronx) | upper | "The 50th Precinct serves a northwestern region in the Bronx... home to Riverdale, Fieldston, Kingsbridge, Marble Hill, and Spuyten Duyvil." [S13] | high |
| NYC-11 | `68th Precinct` — Bay Ridge / Dyker Heights | Bay Ridge (Brooklyn) | middle | "The 68th Precinct serves a southwestern portion of Brooklyn, and includes Bay Ridge and Dyker Heights." [S14] | high |
| NYC-12 | `72nd Precinct` — Sunset Park / Windsor Terrace | Sunset Park (Brooklyn) | working | "The 72nd Precinct serves a northwestern portion of Brooklyn that includes Sunset Park and Windsor Terrace." [S15] | high |
| NYC-13 | `73rd Precinct` — Brownsville / Ocean Hill | Brownsville (Brooklyn) | working | "The 73rd Precinct serves a northeastern area of Brooklyn containing Brownsville and Ocean Hill." [S16] | high |
| NYC-14 | `76th Precinct` — Red Hook / Carroll Gardens / Cobble Hill / Gowanus | Red Hook / Cobble Hill (Brooklyn) | working / upper | "includes the neighborhoods of Carroll Gardens, Red Hook, Cobble Hill, parts of Gowanus, and the Columbia Street Waterfront District." [S17] | high |
| NYC-15 | `77th Precinct` — Crown Heights (north) / Prospect Heights | Crown Heights (Brooklyn) | working | "The 77th Precinct serves the northern portion of the Crown Heights section of Brooklyn. The precinct is also home to a portion of Prospect Heights." [S18] | high |
| NYC-16 | `79th Precinct` — Bedford-Stuyvesant (north) | Bedford-Stuyvesant (Brooklyn) | working | "The 79th Precinct serves a northern portion of Brooklyn that includes Bedford Stuyvesant and features Herbert Von King Park." [S19] | high |
| NYC-17 | `84th Precinct` — Brooklyn Heights / Boerum Hill / Vinegar Hill | Brooklyn Heights (Brooklyn) | upper | "The 84th Precinct serves a northwestern section of Brooklyn. The precinct is home to Brooklyn Heights, Boerum Hill, and Vinegar Hill." [S20] | high |
| NYC-18 | `109th Precinct` — Downtown Flushing / East Flushing / Queensboro Hill / College Point / Whitestone | Flushing (Queens) | middle | "including Downtown Flushing, East Flushing, Queensboro Hill, College Point, Malba, Whitestone, Beechhurst, and Bay Terrace." [S21] | high |
| NYC-19 | `112th Precinct` — Forest Hills / Rego Park | Forest Hills / Rego Park (Queens) | middle | "The 112th Precinct serves a centrally located portion of Queens, housing Forest Hills and Rego Park." [S22] | high |
| NYC-20 | `114th Precinct` — Astoria / Long Island City / Woodside / Jackson Heights | Astoria / Jackson Heights (Queens) | middle | "The 114th Precinct is located in the northwestern portion of Queens, and covers Astoria, Long Island City, Woodside, and Jackson Heights." [S23] | high |

Neighbouring cells to add when the map expands:
- `25th Precinct` — northern East Harlem; "encompasses the northern portion of East Harlem". [S24]
- `42nd Precinct` — Morrisania / Claremont / Crotona Park East; "known as the Morrisania section of the Bronx". [S25]
- `115th Precinct` — Jackson Heights / East Elmhurst / North Corona (also LaGuardia Airport). [S26]
- `78th Precinct` — Park Slope / Prospect Park (listed in NYCLU precinct-neighbourhood table). [S27, medium]
- `28th Precinct` — central Harlem (Apollo Theater, Studio Museum). [S28]
- `32nd Precinct` — northeastern Harlem, six public-housing complexes and 11 private developments. [S29]

## 3. How packs should use this

1. Use the precinct number as the stable cell id; store the real neighbourhood names separately. Sectors or block
   groups can be child cells for a finer Map layer.
2. Use precinct boundaries from NYC DCP, not hand-drawn lines. Do not assume a precinct equals one game district:
   the 76th covers both Red Hook and Cobble Hill, and the 114th covers both Astoria and Jackson Heights.
3. Do not invent a real gang for a real precinct. Crews and firms are fictional; the real history is in the
   neighbourhood (see C-CR-01) and the real law/policing in C-CR-03.
4. Do not use race as a cell stat. Use housing, rent, deprivation, policing and youth services; specific prejudice
   appears only through NPCs and events.
5. Use C-PT-05 borough rent anchors for 2020s values, and mark neighbourhood-level rents `low` unless a district
   source backs them. Do not give all Brooklyn cells one rent.
6. For older eras, the precinct numbers are modern administrative geography; use the same place cells but keep
   historical policing eras (e.g. stop-and-frisk, Rockefeller laws) in the scenario layer. [C-CR-01 / C-CR-03]

## 4. Sources

| Id | Title | Publisher | URL | Exact quote / cell |
|----|-------|-----------|-----|--------------------|
| S1 | Find Your Precinct and Sector | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/find-your-precinct.page | "New York City is divided into 78 police precincts, and each precinct is divided into sectors that correspond, as much as possible, with the boundaries of actual established neighborhoods." |
| S2 | Police Precincts | NYC Department of City Planning | https://www.nyc.gov/content/planning/pages/resources/datasets/police-precincts | "Police Precinct boundaries for NYC (without Water Area)"; GeoJSON REST link `NYC_Police_Precincts`; latest release 26D, November 2026. |
| S3 | New York game data | LIFESPAN `src/data/locations.ts` | repo file `src/data/locations.ts` | `NEW_YORK_NEIGHBOURHOODS` lists 24 neighbourhoods in working / middle / upper bands. |
| S4 | 1st Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/1st-precinct.page | "The precinct is home to the World Trade Center, SOHO, Tribeca, and Wall Street." |
| S5 | 7th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/7th-precinct.page | "The 7th Precinct serves Manhattan's Lower East Side... .62 square miles." |
| S6 | 17th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/17th-precinct.page | "Some of the neighborhoods it covers are Sutton Area, Beekman Place, Kipps Bay, Turtle Bay, Murray Hill, and the Rose Hill Community." |
| S7 | 19th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/19th-precinct.page | "The 19th Precinct command serves the Upper East Side of Manhattan... one of the most densely populated residential areas in Manhattan." |
| S8 | 20th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/20th-precinct.page | "The 20th Precinct serves the Upper West Side of Manhattan." |
| S9 | 23rd Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/23rd-precinct.page | "The 23rd Precinct serves East Harlem, or El Barrio, north of East 96th Street. The Precinct is primarily a residential area, with some small commercial districts." |
| S10 | 34th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/34th-precinct.page | "The 34th Precinct serves the communities of Washington Heights and Inwood, north of West 179th Street... 500 acres of parkland." |
| S11 | 40th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/40th-precinct.page | "The 40th Precinct is the southernmost precinct in the borough of the Bronx. The precinct serves Port Morris, Mott Haven, and Melrose." |
| S12 | 41st Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/41st-precinct.page | "The 41st Precinct serves Hunts Point and Longwood." |
| S13 | 50th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/50th-precinct.page | "The 50th Precinct serves a northwestern region in the Bronx. The precinct is home to Riverdale, Fieldston, Kingsbridge, Marble Hill, and Spuyten Duyvil." |
| S14 | 68th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/68th-precinct.page | "The 68th Precinct serves a southwestern portion of Brooklyn, and includes Bay Ridge and Dyker Heights." |
| S15 | 72nd Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/72nd-precinct.page | "The 72nd Precinct serves a northwestern portion of Brooklyn that includes Sunset Park and Windsor Terrace." |
| S16 | 73rd Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/73rd-precinct.page | "The 73rd Precinct serves a northeastern area of Brooklyn containing Brownsville and Ocean Hill." |
| S17 | 76th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/76th-precinct.page | "includes the neighborhoods of Carroll Gardens, Red Hook, Cobble Hill, parts of Gowanus, and the Columbia Street Waterfront District." |
| S18 | 77th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/77th-precinct.page | "The 77th Precinct serves the northern portion of the Crown Heights section of Brooklyn. The precinct is also home to a portion of Prospect Heights." |
| S19 | 79th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/79th-precinct.page | "The 79th Precinct serves a northern portion of Brooklyn that includes Bedford Stuyvesant and features Herbert Von King Park." |
| S20 | 84th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/84th-precinct.page | "The 84th Precinct serves a northwestern section of Brooklyn. The precinct is home to Brooklyn Heights, Boerum Hill, and Vinegar Hill." |
| S21 | 109th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/109th-precinct.page | "The 109th Precinct serves a north east portion of Queens, including Downtown Flushing, East Flushing, Queensboro Hill, College Point, Malba, Whitestone, Beechhurst, and Bay Terrace." |
| S22 | 112th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/112th-precinct.page | "The 112th Precinct serves a centrally located portion of Queens, housing Forest Hills and Rego Park." |
| S23 | 114th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/114th-precinct.page | "The 114th Precinct is located in the northwestern portion of Queens, and covers Astoria, Long Island City, Woodside, and Jackson Heights." |
| S24 | 25th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/25th-precinct.page | "The 25th Precinct encompasses the northern portion of East Harlem... Marcus Garvey Park, Harlem Art Park, and the 125th Street Metro-North Station." |
| S25 | 42nd Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/42nd-precinct.page | "known as the Morrisania section of the Bronx. The precinct contains Claremont, Crotona Park East, and Crotona Park." |
| S26 | 115th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/115th-precinct.page | "The 115th Precinct serves a northern portion of Queens, encompassing Jackson Heights, East Elmhurst, and North Corona... LaGuardia Airport." |
| S27 | Stop-and-Frisk 2011 | NYCLU | https://assets.nyclu.org/publications/NYCLU_2011_Stop-and-Frisk_Report.pdf | Precinct-neighbourhood table: "78 Park Slope, Prospect Park"; "73 Brownsville, Ocean Hill"; "75 East New York, Starret City"; "23 East Harlem (south)"; "25 East Harlem (north)"; "40 Mott Haven, Melrose"; "84 Brooklyn Hts, DUMBO, Boerum Hill". |
| S28 | 28th Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/28th-precinct.page | "The 28th Precinct serves the central portion of Harlem... Apollo Theater... Studio Museum in Harlem." |
| S29 | 32nd Precinct | NYPD | https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/32nd-precinct.page | "The 32nd Precinct serves the northeastern portion of Harlem. There are six public housing complexes and 11 private housing developments." |
