# Germany (Berlin) justice pack extensions — research brief (C-CR-03)

For `docs/CRIME_REDESIGN.md` §7. This feeds `content/justice/de_justice_system.json` after X-CR-01 adds the new
fields. It is research, not a pack. All crews/clans in the game are **fictional**; this file names only real laws,
courts and public institutions. It names **no real clan, family, member or victim**.

Conventions:
- `rule` is the nearest existing `pack.justice.schema.json` enum value (`custody_safeguards`, `sentencing`,
  `capital_punishment`, `record_spending`, `rehabilitation`, `mandatory_minimum`, `repeat_offender`,
  `record_sealing`, `employment_screening`). X-CR-01 will add the real Jugendstrafrecht fields.
- `effects` values are **game-tuning suggestions**, not historical statistics. They mirror the existing fields:
  `warningAndCounselBp`, `sentencingSeverityBp`, `mandatoryMinimumMonths`, `recordSpentAfterMonths`,
  `recordSealingAvailable`, `employmentBarrierBp`, `rehabilitationAccessBp`.
- `jurisdiction`: existing schema allows only `national` for Germany (no Berlin value). Use `national` with a
  note; if X-CR-01 adds `berlin`, split Berlin-specific entries then.
- Confidence: `high` = official/primary source opened; `medium` = official source for the rule, effect/start
  date needs a pack judgement; `low` = model inference.

## Suggested entries

| Suggested id | Jurisdiction | From–to | Rule (nearest existing enum) | What the rule says | Suggested effects (game tuning) | Conf. | Sources |
|---|---|---|---|---|---|---|---|
| `de_stgb_19_no_culpability_under14` | national | 1953– | `custody_safeguards` | StGB §19: a person who is not yet 14 at the time of the act is not culpable. No criminal responsibility below 14; child welfare/youth office routes apply instead. | `warningAndCounselBp: 9000`; `employmentBarrierBp: 0`; never generate a criminal conviction under 14. | high | S1 |
| `de_jgg_age_scope_1953` | national | 1953– | `custody_safeguards` | Jugendgerichtsgesetz (JGG), Ausfertigungsdatum 4 Aug 1953: applies to juveniles and young adults. Juvenile = 14 to under 18 at the time of the act; Heranwachsender = 18 to under 21. If doubt whether the accused was 18 at the act, juvenile procedural rules apply. | `warningAndCounselBp: 8500`; `sentencingSeverityBp: 8500` (youth framework); `employmentBarrierBp: 5000`. | high (rule) / medium (1953 start) | S2, S3 |
| `de_jgg_diversion_45` | national | 1953– | `rehabilitation` | JGG §45: prosecutor may drop proceedings without a judge where §153 StPO conditions apply; must drop if an educational measure has been carried out or started and no judicial participation/prosecution is needed; may propose a warning, instructions or conditions to the youth judge where the accused admits the act; if complied with, prosecution is dropped. | `sentencingSeverityBp: 6500`; `rehabilitationAccessBp: 7500`; `recordSpentAfterMonths: 0`; `employmentBarrierBp: 500`. | high | S4 |
| `de_jgg_educational_measures_9` | national | 1953– | `rehabilitation` | JGG §9 Erziehungsmaßregeln: (1) instructions (Weisungen), (2) order to use help with upbringing under §12. Educational measures take priority over punishment where sufficient. | `sentencingSeverityBp: 4500`; `rehabilitationAccessBp: 8000`; `employmentBarrierBp: 1000`. | high | S5 |
| `de_jgg_zuchtmittel_13` | national | 1953– | `sentencing` | JGG §13 Zuchtmittel: warning, conditions (Auflagen), Jugendarrest; imposed where a youth sentence is not required but the youth must be made to face the wrong; Zuchtmittel do not have the legal effects of a criminal penalty. | `sentencingSeverityBp: 7500`; `rehabilitationAccessBp: 6000`; `employmentBarrierBp: 2000`. | high | S6 |
| `de_jgg_jugendarrest_16` | national | 1953– | `sentencing` | JGG §16 Jugendarrest: Freizeitarrest (1–2 weekends), Kurzarrest (short arrest; 2 days = one weekend), Dauerarrest 1–4 weeks. | `sentencingSeverityBp: 9000`; `mandatoryMinimumMonths: 0`; note actual duration 1–4 weeks; `employmentBarrierBp: 3000`; `rehabilitationAccessBp: 5000`. | high | S7 |
| `de_jgg_jugendstrafe_17` | national | 1953– | `sentencing` | JGG §17 Jugendstrafe: deprivation of liberty in a youth facility; imposed where educational measures/Zuchtmittel are insufficient due to harmful tendencies shown in the act, or where punishment is required by the seriousness of guilt. | `sentencingSeverityBp: 14000`; `rehabilitationAccessBp: 2500`; `employmentBarrierBp: 7500`. | high | S8 |
| `de_jgg_suspension_21` | national | 1953– | `rehabilitation` | JGG §21: where Jugendstrafe is not more than 1 year, court suspends execution on probation if expected the youth can lead a lawful life without custody; for a higher Jugendstrafe up to 2 years, suspension is possible unless custody is required for the youth's development. | `sentencingSeverityBp: 8000`; `rehabilitationAccessBp: 7000`; `employmentBarrierBp: 3500`. | high | S9 |
| `de_jgg_jugendgerichtshilfe_38` | national | 1953– | `custody_safeguards` | JGG §38 Jugendgerichtshilfe: youth welfare offices (Jugendämter) assist; bring educational, social and other youth-welfare aspects into proceedings; investigate personality, development, family, social and economic background; report promptly, accelerate in custody cases; participate in main hearing unless waived; must be involved throughout proceedings and heard before instructions (§10). | `warningAndCounselBp: 9000`; `rehabilitationAccessBp: 6500`; model as a mandatory social report and participation, not a lawyer. | high | S10 |
| `de_jgg_young_adults_105` | national | 1953– | `sentencing` | JGG §105: for a young adult (18–20 at the act), the judge applies juvenile provisions (§§4–8, §9 no.1, §§10, 11, 13–32) if the overall assessment of personality/environment shows maturity at the act still like a juvenile, or if the act is a youth offence by nature/circumstances/motive. Max youth sentence for young adults 10 years (15 for murder where special severity requires). | `sentencingSeverityBp: 9000`; `rehabilitationAccessBp: 6000`; `employmentBarrierBp: 5500`. | high | S11 |
| `de_clan_crime_policing_2022` | national | 2022– | `repeat_offender` | Nationwide police working definition since 2022: "clan" is an informal social organisation based on common descent, hierarchical, with strong belonging and shared norms/values; "clan criminality" is the delinquent behaviour of clan members where clan membership connects/facilitates/obstructs the act. Police focus is **only criminal clan members, not whole clans**; ethnicity/origin/nationality is not relevant to recording. Federal suspect counts with clan-criminality attribution fell from 930 (2021) to 804 (2022), 727 (2023), 565 (2024); BKA's 2025 organised-crime report lists clan criminality among classical OK group categories. | `sentencingSeverityBp: 11500`; `employmentBarrierBp: 500`; model as elevated investigation/policing attention and asset checks, **not** a separate offence or a blanket penalty; never name real clans. | high (definition/counts) / low (effect) | S12, S13 |
| `de_asset_confiscation_2017` | national | 2017-07-01– | `sentencing` | StGB §73 (as reformed by the Gesetz zur Reform der strafrechtlichen Vermögensabschöpfung, in force 1 July 2017): if the perpetrator/participant obtained something through an unlawful act or for it, the court orders confiscation (Einziehung) of the proceeds and uses; extended confiscation (§73a) and independent confiscation; reform strengthened provisional seizure (Beschlagnahme, Vermögensarrest), post-discovered assets, and victim compensation. | `sentencingSeverityBp: 12000`; `employmentBarrierBp: 0`; model as an asset-seizure/laundering consequence separate from prison time. | high | S14, S15 |

