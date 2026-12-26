# Country money foundation research

This note documents conversion facts used by the integer-money groundwork. It is not a country depth checklist, and it does not make any of the planned countries playable. France, Japan, China, Canada, Australia, Italy, Spain, Brazil, India and Nigeria still need their own complete sourced packs.

## Facts used in code

| Fact | Confidence | Source |
| --- | --- | --- |
| The new French franc began on 1 January 1960. | High | Banque de France, *Bulletin de la Banque de France n° 70*, October 1999, [PDF](https://publications.banque-france.fr/sites/default/files/medias/documents/bulletin-de-la-banque-de-france_70_1999-10.pdf#page=47). |
| France, Italy and Spain adopted fixed euro conversion rates of FRF 6.55957, ITL 1,936.27 and ESP 166.386 to €1, set for effect from 1 January 1999; notes and coins arrived in 2002. | High | European Central Bank, *Determination of the euro conversion rates*, 31 December 1998, [official release](https://www.ecb.europa.eu/press/pr/date/1998/html/pr981231_2.sv.html). |
| Australia changed to decimal dollars on 14 February 1966; A$1 equalled ten shillings and was divided into 100 cents. | High | Reserve Bank of Australia, *A New Currency*, [museum history](https://museum.rba.gov.au/exhibitions/the-decimal-revolution/a-new-currency/); RBA, *Annual Report – 1966*, [report](https://www.rba.gov.au/publications/annual-reports/rba/1966/introduction.html). |
| Nigeria changed from pounds, shillings and pence to naira and kobo on 1 January 1973; one naira equalled ten shillings, so two naira equalled one Nigerian pound. | High | Central Bank of Nigeria, *1973 Currency Issue*, [official history](https://www.cbn.gov.ng/Currency/OldNotes/1973.html). |
| Brazil's postwar currency standards and redenominations, including the 1964 end of centavos, 1967 cruzeiro novo, 1984 end of centavos, 1986 cruzado, 1989 cruzado novo, 1990 cruzeiro, 1993 cruzeiro real and 1994 real at CR$2,750 per R$1. | High | Banco Central do Brasil, *Síntese dos Padrões Monetários Brasileiros*, [official currency table (PDF)](https://www.bcb.gov.br/content/acessoinformacao/museudocs/pub/SintesePadroesMonetariosBrasileiros.pdf). |

## Limits

The source-backed eras above are represented as integer units in `src/engine/money.ts` and validated by the money-unit schema. The BRL conversion scale preserves whole minor units across all listed redenominations. The remaining countries' 1945-era currency details, later naming changes, and cash coin schedules still need research before any economy data is authored. No CPI, wage, rent, tax, bank-rate or exchange-rate points are supplied by this foundation.
