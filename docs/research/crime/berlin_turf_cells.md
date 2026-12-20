# Berlin — turf cell geography (C-CR-02)

For `docs/CRIME_REDESIGN.md` §4 (turf cells below districts). This is research and geography, not a content pack.
All crews in the game are **fictional**; this file names real Bezirke, Ortsteile, Kieze and public geography only.
No real clan, gang, member, victim or living criminal is named.

Confidence: `high` = official Berlin.de / repo data; `medium` = reference source or editorial mapping; `low` =
inferred game note. Source ids point to §4.

## 1. Geography layer

- Berlin has 12 Bezirke (boroughs) divided into 97 Ortsteile (localities). Ortsteile are the stable official cells
  below the game district; Kieze are smaller, informal quarters inside an Ortsteil and are useful as fine cells or
  as local names in events. [S17, high; S1, high]
- Modern Bezirk boundaries date from the 2001 administrative reform; Steglitz-Zehlendorf, for example, was formed
  on 1 January 2001 from the former Steglitz and Zehlendorf boroughs, and Schlachtensee became its own Ortsteil in
  2020. Check historical names for pre-2001 West Berlin scenes. [S16, high]
- The game currently has 26 West Berlin localities in `src/data/berlin.ts`; Prenzlauer Berg and Friedrichshain are
  East Berlin localities unlocked from 1990. Use the modern Ortsteil/Kiez as the cell and store the game
  neighbourhood separately. [S18, high]
- Kieze are not statutory boundaries. Berlin.de describes Kieze and Ortsteile side by side; use their names for
  flavour and local identity, but keep the official Ortsteil/Bezirk as the parent for data joins. [S1, high]
- Cell ownership is fictional and dynamic. Real place history (e.g. 1970s–80s squat scene in SO 36) belongs in the
  era/history layer; do not turn a real Kiez into a real clan or gang.

## 2. Cells (20)