## Implementation notes

1. **Under 14 is never a criminal defendant.** StGB §19 is a hard gate. Under-14 events should route to youth
   welfare/child protection, not a youth court; do not let a "criminal record" flag be set.
2. **Juvenile vs young adult.** 14–17 = JGG juvenile. 18–20 = adult criminal law in principle, but §105 can
   apply juvenile law if maturity/offence is juvenile. Do not simply switch to adult sentencing at 18; offer
   the §105 assessment as a branch.
3. **Order of disposal.** JGG is built around educational measures first, then Zuchtmittel, then Jugendstrafe as
   last resort. Model diversion/§45 and §9 measures before §13/§17, and give §21 probation suspension for short
   Jugendstrafe.
4. **Jugendgerichtshilfe is not counsel.** It is a youth-welfare report and participation requirement; the
   suspect still needs a defence lawyer. Do not merge `warningAndCounselBp` with the §38 report in event text.
5. **Clan criminality is a policing label, not a crime.** The 2022 definition explicitly focuses on individual
   criminal members, not entire clans, and says ethnicity/origin/nationality is not relevant to recording.
   In game text, use fictional crews/families and never reproduce real clan names or ethnic labels. The suspect
   counts are context for policing intensity, not a sentencing rule.
6. **Asset confiscation.** Keep confiscation separate from imprisonment: a player can serve a sentence and
   still lose proceeds/property under §73/§73a; the 2017 reform is the era boundary for the stronger
   provisional-seizure/independent-confiscation regime.

## Sources

