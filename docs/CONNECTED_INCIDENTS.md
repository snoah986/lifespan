# Connected incidents: review of the proposal

Review of the owner's "Connected Incidents, Emergency Services and Hospital Design" against the code, 26 December 2026.
Nothing here is built yet. It answers the seven questions in section 18 of the proposal.

**Verdict: worth building, and smaller than the proposal looks.** The parts exist. What is missing is the string between them.

## 1. What exists, and whether it is joined up

| Piece | Where | Joined up? |
|---|---|---|
| Incident record, evidence, monthly investigation, court case | `contracts/incidents.ts`, `systems/investigation.ts` | Yes, for crimes. About twenty systems call `fileIncident` |
| Injuries and illnesses with time off work and sport | `systems/healthConditions.ts`, `content/health/conditions.json` | **No.** `startHealthCondition` says it is for story aftermaths, but only the monthly illness roll calls it |
| Street injuries | `systems/injuries.ts` | Their own list, separate from the one above |
| Accident, work-injury and medical claims | `systems/ordinary/claims.ts` | **No.** A claim is a sentence and some numbers. It does not know which incident or injury it is about |
| Fire, collapse and other bad minutes | `systems/ordinary/emergency.ts`, `data/emergencies.ts` | **No.** They leave no incident and no injury record |
| Family doctor, waiting list, paying to go private, who pays by country and year | `systems/doctor.ts` | Yes, for the doctor. Hospital stays use a separate, simpler price |
| Knocks while driving | `systems/city/journey.ts` | They damage the car only. Nobody is hurt and nobody is told |
| The hospital door in the street | `ui/city/GoOutside.tsx` | Opens the Health page |
| Ambulance, police and fire crews | Drawn in the street; driven in job scenes | No response to anything that happens in the simulation |

## 2. What the proposal assumes that is not so

- **An incident means a crime today.** The contract says "anything unlawful". There is no way to record a plain accident.
- **A reported incident with a named person and evidence of 20 or more out of 100 is charged automatically.** Filing collisions
  that way would send every bumped wing mirror to court. This has to be settled before anything else.
- **A reported incident is looked at once.** With too little evidence it stays "investigating" for good. Nothing closes it.
- **Health records belong to the player only.** NPCs have no injury records, so "NPC admitted to hospital" needs a short summary
  on the incident, not a second health system.
- **Every charged case sends the player an inbox notice.** Background incidents would flood it.
- Private care already exists for the doctor's waiting list. Extend that; do not add another.

## 3. Smallest safe changes to shared shapes

All optional, so old saves load. **The first needs the owner's OK**, because it is a shared contract.

1. `Incident`: `accident?: 'road' | 'work' | 'fire' | 'home' | 'water'`, and `hurt?: { personId, how: 'shaken' | 'hurt' | 'badly' | 'died' }[]`.
   An incident with `accident` set is only investigated if somebody was badly hurt or killed, or if there is real evidence of fault.
2. `HealthEpisode.incidentId?` and `Claim.incidentId?` (saved state, not contracts).
3. `MemoryEntry.incidentId?`, so somebody remembers the event itself and not a copy of it.

Response time needs no saved state of its own: one line on the incident's evidence, "The ambulance took eleven minutes".

## 4. The first chain to build: a road collision

The one with the most working parts already, and the new real streets make it matter.

1. `systems/ordinary/driving.ts` (licence, points) and the drive result in `journey.ts` say it happened.
2. `fileIncident` records it, with who was there.
3. `startHealthCondition` gives the injury, with its incident.
4. `doctor.ts` says who pays, by country and year.
5. `investigation.ts` acts only on serious harm or clear fault; points go on the licence.
6. `openClaim({ kind: 'accident', incidentId })` replaces the string-only accident claim.
7. One memory for each close person involved. One timeline entry. One card at most.

## 5. Speed and randomness

- Use the keyed dice the ordinary-life chapters use (`rngOf(sim, 'accident')`). They are made from the save's seed and the date, so
  they cannot move any other roll. Do not add a draw to `health` or `events`.
- `state.incidents` is never trimmed. Only keep an NPC incident if it leaves a death, a lasting injury, a case or a large cost.
- One world check a month for people the player knows. Nobody else is simulated: a line of local news is enough.

## 6. Sources needed first

- Who paid for hospital care: UK before and after July 1948; US insurance, Medicare from 1966 and the duty to treat emergencies
  from 1986; German sickness funds. `doctor.ts` has the broad shape; the emergency part is not sourced.
- Road deaths and injuries by decade for the three countries, for the odds. They fell a great deal between 1970 and 2010.
- When compulsory motor insurance began in each country.
- When 999, 911 and 112 began. New York had no 911 before 1968.

Anything without a source stays marked low confidence, as now.

## 7. Order, and what to cut

1. **The plain-accident rule** (section 3, item 1), with tests that a small accident never reaches court.
2. **The road collision**, end to end, for the player and people close to them.
3. **Join what exists:** fires and collapses, work injuries, street injuries and medical claims use the same link.
4. **Hospitals:** two or three choices at most (nearest, better but further, private), shown only when it is not urgent.
5. **Emergency crews:** a response time that can change the outcome, then actions for people who do those jobs.
6. **Balance** with `tools/observer.ts`: accidents, deaths, claims and interruptions a life.

Cut or leave until later: bed counts and capacity for each hospital, crews competing for calls, referrals and transfers, claims
between NPCs, and an "archived" stage. None of them would show on screen, and each needs saving and balancing.