| Id | Cell (Ortsteil / Kiez) | Bezirk | Nests in game area | Class tag | Characteristic | Confidence |
|----|------------------------|--------|--------------------|-----------|----------------|------------|
| BER-01 | Wedding (Ortsteil) | Mitte | Wedding | working | "ehemaligen Arbeiterbezirk"; "Arbeiter von einst neben Einwanderern und Studenten in recht günstigen Altbauten". [S3] | high |
| BER-02 | Gesundbrunnen (Ortsteil) | Mitte | Gesundbrunnen | working | "kulturelle Vielfalt, gute Einkaufsmöglichkeiten und vergleichsweise günstige Mieten"; near Prenzlauer Berg; Berlin Wall memorial at southern edge. [S4] | high |
| BER-03 | Moabit (Ortsteil) | Mitte | Moabit | working | Working-class tenement locality per game data; part of modern Mitte. [S18; S17] | medium |
| BER-04 | Kreuzberg — SO 36 / Wrangelkiez | Friedrichshain-Kreuzberg | Kreuzberg | working | "In den 1970ern und 1980ern befand sich hier das Zentrum der Alternativbewegung und Hausbesetzerszene." Wrangelkiez: Gründerzeit blocks, green courtyards, "wandelt sich zum Szeneviertel". [S6; S7] | high |
| BER-05 | Kreuzberg — Graefekiez / Bergmannkiez | Friedrichshain-Kreuzberg | Kreuzberg | working | Graefekiez: "Schmucke Altbauten, viel Grün, Restaurants... beliebtes Wohn- und Ausgehviertel"; families, creatives, middle class, tourists. [S8] | high |
| BER-06 | Friedrichshain — Boxhagener Kiez / Samariterviertel | Friedrichshain-Kreuzberg | Friedrichshain (from 1990) | working | "ehemalige DDR-Arbeiter- und Industrieviertel hat sich nach und nach zum Szene-Stadtteil entwickelt"; Berlin.de lists Boxhagener Kiez and Samariterviertel. [S2; S1] | high |
| BER-07 | Prenzlauer Berg — Kollwitzkiez / Helmholtzplatz | Pankow | Prenzlauer Berg (from 1990) | working | "hat sich nach der Wende erst zum Szenebezirk und dann zum gutsituierten Familienbezirk gewandelt"; Kollwitz- and Helmholtzplatz are the best-known areas. [S9] | high |
| BER-08 | Neukölln — Reuterkiez / Kreuzkölln | Neukölln | Neukölln / Rixdorf | working | "Das Gründerzeitquartier ist arm und reich, hip und rau zugleich"; "sehr, sehr hip", heavy newcomer/Expat influx. [S11] | high |
| BER-09 | Neukölln — Schillerkiez | Neukölln | Neukölln / Rixdorf | working | "Gründerzeitviertel, das als ruhig gilt und sehr gefragt ist"; Altbau flats, cafés, next to Tempelhofer Feld. [S12] | high |
| BER-10 | Schöneberg (Ortsteil) | Tempelhof-Schöneberg | Schöneberg | middle | "Der Ortsteil ist ja nach Kiez belebt oder ruhig, spießig oder alternativ, günstig oder teuer." [S13] | high |
| BER-11 | Friedenau (Ortsteil) | Tempelhof-Schöneberg | Friedenau | middle | Residential locality in Tempelhof-Schöneberg; use game class tag, low-confidence local detail. [S18; S17] | low |
| BER-12 | Tempelhof (Ortsteil) | Tempelhof-Schöneberg | Tempelhof / Mariendorf | middle | "angenehm bürgerlich und ruhig"; former airport Tempelhof defines the area. [S2] | high |
| BER-13 | Steglitz (Ortsteil) | Steglitz-Zehlendorf | Steglitz | middle | "Im bürgerlichen Steglitz wohnt man ruhig, im Grünen, mit etwas Kultur und ausreichenden Einkaufsmöglichkeiten." [S2] | high |
| BER-14 | Lichterfelde (Ortsteil) | Steglitz-Zehlendorf | Lichterfelde | middle | One of the eight Ortsteile of Steglitz-Zehlendorf; use game class tag, local detail low. [S16; S18] | low |
| BER-15 | Zehlendorf / Dahlem (Ortsteile) | Steglitz-Zehlendorf | Zehlendorf / Dahlem | upper | "In Zehlendorf erwartet einen höchste Lebensqualität. Fast 50 Prozent des Stadtteils bestehen aus Wald- und Wasserfläche." Dahlem is a separate Ortsteil of the same Bezirk. [S2; S16] | high |
| BER-16 | Wannsee (Ortsteil) | Steglitz-Zehlendorf | Wannsee | upper | Ortsteil of Steglitz-Zehlendorf; villa/waterfront locality per game data. [S16; S18] | medium |
| BER-17 | Charlottenburg (Ortsteil) | Charlottenburg-Wilmersdorf | Charlottenburg | upper | "Königliche Residenzstadt, reicher Vorort, Vorzeigestück – 300 Jahre Geschichte." [S2] | high |
| BER-18 | Wilmersdorf / Grunewald (Ortsteile) | Charlottenburg-Wilmersdorf | Wilmersdorf / Grunewald | upper | "Wilmersdorf ist wohl einer der grünsten Stadtteile Berlins – der Berliner Forst Grunewald bedeckt fast die Hälfte der Gesamtfläche." [S2] | high |
| BER-19 | Spandau / Siemensstadt (Ortsteile) | Spandau | Spandau / Siemensstadt | middle / working | "Spandau ist durch die Havel vom Rest Berlins getrennt... eigenes Stadtgefühl"; Siemensstadt is the Siemens works' district per game data. [S2; S18] | medium |
| BER-20 | Reinickendorf — Frohnau / Märkisches Viertel | Reinickendorf | Reinickendorf / Frohnau / Märkisches Viertel | mixed (upper / middle / working) | "von der Stadtvilla in Frohnau bis zur Hochhaussiedlung Märkisches Viertel ist alles dabei"; Reinickendorf also includes Tegeler Forst and the old Tegel airport. [S14] | high |

Additional Kieze/Ortsteile to add later: Soldiner Kiez and Sprengelkiez (Wedding), Moabit's Stephankiez, Boxhagener
Kiez and Samariterviertel (Friedrichshain), Akazienkiez (Schöneberg), Kollwitzkiez (Prenzlauer Berg), Bergmannkiez
and Graefekiez (Kreuzberg), Schillerkiez/Reuterkiez (Neukölln). [S1; S11; S12]

## 3. How packs should use this

1. Use the Ortsteil code or name as the stable cell id; store the Bezirk and the game neighbourhood as parent
   fields. Add a Kiez name only as a display/local label.
