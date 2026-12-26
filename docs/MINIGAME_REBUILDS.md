# Minigame rebuilds: the design book

Owner decision, 23 Dec 2026: every minigame scoring under 6 for fit or fun is either cut or rebuilt. Eleven were cut
(their folders are gone). Later the same day the owner asked for every one to be redone, to one standard:
`MINIGAME_STANDARD.md`. `swipe_moment`, `factory_conveyor`, `placement_puzzle` and `node_logic`, first kept, are now in
§13a to §13d. Boxing already meets the standard and stays.

Every idea here is original to LIFESPAN. Do not copy names, characters, art, music or level layouts from another game.

**If you are building one of these: the design is decided. Read §1 to §3 and your own section, then build it.** Tune
numbers by playing. If something cannot work as written, make the smallest change that keeps the feeling and say so in
your hand-off.

## 1. What went wrong last time

The old games were forms: read some text, pick a box, submit before the clock runs out. A new game fails review if any
of these are true:

1. You could describe it as "choose one of these cards".
2. Most of the screen is boxes, bars and labels.
3. A stranger cannot tell what is happening from a screenshot with all the words covered up.
4. Nothing moves until you press something.
5. The only pressure is a countdown.
6. Waiting, or pressing one button over and over, scores above 0.35.

## 2. Rules for every game

### Feel

- **You can see yourself.** A person, a car or a pair of hands is on screen and reacts the moment you press.
- **The first press does something within 5 seconds.** No instruction page. Show one short line and the control
  prompts for the first 6 seconds, then fade them.
- **Two to four things to press.** Easy to learn; the depth comes from timing, position and reading the opponent.
- **Something pushes back:** an opponent, a guard, a crowd, traffic.
- **Three acts.** Calm for the first quarter, a twist in the middle, a finish in the last quarter that is clearly the
  hardest and best part.
- **A comeback is always possible** until the last few seconds. No mistake ends the session in the first half.
- **Everything has weight.** Hits get a 60–90 ms freeze and a small shake. Movement speeds up and slows down. Good
  moments get a sound, a pop and a reaction from someone in the scene.
- **Words are short.** Speech is at most 12 words a line, on screen long enough to read twice.
- **End on a picture, not a table:** arms raised, a car in a ditch, a jury filing out. Hold it 1.5 s, then finish.

### Fairness

- A careful first-time adult should score 0.45–0.65, a practised one 0.75–0.95. A random button masher stays under 0.35.
- Visible attributes and mastery make you **more forgiving to play** (wider timing, more stamina, steadier hands), by up
  to about 25%. They never play for you, and low ones never make it impossible.
- `difficulty` changes speed, numbers and opponent cunning. It never hides information.
- Warn before every danger: at least 450 ms of visible wind-up at difficulty 0, and never under 260 ms at 1.
- Do not rely on colour alone. Flashes stay under 3 per second. If the system asks for reduced motion, turn off shake.

### Controls

The host only sends these: `up down left right confirm back alt pause tab_prev tab_next`, pressed and released, plus the
pointer (`move`, `down`, `up`).

| Action | Keyboard | Pad |
|---|---|---|
| Move | WASD or arrows | Stick or D-pad |
| `confirm` | Enter or Space | A |
| `alt` | Shift or X | X |
| `back` | Esc or Backspace | B. **Holding it 1.5 s quits, so never ask the player to hold it** |
| `tab_prev`, `tab_next` | [ and ] | LB, RB |
| `pause` | P | Start |

Every game must be fully playable three ways: keys only, pad only, and mouse only (unless its section says otherwise).
There is no analogue stick: ease movement in code so it still feels smooth.

### Engine

- Keep the folder name, module `id` and `archetype`. `src/minigames/types.ts` is a frozen contract.
- `logic.ts` holds the whole simulation: pure, no DOM, no clock, no `Math.random` or `Date.now`. Same seed and inputs
  give the same result. Advance in fixed steps of 1/120 s and draw in between.
- `game.ts` draws and feeds input in. No DOM listeners of its own: input arrives only through `handleAction` and
  `handlePointer`. It must mount without crashing when the canvas has no 2D context (that is how tests run it).
- Canvas 2D through the shared kit. 60 fps at 2560×1440, sharp up to 4K, correct at 16:9 and 16:10. No image or sound
  files, no network, no new packages.
- `targetDurationSec` decides the length: 30, 35, 60, 75, 90, 105, 120 or 150. Scale acts and number of events to it;
  end within 10% of it. Pausing really stops everything, sound included.
- Choose the mode from `params.pathAction`, then `params.sportId`, then `skin.jobId`, then words in `skin.id`. Always
  have a sensible fallback. Everything shown must exist in `input.year` and fit `input.city`.
