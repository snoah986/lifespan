/**
 * Two bad minutes (milestone 3 of docs/LIVING_CITY.md): three quick decisions against a clock that the player can slow
 * down or stop. Rules: systems/ordinary/emergency.ts. {n} is somebody you know; {he} {him} {his} are theirs.
 * What works here is what works in life: ring first, stay low in smoke, do not go into moving water.
 */
export interface FastWay { id: string; label: string; good: number; text: string; hurt?: number }
export interface Emergency {
  id: string;
  title: string;
  /** Only by the river. */
  river?: true;
  /** Last year it could happen: town gas had carbon monoxide in it. */
  to?: number;
  /** The person can die of it. */
  grave?: true;
  steps: readonly { line: string; ways: readonly FastWay[]; frozen: string }[];
  well: string;
  badly: string;
}
export const EMERGENCIES: readonly Emergency[] = [
  { id: 'fire', title: 'Smoke on the stairs', steps: [
    { line: 'It is ten past three in the morning. There is smoke coming under your door, and it is quite quiet.', frozen: 'You stand there in your bare feet. The smoke comes up to your knees.', ways: [
      { id: 'feel', label: 'Put your hand flat on the door', good: 2, text: 'It is cool. You open it a little. The stairs are grey, and there is a glow two floors down.' },
      { id: 'open', label: 'Throw the door open', good: -1, hurt: 6, text: 'The whole of the stairs comes in at once.' },
      { id: 'pack', label: 'Look for your papers', good: -2, text: 'You find the gas bill, and a warranty for a kettle.' } ] },
    { line: '{n} lives upstairs. You can hear {him} coughing. You cannot see the ceiling.', frozen: 'The coughing goes on, and then it goes on less.', ways: [
      { id: 'low', label: 'Go up on your hands and knees', good: 2, hurt: 4, text: 'There is a foot of clean air at the bottom of everything. You had not known that. You follow the skirting board to {his} door.' },
      { id: 'run', label: 'Run up, holding your breath', good: 0, hurt: 14, text: 'You get there. You had thought that you could hold your breath for longer.' },
      { id: 'shout', label: 'Shout up to {him} to get to a window', good: 1, text: 'You hear the window go up, and {n} shouting your name down into the street.' } ] },
    { line: 'You are both on the landing. It is hot. The stairs go down into something orange. Behind you there is a room with a window, and a door that shuts.', frozen: 'You look at the stairs, and the stairs look at you.', ways: [
      { id: 'shut', label: 'Shut the door, put a wet coat along the bottom, and wave', good: 3, text: 'You wave a pillowcase. It feels extremely foolish. Then there is a ladder with a face at the top of it.' },
      { id: 'down', label: 'Go down through it', good: -2, hurt: 25, text: 'It is eleven steps. You will be able to describe every one of them for the rest of your life.' },
      { id: 'jump', label: 'Jump', good: -1, hurt: 22, text: 'It is a shrub, mostly.' } ] },
  ], well: 'You and {n} sit on the kerb in one blanket. Somebody’s cat walks out of the front door, not hurrying.', badly: 'They got {n} out. {He} was in hospital until the spring. You still wake up at ten past three.' },

  { id: 'collapse', title: '{n} is on the floor', grave: true, steps: [
    { line: 'You are half-way through a sentence, and {n} has slid down the wall. {His} eyes are open. {He} does not seem to be breathing.', frozen: 'You say {his} name. You say it again. You are very clearly aware of a tap dripping.', ways: [
      { id: 'ring', label: 'Send somebody to ring for an ambulance, now', good: 3, text: 'You point at one person, and say, “You.” They run.' },
      { id: 'water', label: 'Get {him} some water', good: -2, text: 'You fill a glass. You will never know why you waited for it to run cold.' },
      { id: 'sit', label: 'Try to sit {him} up', good: -1, text: '{He} is much heavier than you had thought, and slides back down.' } ] },
    { line: '{n} is flat on {his} back. {He} makes a sound like a gate. It is not a breath.', frozen: 'You wait, to see if it will make the sound again.', ways: [
      { id: 'press', label: 'Hands in the middle of {his} chest, and push, hard and fast', good: 3, text: 'You had not known that it would be so hard to do. Something clicks. You keep going. You are counting out loud, in your mother’s voice.' },
      { id: 'pulse', label: 'Look for a pulse', good: -1, text: 'You find one. It is your own.' },
      { id: 'slap', label: 'Slap {his} face', good: -2, text: 'It is something that people do in films.' } ] },
    { line: 'It has been six minutes. Your arms have stopped belonging to you. Nobody has come.', frozen: 'You sit back on your heels, only for a moment.', ways: [
      { id: 'swap', label: 'Shout for somebody to take over, and do not stop till they do', good: 3, text: 'It is a boy of about fifteen. He is very good at it. He learnt it on a rubber woman, he says, at school.' },
      { id: 'on', label: 'Go on by yourself', good: 1, hurt: 3, text: 'You go on. It is not hard enough any more, and you know it, and you go on.' },
      { id: 'stop', label: 'Stop', good: -4, text: 'It is very quiet.' } ] },
  ], well: 'Four days later {n} opens one eye, and asks you why {his} ribs hurt, and you say that you have no idea.', badly: 'They were very kind, and very quick, and it did not make any difference. One of them washed up the glass.' },

  { id: 'lost', title: 'A child has gone', steps: [
    { line: 'You are at the market with {n}, who is looking after a small niece. {He} looks round. “She was holding my coat,” {he} says.', frozen: 'You both look at the coat.', ways: [
      { id: 'stay', label: 'Tell {n} to stay exactly where {he} is', good: 2, text: 'A lost child comes back to where it was. Somebody has to be there.' },
      { id: 'both', label: 'Both run, in different directions', good: 0, text: 'Now there are three of you lost.' },
      { id: 'wait', label: 'Wait. She will turn up', good: -2, text: 'You wait. The market is suddenly full of small red coats, and none of them is hers.' } ] },
    { line: 'There is the road on one side, and the canal on the other, and four hundred people in between.', frozen: 'You cannot choose, so you stand in the middle, turning round.', ways: [
      { id: 'canal', label: 'Go to the water first', good: 3, text: 'There is nothing there. There is a duck. You had not breathed since the cheese stall.' },
      { id: 'shout', label: 'Get up on a crate, and shout what she is wearing', good: 2, text: 'The whole market stops. You had not known that it could. Then four hundred people all look down.' },
      { id: 'police', label: 'Go to find a police officer', good: 1, text: 'He gets out a notebook, and asks you how to spell it.' } ] },
    { line: 'A man is walking off towards the road, holding the hand of a girl in a red coat. She does not look unhappy. You can only see the backs of them.', frozen: 'They go round the corner.', ways: [
      { id: 'name', label: 'Shout her name', good: 3, text: 'She turns round. So does he. He has been taking her from stall to stall, he says, asking whose she is.' },
      { id: 'tackle', label: 'Run at him', good: 0, hurt: 5, text: 'He is a retired bus driver, and has been asking everybody whose she is. You help him to find his teeth.' },
      { id: 'sure', label: 'Get closer, to be sure', good: -1, text: 'You follow them for two streets, before you see that it is a different girl, with her father.' } ] },
  ], well: 'She had been under the hat stall the whole time, or she says that she had. {n} will not let go of her hood until she is about nineteen.', badly: 'She was found, at half past nine that night, in the next district, eating chips. {n} has not been the same with crowds since, or with you.' },

  { id: 'flood', title: 'The river is in the road', river: true, steps: [
    { line: 'It came up through the drains first, and now it is over the kerb. It is brown, and it is moving. {n} is in the basement flat.', frozen: 'You watch a dustbin go past, quite slowly, with its lid on.', ways: [
      { id: 'knock', label: 'Bang on {his} window', good: 3, text: '{n} pulls back the curtain, and sees your shoes, and the water round them.' },
      { id: 'power', label: 'Find the switch for the electricity first', good: 2, text: 'It is in a cupboard, behind an ironing board. The whole house goes dark, and is suddenly much safer.' },
      { id: 'car', label: 'Move your car', good: -2, text: 'You get it as far as the corner. It is quite a good boat.' } ] },
    { line: '{n}’s door opens inwards, and there are three feet of water leaning on it. You can hear {him} pushing from the wrong side.', frozen: 'The water finds the letter-box.', ways: [
      { id: 'window', label: 'Break the window, from the top', good: 3, hurt: 3, text: '{n} comes up out of it on a chest of drawers, holding a photograph and a hairdryer.' },
      { id: 'push', label: 'Push the door', good: -1, text: 'You are pushing against the river. It does not notice.' },
      { id: 'boat', label: 'Go to find somebody with a boat', good: 0, text: 'There is a man with one. He is doing the other side of the street first.' } ] },
    { line: 'You are both out. There is a man on the far side, holding on to a lamp-post, and shouting. The road between you is up to your waist, and fast.', frozen: 'He goes on shouting. Then he stops, to save his breath.', ways: [
      { id: 'rope', label: 'Throw him a line, and stay where you are', good: 3, text: 'It is a washing line, with a sock still on it. He holds on to the sock.' },
      { id: 'wade', label: 'Wade across to him', good: -2, hurt: 20, text: 'It takes your feet away in one second. You meet him at the lamp-post. Now there are two of you shouting.' },
      { id: 'tell', label: 'Shout to him to hold on, and ring', good: 2, text: 'You shout to him for eleven minutes, about football. He tells you afterwards that he hates football.' } ] },
  ], well: 'When it goes down there is a line on every house, and mud in every drawer. {n} is upstairs with you, in your pyjamas, making toast.', badly: 'They got everybody out, in the end. {n} went to live with a sister, inland. The line is still on the wall, higher than your head.' },

  { id: 'gas', title: 'That smell', to: 1974, steps: [
    { line: 'You have come to see {n}. {He} does not answer. There is a strong smell of gas on the landing, and the light in the hall is off.', frozen: 'You smell it again, to make certain.', ways: [
      { id: 'dark', label: 'Leave the light off, and open every window', good: 3, text: 'You go round by feel. The cold comes in, and the smell goes out past you.' },
      { id: 'light', label: 'Put the light on, to see', good: -4, hurt: 24, text: 'There is a blue flash, very pretty, and then you are sitting down in a different room.' },
      { id: 'bell', label: 'Ring the bell again', good: -2, hurt: 4, text: 'It is an electric bell. You think about that a good deal, afterwards.' } ] },
    { line: '{n} is asleep in the chair, and has gone a bright, healthy pink. {He} will not wake up.', frozen: 'You think how well {he} looks.', ways: [
      { id: 'drag', label: 'Drag {him} out into the air', good: 3, hurt: 2, text: 'You go backwards, with your arms under {his}. {His} slippers stay behind, side by side.' },
      { id: 'shake', label: 'Shake {him}', good: -1, text: '{His} head goes from side to side. You are starting to have a headache yourself.' },
      { id: 'tap', label: 'Look for the tap on the pipe', good: 1, text: 'It is behind the cooker, and it turns. The hissing stops. You had not noticed that there was hissing.' } ] },
    { line: 'You are both on the front step. The people next door have come out to look. One of them has a cigarette in his mouth, and is feeling for his matches.', frozen: 'He finds them.', ways: [
      { id: 'no', label: 'Shout “Gas!”, and knock it out of his hand', good: 3, text: 'He is very angry, for about one second.' },
      { id: 'polite', label: 'Ask him if he would mind not', good: 0, text: '“Mind not what?” he says, with the match in his hand. His wife blows it out.' },
      { id: 'move', label: 'Get everybody across the road', good: 2, text: 'You had not known that you had that voice.' } ] },
  ], well: '{n} is sick in a flower-bed, and then asks for {his} slippers. The man from the gas looks at the pipe, and whistles.', badly: '{n} came home after a month. {He} is very nearly the same. {He} calls you by your brother’s name now, and you do not have a brother.' },
];