2. Keep West/East history explicit: Prenzlauer Berg and Friedrichshain are East Berlin before 1990; Wedding, Moabit,
   Kreuzberg, Neukölln, Schöneberg, Charlottenburg, Steglitz and Reinickendorf are West Berlin localities. The game's
   `BERLIN_NEIGHBOURHOODS_FROM` already gates the two East localities to 1990. [S18]
3. Berlin rents are split: the 2024 Mietspiegel median (€7.21/m²) and BBU existing rents are far below IBB asking
   rents (€15.74/m² citywide; €19.91 Mitte; €11.38 Marzahn-Hellersdorf). Keep contract rent vs asking rent separate
   (see C-PT-05 §4.3). [C-PT-05]
4. Do not map one class tag to a whole Bezirk. Reinickendorf contains Frohnau villas, middle Reinickendorf and the
   Märkisches Viertel high-rise estate; Steglitz-Zehlendorf contains both bürgerlich Steglitz and upper Zehlendorf/
   Dahlem/Wannsee.
5. Do not name real clans or gangs. The real history of Kreuzberg/Neukölln/Wedding is enough; crews are invented.
6. Kieze change fast (SO 36 squats 1970s–80s → scene/multicultural centre; Prenzlauer Berg after the Wende →
   family/tourist district; Reuterkiez newcomer influx). Put these shifts in era modifiers, not in a fixed cell tag.

## 4. Sources