- Never show ids or codes such as `CASE-1950-1ISR1E9` or `suspect_1isr1e9`. Use names from `context`, or plain words.
- Keep every metric and incident your section lists under **Must still report**. The rest of the game reads them.
  Incident ids containing `injur`, `accident` or `hurt` injure the player; ids containing `spotted`, `alarm`, `caught`,
  `witness`, `exposed`, `breach` or `complaint` add heat. Use those words only when it really happened.
- `autoResolve` stays, stays capped at 0.7, and stays deterministic.
- House rules: no real living people, no real brands, violence brief and never graphic, romance never explicit, dry
  British or New York wit, no jokes at the expense of a group.

### Tests each game needs

`npm run minigames` first (see `MINIGAME_STANDARD.md`); all 13 checks pass before review. Your own tests cover the rest:

Same seed gives the same result; all modes and all six lengths finish; idle and one-button play score under 0.35; a
simple "sensible human" bot (acts 250–400 ms after each warning, sometimes wrong) scores 0.45–0.9; every result passes
`MinigameResultSchema`; layout is on screen at 1280×720, 1920×1080, 2560×1600 and 3840×2160.

## 3. The kit (agent 0 builds this first, alone)

Folder `src/minigames/kit/`. Everyone else waits for it, then only imports from it.

| File | What it gives |
|---|---|
| `loop.ts` | Fixed-step loop, pause, resize, device-pixel scaling, a headless mode for tests |
| `input.ts` | Held and just-pressed state, a 120 ms press buffer, 100 ms tap/hold split, pointer to world position |
| `camera.ts` | Follow with look-ahead, zoom, shake, slow motion and freeze frames |
| `people.ts` | One jointed figure drawn in code: walk, run, carry, punch, duck, sit, talk, cheer, fall. Clothes by decade, varied skin, hair, build and age. A large bust version with eyes, brows and mouth for conversations |
| `topdown.ts` | The same people from above, walls, doors, light cones, line-of-sight and collision |
| `fx.ts` | Dust, sparks, sweat, confetti, rain, speed lines, pop-up words, trails. Pooled |
| `sound.ts` | Small code-made sounds through the existing volume and mute settings in `src/audio`: hit, step, engine, crowd murmur to roar, bell, tick, strings, plus a steady beat clock. Silent if muted or headless |
| `hud.ts` | The few HUD parts allowed: clock ring, stamina arc, one-line prompt with key/pad icons, speech bubble |
| `palette.ts` | Decade palettes and night/rain variants for London, New York and Berlin |
| `bot.ts` | The "sensible human" test bot and the idle, one-button and masher bots |

Also: `kit/preview.html`, one page showing every pose, effect and sound; and the **match play shell** in
`athletic_match` (see §8), with the current game wired in as a temporary stand-in for all three scenes.

Done when: a figure can run, jump and throw a punch in the preview at 60 fps, and three existing games still pass.

---

## 4. The Run — driving (`route_optimiser`)

**Pitch:** you drive real-looking streets, seen from above, and it feels lovely to throw a car round a corner.

**Screen:** camera above and slightly behind the vehicle, looking further ahead the faster you go. Streets come from
city pieces: London terraces and roundabouts, a New York grid with hydrants, Berlin avenues with trams. Pedestrians,
parked cars, traffic lights, puddles and market stalls.

**Controls:** left/right steer, up accelerate, down brake, `alt` handbrake, `confirm` horn (people jump clear, slower
cars pull in). Mouse: hold to drive towards the pointer, further away is faster; click the vehicle for the horn.

**Handling:** arcade, not simulation. Top speed about 2 screen-widths in 3 s. Handbrake turns slide and leave marks. A
clean slide gives a short push out of the corner. Rain adds 30% slip.

| Mode | Used by | What you do |
|---|---|---|
| **Bus** | Bus driver | Follow the route, stop with the doors by the shelter, keep passengers on their feet. A cutaway strip shows them swaying; brake hard and shopping goes flying. A rival bus tries to beat you to the full stops |
| **Delivery or tour van** | Fame tour planning, cab or courier skins | Drops in any order. A real arrow on the road points to the next one. The load slides about on the roof rack; late drops wave, then sulk |
| **Getaway** | Car theft, crew driver | Police cars hunt you. Lose them by breaking their line of sight for 4 s: alleys, a car park, under a railway arch, behind a lorry |
| **Quiet run** | Smuggling, supply line | The opposite: drive like a saint. Patrols notice speeding, red lights and scrapes. Then the twist: a checkpoint ahead, and you must find another way or bluff through at a crawl |

**Three acts:** clear streets; then a twist (burst water main, parade, fog, second police car); then a final stretch
with everything at once and the beat rising.

**Opponents:** traffic obeys lights, hesitates and pulls out badly with an indicator warning. Police cut corners and box
you in rather than ram. Hitting people is impossible: they always leap clear and shout.

**Score:** Bus 40% on time, 35% passenger comfort, 25% passengers collected. Delivery 60% drops, 25% speed, 15% load
intact. Getaway 60% escaped, 25% near misses and slides, 15% car condition. Quiet run 50% arrived, 50% unnoticed.