| Id | Title | Publisher | URL | Exact quote / cell |
|---|---|---|---|---|
| S1 | § 19 StGB Schuldunfähigkeit des Kindes | gesetze-im-internet.de | https://www.gesetze-im-internet.de/stgb/__19.html | "Schuldunfähig ist, wer bei Begehung der Tat noch nicht vierzehn Jahre alt ist." |
| S2 | Jugendgerichtsgesetz (JGG) | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/BJNR007510953.html | "Ausfertigungsdatum: 04.08.1953"; §1(2): "Jugendlicher ist, wer zur Zeit der Tat vierzehn, aber noch nicht achtzehn, Heranwachsender, wer zur Zeit der Tat achtzehn, aber noch nicht einundzwanzig Jahre alt ist." §1(3): doubt about age 18 -> juvenile procedural rules. |
| S3 | § 1 JGG Persönlicher und sachlicher Anwendungsbereich | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/BJNR007510953.html | JGG §1 text as quoted above; JGG Part 1 title and scope. |
| S4 | § 45 JGG Absehen von der Verfolgung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__45.html | Prosecutor may drop under §153 StPO; must drop where an educational measure is carried out/started; may propose warning, instructions or conditions; if judge agrees, prosecution is dropped after compliance. |
| S5 | § 9 JGG Arten | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__9.html | "Erziehungsmaßregeln sind 1. die Erteilung von Weisungen, 2. die Anordnung, Hilfe zur Erziehung im Sinne des § 12 in Anspruch zu nehmen." |
| S6 | § 13 JGG Arten und Anwendung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__13.html | "Zuchtmittel sind 1. die Verwarnung, 2. die Erteilung von Auflagen, 3. der Jugendarrest"; "Zuchtmittel haben nicht die Rechtswirkungen einer Strafe." |
| S7 | § 16 JGG Jugendarrest | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__16.html | "Der Jugendarrest ist Freizeitarrest, Kurzarrest oder Dauerarrest"; Freizeitarrest 1 or 2 weekends; 2 days Kurzarrest = one weekend; "Der Dauerarrest beträgt mindestens eine Woche und höchstens vier Wochen." |
| S8 | § 17 JGG Form und Voraussetzungen | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__17.html | "Die Jugendstrafe ist Freiheitsentzug in einer für ihren Vollzug vorgesehenen Einrichtung"; imposed where educational measures/Zuchtmittel insufficient or guilt is serious. |
| S9 | § 21 JGG Strafaussetzung | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__21.html | Jugendstrafe up to 1 year suspended on probation if expected youth can live lawfully without custody; higher Jugendstrafe up to 2 years may be suspended unless custody required for development. |
| S10 | § 38 JGG Jugendgerichtshilfe | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__38.html | Jugendamt + youth welfare associations; bring educational/social aspects; investigate personality/development/family/social/economic background; participate in main hearing unless waived; involved throughout proceedings and heard before instructions. |
| S11 | § 105 JGG Anwendung des Jugendstrafrechts auf Heranwachsende | gesetze-im-internet.de | https://www.gesetze-im-internet.de/jgg/__105.html | Juvenile provisions apply to young adults if maturity at the act was juvenile or the act is a youth offence; max Jugendstrafe 10 years (15 for murder in special severity). |
| S12 | Drucksache 21/5139 | Deutscher Bundestag | https://dserver.bundestag.de/btd/21/051/2105139.pdf | Police definition of clan/clan criminality; "Im polizeilichen Fokus stehen ausschließlich kriminelle Clanangehörige und nicht per se gesamte Clans"; "Mit der seit 2022 bundesweit gültigen Definition..."; suspect counts: 2021 930, 2022 804, 2023 727, 2024 565. |
| S13 | Bundeslagebild Organisierte Kriminalität 2025 | Bundeskriminalamt (BKA) | https://www.bka.de/SharedDocs/Downloads/DE/Publikationen/JahresberichteUndLagebilder/OrganisierteKriminalitaet/organisierteKriminalitaetBundeslagebild2025.pdf?__blob=publicationFile&v=5 | Section 2.2 lists "Clankriminalität" among classical OK group categories (alongside Russian-Eurasian, OMCG, Italian OK etc.); overall 683 investigations and 7,988 suspects in 2025. |
| S14 | § 73 StGB Einziehung von Taterträgen bei Tätern und Teilnehmern | gesetze-im-internet.de | https://www.gesetze-im-internet.de/stgb/__73.html | "Hat der Täter oder Teilnehmer durch eine rechtswidrige Tat oder für sie etwas erlangt, so ordnet das Gericht dessen Einziehung an"; uses and substitute property also covered. |
| S15 | Drucksache 19/8795 (Antwort: Reform der Vermögensabschöpfung) | Deutscher Bundestag | https://dserver.bundestag.de/btd/19/087/1908795.pdf | "Das Gesetz zur Reform der strafrechtlichen Vermögensabschöpfung ist am 1. Juli 2017 in Kraft getreten (BGBl 2017 I 22... S. 872 ff.)"; strengthens provisional seizure, permits confiscation of later-discovered assets, shifts loss-of-assets issue to enforcement, reforms victim compensation. |
