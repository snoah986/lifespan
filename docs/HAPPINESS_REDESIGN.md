# Loves, mental health and the streets: design

Status: **surveyed with the owner on 25 Dec 2026, built on the same branch.** Rows marked *default* were not asked; the owner can change them.

## 1. What the owner chose

| Topic | Decision |
|-------|----------|
| Who | **Everyone** has loves, not only the player. They steer what people do, knowingly or not. |
| How many | **0 to 5 each**, from a pool of 20 to 30 or more. |
| Origin | Personality sets some at birth; childhood, family and big events add, change or kill others. |
| Finding out | By doing. The game says in words what lit you up. Dark loves show only as hints. |
| Feeding them | Both: ordinary play counts by itself, and weekly hours can be set aside. |
| Neglect | A slow slide over months: flat, low, then a real risk of illness. Personality, family history, stress and support set the pace. |
| Conditions | Depression and anxiety, burnout, addiction as a stand-in, trauma. |
| No loves at all | Any of three, rolled per person: empty but able to change, easy-going, or a dark sign. |
| Control | The player's character **can lose control**. After warnings, anything can happen, including killing for a dark personality. |
| Dark personalities | Rare. Legal outlets exist (business, boxing, politics, surgery), and so do crime, abuse and killing. |
| Killers | Playable, rare and hunted. Other people can be killers, and gang members can become them too. |
| Abuse between adults | Both sides: the character can be the abuser or the victim. |
| Rideouts | Both: sent as a younger through cards, planning them as an older. |
| County lines | The full ladder, from groomed runner to owning several lines. |
| Gang extras | Easier to see, beef and revenge, many more cards, New York and Berlin versions. |
| Build order | All in one release. |

## 2. Limits

- Violence is brief and off the page: one line, then what it leaves behind (AGENTS.md invariant 7).
- Killing and abuse by the player's character are for adults only. A child is never the target of the abuse system.
- Sexual violence is not something the player can do.
- Every crew, rapper and killer is fictional. No real gang or person is named or copied.
- Under-18s in gangs, county lines and rideouts are written as exploited, and a way out is always on offer.
- Self-harm is never an action, a method or a reward. Low points lead to people and help.
- A mental illness never makes somebody violent. The dark traits are separate from every condition, and most people with them never hurt anybody.
- Hidden traits and dark loves are named only in the Chronicle after death (invariant 6).

## 3. The pool (32)

| Group | Loves |
|-------|-------|
| People | family time, romance, close friends, attention, helping others, raising children |
| Calm | nature, animals, faith, solitude, home and garden, routine |
| Making | music, stories (books and films), cooking, building and fixing, learning |
| Body | sport, fighting, dancing and nightlife, travel |
| Status | money, shopping and style, winning, fame, power, work itself |
| Edge | risk, gambling, breaking rules, controlling people, hurting people |

The last two are rare and need high hidden dark traits.

## 4. How it works (*default* unless in section 1)

- **Fed or starved.** Each love has a level that falls with time and rises when something in the life feeds it.
- **Base mood.** Mood now drifts to 58 for everybody (`src/systems/health.ts`). That becomes a personal base: higher when loves are fed, lower when starved.
- **Slide.** Content, flat, low, unwell. Illness uses the depression already in `src/npc/heredity.ts` and `src/systems/doctor.ts`, so there is one depression, not two.
- **Losing control.** Months of cravings and warnings, then an act that fits the starved love. The player always had a way to stop it: feed it, find another outlet, or get help.
- **Other people.** Those close to the player are simulated monthly, everybody else yearly, in line with invariant 5.
- **Killers.** Cases link over the years, detectives close in, and victims' families remember. In gangs, bodies bring a name, enemies, lyrics used in court, and revenge.
- **Rolls** use their own seeded streams, so old lives do not shift. New state is optional, so old saves load.

## 5. Streets

Already there before this: crews near home, turf, ranks, beefs, belonging, grooming with exits, knives, local justice, the drill exit.

Added: the score between crews, taunts, disses, rideouts, revenge and truces (`src/paths/beef.ts`); county lines from the first train ticket to three phones (`src/paths/countyLines.ts`); street cards with London, New York and Berlin wording (`src/paths/streetMoments.ts`); the crews nearby on the crime page and their wars on the map.

## 6. Done when

- Two characters living the same life with different loves end with clearly different moods.
- A 500-life run stays believable: depression near its present rate, killers very rare, life expectancy about the same.
- A London life in a bad area can meet a crew, a beef, a rideout and a line, and can leave at every step.
- `npm run typecheck`, `npm test` and `npm run validate:content` pass, and old saves load.

## 7. Measured

Random-choice lives, played before (313) and after (241), three cities, birth years 1945 to 2009.

| | Before | After |
|---|---|---|
| Age at death | 72.6 | 73.5 |
| Average adult mood | 66 | 66 |
| Player ever had depression | 24% | 30% |
| Relatives with depression | 20% | 20% |
| Years at a low mood | 6.5% | 7.7% |
| Burnout at some point | none | 20% |
| Player became a killer | none | 1.7% (4 of 241, all caught) |
| A killer at large in the city | none | 12% |

Random choices ignore warnings far more often than a person would, so the killer figure is a high one.