**Attributes:** coordination widens grip, stress tolerance slows how fast police close in.
**Must still report:** metrics `delivered`, `crashes`; incidents `spotted_by_patrol`, `crash_injury` only when true.
**Moments to nail:** a slide between two buses in slow motion; the whole top deck cheering a perfect stop.
**Extra if time allows:** drive a horse-drawn cart in the 1940s; one shortcut per map that players will brag about.

## 5. The Rush — running the floor (`order_juggling`)

**Pitch:** you are one person with two hands and six things to do. You run the floor, and it gets gloriously out of hand.

**Screen:** the whole room at an angle, like a doll's house with the front wall off. You run about in it. Customers are
people with faces and body language, not tickets: they tap feet, check watches, brighten when you arrive.

**Controls:** move, `confirm` pick up, put down or use, `alt` dash (short slide, spills full drinks), tap `back` to drop.
Mouse: click a place or person to go there and do the obvious thing; clicks queue up to three.

**The heart of it:** you carry **two things**, one per hand, drawn in your hands. Jobs chain: take, make, carry, hand
over. Machines run while you are away and spoil if forgotten. Doing similar jobs together is the skill.

| Mode | Used by | Jobs |
|---|---|---|
| **Shop** | Shop assistant | Fetch from high shelves with a ladder that rolls, wrap, till, restock. Twist: a shoplifter; block the door without touching anyone |
| **Pub or café** | Bar, café, kitchen skins | Pull pints (hold to fill, release at the line), plates, clear tables. Twist: a coach party walks in |
| **Studio floor** | Producer, TV series | Get the right prop, actor and light to the mark before "Action". The set changes every take. Twist: the star has locked the dressing room |
| **Creator's bedroom** | Online posts | Run between camera, props and lights to get each shot before the daylight goes. Twist: a parent hoovering |

**Three acts:** two customers and one machine; then the twist; then **the Crush** in the last 20%, when everyone comes at
once, the music doubles and each delivery extends a streak.

**Kindness rule:** someone who waits too long leaves sad, not angry, and one regular always forgives you once.

**Score:** 60% served against a fair target for the length, 25% mood of the room at the end, 15% best streak. Spills and
spoiled goods cost time, never points directly.

**Attributes:** coordination makes the dash safer, memory shows what a regular wants before they ask.
**Must still report:** metrics `served`, `lost`, `bestStreak`.
**Moments to nail:** sliding a pint the length of the bar into a waiting hand; the exhale when the door finally closes.
**Extra if time allows:** era kit (cash tubes on wires in the 1950s, a card machine that says "declined" in the 2010s).

## 6. The Break-In — sneaking (`heist_ops`)

**Pitch:** the lights are off, somebody is home, and every floorboard has an opinion.

**Screen:** a building from above at night. You see only what your character could see: rooms go dark when you leave
them, guards' torches are real cones of light, and noise is drawn as a ring spreading from your feet.

**Controls:** move, `alt` toggles creeping (quiet, slow), `confirm` use, take or hide, `tab_next` whistle to draw someone
over. Mouse: click to walk, click twice to run, click things to use them.

**The heart of it:** guards and residents have routines you can watch and learn. They notice in steps: curious, looking,
sure. Curious ones come to check, and you can be gone by then. Getting seen starts a chase, not a failure: break the line
of sight for 5 s, or get out.

**Greed:** there is always more to take. Bags slow you and make noise. You can leave any time by the way you came in,
and choosing when is the whole game.

**Safes and locks:** turn left and right slowly; the picture shivers and a pin clicks when you are on it. Overshoot
rattles. Four seconds with steady hands, and the guard is coming back.

| Mode | Used by | What changes |
|---|---|---|
| **The lift** | Shoplifting, first drop | A busy shop. Hide in the crowd, take when the assistant's back is turned, walk out slowly past the door |
| **The tail** | Mugging | Follow someone through evening streets without being noticed, then one quick grab and run. **No weapon, no beating**: the hard part is the look on their face, and a passer-by who may step in |
| **House** | Burglary, street job | Sleeping family, creaky stairs, a dog who can be bribed with a sausage |
| **The crew** | Operations, heist | Swap between two people with `tab_prev`: one holds a door while the other goes through. Twist: the silent alarm was not silent |
| **Armed robbery** | Armed robbery | Four minutes squeezed into the clock. Keep a frightened room calm by where you stand and moving slowly; a shot fired is a failure |
| **Over the wall** | Prison escape | Searchlights, laundry carts, a guard who owes you a favour |

**Three acts:** getting in and learning the routines; the twist (someone comes home, a power cut, a second guard); then
getting out loaded with everybody awake.

**Score:** 50% what you got out with against the building's fair target, 35% unnoticed, 15% clean exit. Caught caps the
score at 0.3; leaving empty-handed but unseen is 0.35.