| Id | Title | Publisher | URL | Exact quote / cell |
|----|-------|-----------|-----|--------------------|
| S1 | Berliner Ortsteile, Ortslagen und Kieze (A–Z) | Berlin.de | https://www.berlin.de/special/stadtteile/ortsteile-a-z/ | Lists Ortsteile and Kieze including SO 36, Wrangelkiez, Graefekiez, Boxhagener Kiez, Samariterviertel, Reuterkiez, Schillerkiez, Akazienkiez, Sprengelkiez, Soldiner Kiez, Gesundbrunnen, Gropiusstadt, Wilhelmstadt, Wittenau. |
| S2 | Stadtteile — Übersicht nach Bezirken | Berlin.de | https://www.berlin.de/special/stadtteile/uebersicht-nach-bezirken | Wedding "klassischer Arbeiterbezirk mit Mietskasernen"; Friedrichshain "ehemalige DDR-Arbeiter- und Industrieviertel... Szene-Stadtteil"; Charlottenburg "Königliche Residenzstadt, reicher Vorort, Vorzeigestück"; Spandau "durch die Havel vom Rest Berlins getrennt"; Steglitz "bürgerlichen Steglitz"; Zehlendorf "höchste Lebensqualität. Fast 50 Prozent... Wald- und Wasserfläche"; Tempelhof "angenehm bürgerlich und ruhig"; Schöneberg "belebt oder ruhig, spießig oder alternativ, günstig oder teuer"; Wilmersdorf "grünsten Stadtteile Berlins – der Berliner Forst Grunewald..."; Reinickendorf "von der Stadtvilla in Frohnau bis zur Hochhaussiedlung Märkisches Viertel". |
| S3 | Wedding | Berlin.de | https://www.berlin.de/special/stadtteile/wedding/ | "ehemaligen Arbeiterbezirk"; "Im ehemals 'Roten Wedding' leben heute die Arbeiter von einst neben Einwanderern und Studenten in recht günstigen Altbauten." |
| S4 | Gesundbrunnen | Berlin.de | https://www.berlin.de/special/stadtteile/wedding/921254-5170851-gesundbrunnen.html | "Gesundbrunnen verbindet kulturelle Vielfalt, gute Einkaufsmöglichkeiten und vergleichsweise günstige Mieten. Ein weiterer Vorteil ist die Nähe zu Prenzlauer Berg." Mentions Mauergedenkstätte at southern edge of Brunnenviertel. |
| S5 | Kreuzberg | Berlin.de | https://www.berlin.de/special/stadtteile/kreuzberg/ | "Im geteilten Berlin hatte Kreuzberg eine Randlage, jetzt liegt es mittendrin"; "einer der multikulturellsten Stadtteile Berlins. Über 180 Nationalitäten". |
| S6 | SO 36 | Berlin.de | https://www.berlin.de/special/stadtteile/kreuzberg/881811-5170818-so-36.html | "Der Südosten Kreuzbergs war vor dem Mauerfall von drei Seiten von der deutsch-deutschen Grenze umschlossen. In den 1970ern und 1980ern befand sich hier das Zentrum der Alternativbewegung und Hausbesetzerszene." |
| S7 | Wrangelkiez | Berlin.de | https://www.berlin.de/special/stadtteile/kieze/7448763-7429665-wrangelkiez.html | "Gründerzeitbauten, grüne Hinterhöfe und kleine Läden... immer mehr Bars und Szenekneipen"; "Der Wrangelkiez wandelt sich zum Szeneviertel." |
| S8 | Graefekiez | Berlin.de | https://www.berlin.de/special/stadtteile/kieze/7429782-7429665-graefekiez.html | "Schmucke Altbauten, viel Grün, Restaurants mit internationaler Küche und Draußenplätzen: Der Kreuzberger Graefekiez ist ein beliebtes Wohn- und Ausgehviertel." |
| S9 | Prenzlauer Berg | Berlin.de | https://www.berlin.de/special/stadtteile/prenzlauer-berg/ | "hat sich nach der Wende erst zum Szenebezirk und dann zum gutsituierten Familienbezirk gewandelt... Besonders beliebt sind die Gegenden um den Kollwitz- und Helmholtzplatz." |
| S10 | Neukölln | Berlin.de | https://www.berlin.de/special/stadtteile/neukoelln/ | "Der Kiez hat sich zum Szeneviertel gewandelt - ständig kommen neue Cafés, Läden und Galerien hinzu, außerdem neue Bewohner aus Mitte, Kreuzberg und Prenzlauer Berg." |
| S11 | Reuterkiez | Berlin.de | https://www.berlin.de/special/stadtteile/kieze/7603242-7429665-reuterkiez.html | "Der Reuterkiez... liegt im Norden von Neukölln. Das Gründerzeitquartier ist arm und reich, hip und rau zugleich... sehr, sehr hip... Sehnsuchtsort... Expats..." |
| S12 | Schillerkiez | Berlin.de | https://www.berlin.de/special/stadtteile/kieze/7786263-7429665-schillerkiez.html | "Der Schillerkiez ist ein Gründerzeitviertel, das als ruhig gilt und sehr gefragt ist... schönen Altbauwohnungen und der gastronomischen Vielfalt." |
| S13 | Schöneberg | Berlin.de | https://www.berlin.de/special/stadtteile/schoeneberg/ | "Der Ortsteil ist ja nach Kiez belebt oder ruhig, spießig oder alternativ, günstig oder teuer." |
| S14 | Reinickendorf | Berlin.de | https://www.berlin.de/special/stadtteile/reinickendorf/ | "von vollkommener Ruhe im Tegeler Forst... ehemaligen Flughafen Tegel, von der Stadtvilla in Frohnau bis zur Hochhaussiedlung Märkisches Viertel ist alles dabei." |
| S15 | Pankow | Berlin.de | https://www.berlin.de/special/stadtteile/pankow/ | "Beliebt bei Intellektuellen und Prominenz war Pankow schon zu DDR-Zeiten... Stilvolle Häuser und viel Grün"; "In nächster Nähe zum lebendigen Prenzlauer Berg... gehobenen Wohnlagen". |
| S16 | Die Ortsteile von Steglitz-Zehlendorf | Bezirksamt Steglitz-Zehlendorf | https://berlin.de/ba-steglitz-zehlendorf/ueber-den-bezirk/ortsteile | "Mit der am 01.01.2001 vollzogenen Fusion der Bezirke Steglitz und Zehlendorf... sieben Ortsteile... Mit Bekanntmachung... am 11.12.2020... Schlachtensee... Damit besteht der Bezirk nun aus acht Ortsteilen." Lists Dahlem, Lichterfelde, Steglitz, Wannsee, Zehlendorf. |
| S17 | Verwaltungsgliederung Berlins | Wikipedia (de) | http://de.wikipedia.org/wiki/Liste_der_Bezirke_und_Ortsteile_Berlins | "Die zwölf Berliner Bezirke mit ihren 97 Ortsteilen"; table lists Ortsteil, Bezirk, area, population (e.g. Mitte, Moabit, Wedding, Gesundbrunnen in Bezirk Mitte). |
| S18 | Berlin game data | LIFESPAN `src/data/berlin.ts` | repo file `src/data/berlin.ts` | `BERLIN_NEIGHBOURHOODS` lists 26 West Berlin localities in working / middle / upper bands; `BERLIN_NEIGHBOURHOODS_FROM` gates Prenzlauer Berg and Friedrichshain to 1990; file comments give class descriptions and gentrification notes. |