**Attributes:** coordination softens footsteps, courage slows the panic wobble in your hands, analytical shows one
guard's route as a faint dotted line at the start.
**Must still report:** metrics `loot`, `noise`; incidents `alarm_tripped`, `spotted_by_witness`, `caught_inside`,
`escape_injury`, only when true. Keep the detective and prison skins from crashing by using House as the fallback.
**Moments to nail:** standing behind a door while a torch passes the gap; the click of the last pin.
**Extra if time allows:** a trophy in every building worth nothing, that players will risk everything for.

## 7. The Show — performing (`live_performance`)

**Pitch:** a real crowd that breathes. Win the room, and the room carries you.

**Screen:** the stage from behind the performer, looking out at hundreds of small people. The crowd **is** the score:
they fold their arms, sway, put lighters or phones up, surge, or drift to the bar. No meters.

**Controls:** four directions plus `confirm`, `alt`. Mouse: click or drag across the crowd.

| Mode | Used by | What you do |
|---|---|---|
| **Gig** | Singles, albums, gigs, tours | A tune made in code plays. Notes run along four strings towards you; play them in time. Between phrases, point left, centre or right to wake the quiet part of the crowd: they clap a rhythm and you play it back. In the solo you play **anything** and it always fits the key |
| **On air** | TV sofa, livestream, presenting | A conversation has a rhythm. The host leads; jump in on the gap, not over them. Laughs are waves: speak at the bottom of a laugh, not the top. Chat or audience members heckle; look at one to shut them down or win them over |
| **On set** | Films | Hit your marks: walk the path of the shot while holding the right feeling (steer a small face between joy, fear, anger, grief as the scene turns). The director shouts another take if you drift; you get three |
| **Debate** | Election debates | Two podiums. Claims fly across as they are spoken. Interrupt in the pause to land a point, stay silent to look calm, or walk forward to the voter who asked. Interrupting mid-sentence makes the hall groan. Use the real `policyPlanks` as your topics |
| **Big match** | Fame's big match, until match play takes it over | Use Gig's crowd with a match-day chant; keep it simple |

**Three acts:** a cold room; the twist (string breaks, autocue dies, heckler, rival's entrance); then the encore or
closing line, when the whole crowd joins in and the beat is theirs.

**Difficulty rule for Gig:** timing window ±110 ms at difficulty 0 to ±60 ms at 1, and hold to 2–4 notes a second.

**Score:** 60% how full and how alive the crowd is at the end, 25% accuracy, 15% the finale. Opening mood comes from
`context.reputation` and `clout`.

**Attributes:** charisma wakes the crowd faster, creativity adds free-play time, stress tolerance steadies you after a slip.
**Must still report:** metric `finale` (1 landed, 0 failed); incident `walkout` only if the room really empties. Debates
read both.
**Moments to nail:** the instant the whole room joins in; silence held for two full seconds, then a roar.
**Extra if time allows:** the tune the crowd sings back is made from the free solo you played in act one.

## 8. Match play — sport (`athletic_match`), three agents

Agent 0 leaves a shell that picks a scene from `params.sportId`: `boxing`, `athletics`, and `rugby_union`, `basketball`
or `handball` as team play. No `sportId` means athletics. Each scene lives in its own subfolder and exports
`create`, `step`, `draw`, `result`. **Only touch your own subfolder.**
`params.event` names the athletics event; `params.form` (0–100) is how sharp you are today.

**All three must still report:** a `score` where 0.6 or more counts as a win; incident `match_injury` only if it happened.

### 8a. Boxing — `scenes/boxing/`

**Pitch:** a fight you win by reading a person.

**Screen:** side-on, two large jointed boxers, ropes, smoke, a corner man. No health bars: tiredness shows in the
shoulders, the guard drops, sweat flies. A small breath arc sits by your feet.

**Controls:** left/right step in and out, up slip (lean away), down duck, `confirm` jab, hold `confirm` for a big right
hand, `alt` guard. Tap a direction with a punch for hook (towards) or body shot (down). Mouse: click high or low on them to
punch, drag to lean, hold on yourself to guard.

**The heart of it:** every punch has a tell: a shoulder dips, a foot sets. Slip it and time slows for a quarter of a
second: your counter lands double. Punching costs breath; empty lungs mean slow hands. Body shots steal their breath.

**Opponents, one per fight, each with a habit you can learn:** the Swarmer (never stops, tires early), the Counter-puncher
(punishes wild swings), the Dancer (always circles one way), the Old Pro (fakes every third tell, cannot take a body
shot), the Heavy (slow, one punch that matters).

**Three acts are rounds.** Between rounds the corner man says one true thing about the opponent: "He drops his left when
he's tired." Short sessions are one round. Round three: whoever is behind comes out swinging.

**Knockdowns:** tap left and right in rhythm to find your feet before nine. Never graphic: no blood spray, no lingering.

**Score:** share of rounds on the judges' cards; stoppage win at least 0.85; stopped caps at 0.3; add up to 0.1 for
counters. **Moments to nail:** the slip-and-counter; the referee's arm going up.

### 8b. Track and field — `scenes/athletics/`

**Pitch:** ten seconds of your life you will talk about for forty years.

- **100 m:** set, wait for the gun (a false start warns once). Then left/right alternate **to a rhythm you can feel**, not
  as fast as possible: match your stride to the footfalls; too fast and you tighten up. Lean with `confirm` at the tape.
- **800 m:** a pack on two laps. Move across lanes, sit behind someone to save breath, avoid getting boxed in, and choose
  when to kick. Go too early and they come past you on the straight.
- **Long jump:** build the run with rhythm, press on the board (its width is your nerve), hold for the flight angle, then
  tuck the landing.
- **Shot put:** wind up with a circling motion, release at the front of the circle, angle by timing.

Field events give three attempts, best counts. Races show named rivals with faces; the crowd rises as you pass. Middle twist:
rain, a rival's huge mark, a stumble. Last attempt or last 100 m drops the sound to your own heartbeat.
**Score:** finishing place 60%, against your target mark 40%. Metrics `mark` (seconds or metres), `place`.
Mouse: click left and right halves for strides, or hold and release.

### 8c. Team play — `scenes/team/`

**Pitch:** the ball is in your hands and there are eight seconds left. Several short chances (3 to 6), each about 12 s.

- **Rugby union:** you run with the ball seen from behind and above. Sidestep by reading which foot the tackler plants,
  hand off with `alt`, pass left or right with the tabs just before contact. Touch down in the corner, then kick the
  conversion: aim, then stop two swinging lines. A tackle is a thump and a pile, never an injury joke.
- **Basketball:** one on one from the side of the court. Dribble, fake with `alt`: if the defender's weight shifts, go the
  other way or shoot. Hold and release at the top of the jump. Pass with a tab when they double up on you.
- **Handball:** charge the goal area, leap with `confirm`, hang in the air choosing the corner with a direction, release late.
  The keeper commits one way first if you wait, but wait too long and you land.

Teammates run into space and shout. Last chance is always the decider if scores are close. Opponents learn: use the same
move twice and they are waiting. **Score:** chances taken 70%, assists and good choices 30%. Metrics `scored`, `chances`.

## 9. The Room — interrogation (`interrogation_vetting`)

**Pitch:** an interview where your own earlier answers are the trap.

**Screen:** a table, one large face opposite, your own hands at the bottom of the frame. A clock, a jug, a tape machine or
laptop by decade. The face really reacts: eyes, brows, a pen that stops writing.

**How a conversation works:** the question appears as speech. Two to four replies float up as short thoughts, in your
own words, and fade if you hesitate; silence is a real answer. Pick one with a direction or a click. **What you say is
remembered.** Eight minutes later in their time: "You said you were alone. Who bought the second coffee?"

**The physical half:** your pulse. While speaking, hold the line steady by easing `confirm` in and out to follow your
breath. Lie and the line jumps; stay on it and the lie holds. Look away with left/right to buy time, but too often is a tell.

**Reading them:** they bluff too. A glance at the folder means they really have it; tapping it means they do not. Call a
bluff with `alt` and the whole room tilts your way. Get it wrong and they open the folder.

| Mode | Used by | Difference |
|---|---|---|
| **Police or vetting** | Spy entry, vetting, selection board | One patient interviewer, a second person who comes in halfway with the opposite manner |
| **Press room** | Press conference, interviews, feuds | Hands go up; choose who asks. The friendly one is not always friendly. Do not say a sentence that makes a headline: they appear as you speak |
| **The doorstep** | Paparazzi | Walk to the car through flashes. Face, words and pace; the picture taken when you slip is shown at the end |
| **Corridor deals** | Lobbying | Walk and talk with three waverers. Each wants something from `billClauses`; promise too much and two of them meet |

**Three acts:** pleasantries that quietly collect facts; the folder; then the last question, asked at the door with coat on.
**Writing:** at least 60 questions per mode group, built from pieces so names, places and times differ. Never use real
interrogation abuse. The player's rights exist: asking for a solicitor (or lawyer) is a real, respectable choice.

**Score:** 50% story intact, 30% what you gave away, 20% nerve. Fully truthful but clumsy still reaches 0.55.
**Attributes:** stress tolerance steadies the pulse, empathy makes tells clearer, memory pins your last two answers.
**Must still report:** metric `cleared` (1 or 0); incident `exposed` only if caught in a lie; `reputationDelta`.
**Moments to nail:** the pen stopping; realising the friendly small talk was the interview.

## 10. The Trial (`courtroom_trial`)

**Pitch:** the witness is lying, you can prove it, and twelve people are watching you decide when.

**Screen:** the courtroom from your table: witness box, judge, jury in two rows, all people. The jury is the score: they
lean in, look away, one writes notes. The person you must win over is visible.

**The heart of it:** a witness gives evidence line by line as speech. Move back and forth through what they said. When a
line does not fit something on your table, **stop them on that line** and hold up the thing that breaks it. Three to five
exhibits, each a picture you can turn over: a photo with a clock in it, a bus ticket, a shoe. At least one clue in every
case must be found **by looking**, not reading.

**Controls:** left/right through lines, up/down choose an exhibit, `confirm` challenge, `alt` ask them to say more (may
open a new line or let them recover). When the other side leads the witness, a short window opens: `confirm` to object.
Mouse: click the line, then the exhibit.

**Pressure:** the judge's patience, shown as posture: glasses off, pen down. Wild challenges spend it. The witness
cracks in stages: smooth, careful, sweating, silent.

| Mode | Used by | Difference |
|---|---|---|
| **Defence** | Your own trial, cases as a lawyer | Create doubt. An offer of a deal arrives in act two; taking it is honourable and gives `settled` |
| **Prosecution** | Brief from the other side | Build it: put events in order in front of the jury |
| **Tribunal** | Business and regulator cases | Three tired panel members instead of a jury; documents and dates |
| **Parole or appeal** | Parole board | No exhibits: honesty. They ask about the worst day. Glib answers close faces |

**Three acts:** an easy witness; the one who matters; a closing speech where you pick three things that happened in the
room and the jury reacts to each.
**Cases:** 12 hand-made cases minimum, 3 per mode, solvable and checked by a test that finds the contradiction. Use names
and clues from `context` as dressing. Period-correct: no CCTV or phone records before they existed.

**Score:** 60% jury, 25% challenges landed, 15% closing. **Attributes:** public speaking moves the jury more, intelligence
highlights one doubtful line per witness, stress tolerance adds judge patience.
**Must still report:** `verdict` (`acquitted`, `convicted`, `settled`; `paroled` or `denied` for parole),
`sentenceMultiplier`, `payoutMultiplier`, `reputationDelta`, metric `won` (1 or 0), incident `verdict_won` when won.
The verdict and `won` must always agree.
**Moments to nail:** holding up the ticket; the juror who has been against you all day putting their pen down.

## 11. The Table — negotiation (`negotiation`)

**Pitch:** a duel over one number, across a table, against someone who wants you to blink.

**Screen:** two people and a table. What is being bargained over is **really on it**: cash, keys, a contract, a guitar, a
diamond in a sock. Their share and yours are two piles that move.

**The heart of it:** a line runs down the middle. Push it towards them with a direction and **hold it there**; they lean,
stall or push back. Each person has a hidden walk-away point and gives real signs near it: a hand on the coat, a glance at
the door, a laugh that is too quick. Push past it and they stand up.

**Moves:** `confirm` make the offer. Hold still and say nothing: silence works, and the counter ticks loudly. `alt` play your
one or two cards (another buyer, a fact you found, a favour), drawn as objects you slide across. `back` tapped: stand up to
leave. It is a bluff, it works once, and sometimes they let you go.
Mouse: drag the line, click the cards.

**Six people to learn:** the Talker (fills every silence with a clue), the Stone (one tiny tell), the Friend (gives a gift
and wants it back), the Shouter (all noise, folds to calm), the Pro (mirrors you), the Desperate (you *can* take everything;
reputation remembers if you do).

| Mode | Used by |
|---|---|
| **The house** | Estate agent: two sides at once, seller in one room and buyer in the other |
| **The classroom** | Teacher: thirty children want something else. Bargain for ten minutes of quiet: eye contact, silence, one joke; never threats |
| **The deal** | Transfers, brand deals, endorsements, lawyers' settlements |
| **The audition** | Auditions and fundraisers: you are the thing on the table; show, then stop at the right time |
| **The back room** | Fence, corner, laundering, protection, syndicate table. A counterfeit note or short count to spot by looking. Menace is in the pauses, never graphic |

**Three acts:** sizing up; the twist (a phone rings, a rival arrives, the goods are not what was promised); the last offer,
one hand out, a slow five seconds.
**Score:** share won between their walk-away point and yours 70%, relationship 20%, nerve 10%. No deal is 0.2, or 0.5 if the
only deal left was worse than walking.
**Attributes:** charisma makes silences friendlier, assertiveness makes the line heavier for them, empathy sharpens tells.
**Must still report:** metrics `dealShare`, `rounds`; incident `deal_collapsed`.
**Moments to nail:** the silence; the handshake that takes half a second too long.

## 12. The Patient and the Motor — finding what's wrong (`diagnostic_puzzle`)

**Pitch:** listen, look and use your hands. The answer is there in front of you, not in a list.

**Screen:** a person on a bed, or a car with the bonnet up, large and detailed. You move a tool over it.

**Controls:** move the tool, `confirm` use it, tabs switch between three tools, `alt` ask or start it up. Mouse feels best:
the tool is the pointer.

**Doctor tools:** *hands* (press gently; they wince), *stethoscope* (real code-made heartbeat and breathing sounds change
as you move it, and are drawn as waves for anyone without sound), *light* (eyes, throat, rash).
**Mechanic tools:** *ear* (a stick to the engine block: knock, hiss, tick), *hands* (wobble, heat, a loose lead), *lamp* (a
leak you follow back uphill).

**The heart of it:** three or four signs on the body or engine, some obvious, one hidden, one misleading. Each narrows it
down on a sketch that fills in as you find things. Point at the culprit and **fix it with your hands**: bandage in a
spiral, set a splint, find the vein, swap the lead, tighten bolts in a star, set the timing by ear.

**People matter:** patients say what embarrasses them last. Ask at the right moment (after something kind) and you hear the
clue. A car's owner has "not touched it", next to a brand-new hammer mark.

**Three acts:** one clear case; one with a misleading sign; then two at once in a full corridor, where you decide who waits.
**Truth:** 14 medical and 14 car problems at least, all real, mild to serious, right for the decade. Doctors in 1950 have no
scanner; cars in 2020 have a laptop that is sometimes wrong. Nothing gory. No made-up cures. Never present it as advice.

**Score:** 50% right answers, 30% hands-on work, 20% bedside manner or a tidy job. A wrong answer can be put right at half
marks if you keep looking. **Attributes:** intelligence draws clues more clearly, coordination steadies hands, empathy opens
people up sooner. **Must still report:** metrics `solved`, `missed`; incident `complaint_filed` only for a serious miss.
**Moments to nail:** hearing the murmur under the heartbeat; the engine catching on the first turn.
**Extra if time allows:** the same patient comes back, better, with a cake.

## 13. The Floor — the market (`market_terminal`)

**Pitch:** ride the wave, get off before it breaks. One line, one button, real nerves.

**Screen:** before about 1986, a trading floor full of shouting people in jackets, hands up, paper falling. After that, one
huge living price line filling the screen with the world outside the window. Either way the price is a **line you ride**,
with a small you on it.

**Controls:** hold `confirm` to be in, let go to be out. `alt` doubles up (once per wave, frightening). Up/down switches
between two or three lines when there is time to breathe. Mouse: hold and release.

**The heart of it:** waves have a shape you can learn: a slow swell, a spike and drop, a fake-out, a cliff. The **people**
tell you first: the crowd leans before the price moves, one trader goes quiet before a crash, everyone buying at once is the
top. News lands as a headline with half a second of silence before the line reacts.

**Three acts:** gentle swells; the twist (rumour, power cut, a rival copying you); then the closing bell, everything fast,
where you can go home early with what you have or stay for one more.

| Mode | How `params` picks it | Difference |
|---|---|---|
| **Trade** | `deal: 'trade'` | As above |
| **Memecoin or wild asset** | memecoin skin | Bigger waves, a dev who may vanish. One clear warning before the floor drops |
| **Board meeting** | `deal: 'board'` | The line is the room's confidence. Each director leans in or out; choose when to speak and when to stop |
| **Listing day** | `deal: 'ipo'` | Orders fill a book like water in a glass. Raise the price and it drains; ring the bell at the right height |
| **Buying a firm or a stake** | `buyout`, `venture` | An auction: paddles, one rival who scratches an ear before giving up. Know when to put yours down |

**Score:** 55% money made against a fair target, 25% waves read well (out near the top), 20% worst drop avoided. Doing
nothing is 0.3. **Attributes:** mathematics steadies the line you see, analytical gives the crowd a clearer lean, stress
tolerance slows the last act slightly.
**Must still report:** metrics `returnPct`, `positionCount`, `fees`, `netWorth`, `controlStake`, `rugPulls`, with the same
meaning as in the current `logic.ts`. `returnPct` feeds real money: keep it between −50 and +50 and typical play within ±12.
**Moments to nail:** letting go one second before the cliff; the bell.

---

## 13a. Goal Rush — football moments (`swipe_moment`)

The old freehand swipe and charge controls were too hard to read and control. Keep the one-chance match interruption, but make
the decision clear: pick a gap, then shoot when the moving marker reaches the green timing window.

**On keys or pad:** left, up and right pick the gap; `confirm` takes the shot. **On mouse or touch:** click a gap, then click
the timing bar when the moving marker reaches green. The keeper starts in the middle and commits to one side, a defender
closes another, and the gap they leave is never labelled: you read it. Skill widens the timing window. A pass or cross uses the same quick controls and reports whether a teammate reaches it.

**Fair:** a late or missed chance produces a low result; pressing one button or mashing does not make a strong chance.
**Must still report:** `accuracy`, `power`, `outcome` and `ratingDelta` for the football resolver. The visible game remains
the `swipe_moment` registered module so old saves and the football bridge keep working.

## 13b. The Line — factory (`factory_conveyor`)

**Pitch:** you and the person next to you against a belt that does not care.

**Screen:** side view of the line, big enough to see hands. You stand at your station, your neighbour works beside you, the
foreman walks a gantry above. Goods for the year: biscuit tins, radios, circuit boards.
**Controls:** left and right move along your stretch; `confirm` does the job on what is in front of you, held for a big one;
`alt` throws a bad one in the scrap bin behind you; up helps your neighbour. Mouse: click the thing, flick it to the bin.
**The heart of it:** a rhythm you fall into, then a fault that breaks it. Bad goods look and sound wrong (a rattle, a lean, a
missing label); no words point them out. Three missed in a row piles up at the end of the belt, and the pile is on screen.
**Three acts:** learning the beat; the twist (the belt is turned up, your neighbour cuts a hand and you cover both stations, or
the foreman hides a dud to test you); then the last lorry, with everybody singing and the hooter about to go.
**Score:** 60% good work, 25% faults caught, 15% never letting it pile up. **Attributes:** coordination widens the beat, stamina
slows tiredness. **Must still report:** the current metrics and incidents, `machine_jam_injury` only when it happened.
**Moment to nail:** eight in a row, when the belt, the music and your hands are the same thing.
**Lab practical skin:** the bench instead of the belt: the same rhythm with flasks, a flame and a partner who drops things.

## 13c. The Load — packing (`placement_puzzle`)

**Pitch:** a van, a pavement, half an hour and somebody else's piano.

**Screen:** side view into the open back of a van, a shop window or a cargo hold, with you carrying the thing. Weight shows: a
wardrobe bends your knees, a lamp does not.
**Controls:** walk with left and right, up and down to raise and lower what you hold, `alt` to turn it, `confirm` to put it down or
pick it up. Mouse: drag, right-click to turn.
**The heart of it:** things **fall, slide and squash**. Heavy on the bottom, glass on top, and at the end you drive off and watch
the load go round the first corner. That corner is the score.
**Three acts:** the easy boxes; the twist (rain, a parking warden, the customer brings out a grandfather clock); then the last awkward
piece with no room left, and the drive.
**Score:** 50% arrived whole, 30% all aboard, 20% time. **Attributes:** strength slows the wobble, spatial sense (analytical) shows
the balance line. **Skins:** a removals van, a shop window (the crowd outside is the test, no drive), typesetting in a tray (letters
slide if the line is loose), a circuit board, a cargo hold in a swell. **Must still report:** the current metrics.
**Moment to nail:** the clock leaning, leaning, and stopping.

## 13d. The Dark — electrics (`node_logic`)

**Pitch:** the lights are out, everybody is waiting, and one of these wires is live.

**Screen:** a cutaway of the building seen from the side: a tenement, a theatre, a substation, a server floor. You walk through it with
a torch. Rooms you fix light up, and the people in them cheer, cook, dance or go back to arguing.
**Controls:** walk and climb with the four directions, `confirm` to work on a box, `alt` to touch it with the tester first. Mouse:
click where to go, click the box.
**The heart of it:** follow the dead stretch back to the break. At each box, wires carry a hum you can hear and a flicker you can see.
Test, switch off, join, switch on. Skip the test and it may bite: a jump, a bang, three seconds lost, never gore.
**Something pushes back:** load. Light too much from one line and it glows, then trips, and that floor goes dark again.
**Three acts:** one floor; the twist (someone plugs in a heater, the stage lights are due up in thirty seconds, the rain gets in); then
bringing the whole building back before the clock, floor by floor, and the last big switch.
**Score:** 60% rooms lit at the end, 25% no trips or shocks, 15% time. **Attributes:** analytical shows which way current runs,
coordination steadies the join. **Must still report:** the current metrics and incidents, injuries only when they happened.
**Moment to nail:** the whole street coming on at once.

---

## 14. After the games land (Claude Code does this, not the builders)

Until then these activities keep today's routes. On merge:

| Activity | Goes to |
|---|---|
| Laundering, fraud, fence, the corner, syndicate table, protection | The Table |
| Car theft, smuggling, supply line | The Run |
| Shoplifting, mugging, burglary, robberies, heists, prison escape, first drop | The Break-In |
| Prison appeal | The Trial |
| Lawyer | The Trial |
| Fame's big match, pre-season, the athlete job | Match play |

Nurses, clerks, analysts, programmers, journalists and coaches get story shifts instead (`content/events/hard_shifts.yaml`),
and army tours and spy assignments a story part-way through (`mission_stories.yaml`). Army courses and writing a book
settle on ability.

## 15. Review

Claude Code plays each branch with keys, pad mapping and mouse, records every act, runs the bots, and scores fit and fun
out of 10 against §1 and §2. **Below 7 on either goes back with notes.**
