/**
 * What is going on with the people around you (milestone 2 of docs/LIVING_CITY.md): stories that are theirs, and go on
 * whether or not you do anything. Each has three parts, a few months apart, and one of two ends. What you do, once in
 * each part, makes the good end likelier, or not. Rules: systems/ordinary/lives.ts.
 *
 * {n} {full} {he} {him} {his} {He} {His} are the person; {m} is the other person, where there is one.
 */
export interface LifeWay {
  id: string;
  label: string;
  hint: string;
  /** How far it moves things towards the good end, in hundredths. Can be the wrong thing to have done. */
  push: number;
  text: string;
  /** Weeks of average pay. */
  cost?: number;
  stress?: number;
  happy?: number;
  liking?: number;
  otherLiking?: number;
}
export type After = 'dies' | 'leaves' | 'jail' | 'closer' | 'gone_quiet';
export interface LifeEnd { text: string; happy?: number; stress?: number; liking?: number; favour?: number; grudge?: number; otherLiking?: number; job?: string; after?: After; /** You get back what you put in, times this. */ gift?: number }
export interface LifeStory {
  id: string;
  title: string;
  who: 'friend' | 'sibling' | 'family' | 'colleague' | 'anyone';
  ages: readonly [number, number];
  /** Needs a second person you know. */
  pair?: true;
  needs?: 'mother';
  odds: number;
  parts: readonly { line: string; ways: readonly LifeWay[] }[];
  good: LifeEnd;
  bad: LifeEnd;
}
export const LIVES: readonly LifeStory[] = [
  { id: 'drink', title: '{n}, and the glass behind the toaster', who: 'anyone', ages: [28, 66], odds: 0.3, parts: [
    { line: '{n} is very funny at the moment, and is always the last to leave. There was a glass behind {his} toaster at ten in the morning.', ways: [
      { id: 'say', label: 'Say that you saw the glass', hint: '{He} will not thank you for it.', push: 14, liking: -10, text: '“What glass?” says {n}. You both look at the toaster for some time.' },
      { id: 'laugh', label: 'Laugh, and let it go', hint: 'It was only a glass.', push: -6, liking: 4, text: 'You laugh. {n} looks so grateful that you wish you had not.' } ] },
    { line: '{n} has lost the job. {He} says that it was cuts. {He} has rung you at three in the morning, twice, to sing.', ways: [
      { id: 'go', label: 'Go and get {him} when {he} rings', hint: 'In your coat, over your pyjamas.', push: 16, stress: 5, liking: 12, text: '{n} is sitting on the kerb outside a carpet shop. {He} is asleep before you have found the seat belt.' },
      { id: 'money', label: 'Lend {him} some money', hint: 'It is for the rent, {he} says.', push: -12, cost: 2, liking: 8, text: 'It is not for the rent.' },
      { id: 'stop', label: 'Stop picking up the telephone', hint: 'You have work in the morning.', push: -4, liking: -12, happy: -4, text: 'It rings eleven times. You count them. After that you turn it to face the wall.' } ] },
    { line: '{n} is in a hospital bed, yellow, and very polite to everybody. The doctor has told {him} that it is one or the other now.', ways: [
      { id: 'room', label: 'Give {him} your spare room for a while', hint: 'With nothing in the house, not even the sherry for the trifle.', push: 24, stress: 9, liking: 20, text: '{He} shakes for nine days. On the tenth {he} mends your gate, badly, and stands there looking at it.' },
      { id: 'meet', label: 'Sit next to {him} at the first meeting', hint: 'Plastic chairs, and a biscuit.', push: 18, liking: 14, text: '{n} says {his} name. Forty people say it back. You had not known that you were going to cry.' },
      { id: 'flowers', label: 'Send flowers', hint: 'You are busy.', push: 0, text: 'The nurse takes them away. It is the water, she says. They drink the water.' } ] },
  ], good: { text: '{n} gives you a small brass coin with a number on it. It is a year. {He} says that you can keep it, {he} is going to get another one.', happy: 10, liking: 30, favour: 14, after: 'closer' }, bad: { text: 'It was a Tuesday. Somebody had to go through {his} pockets, and there was a list in one of them, of people to say sorry to. You were the second.', happy: -14, stress: 10, after: 'dies' } },

  { id: 'match', title: '{n} has met somebody', who: 'anyone', ages: [21, 60], odds: 0.42, parts: [
    { line: '{n} has met somebody. It has been five weeks, and {he} says “we” now. We do not like cheese. {n} used to love cheese.', ways: [
      { id: 'meet', label: 'Have them both to supper', hint: 'See for yourself.', push: 8, liking: 5, text: 'The new one answers all the questions that you ask {n}. The new one is very charming. There is no cheese.' },
      { id: 'tease', label: 'Tease {him} about the cheese', hint: 'It is only a joke.', push: 3, text: '{n} laughs, and then looks over {his} shoulder.' } ] },
    { line: '{n} has stopped coming to things. When you do see {him} {he} has a scarf on indoors, and keeps {his} telephone where it can be seen from across the room.', ways: [
      { id: 'ask', label: 'Ask {him}, with nobody else there', hint: 'And do not say what you think.', push: 18, liking: 8, text: '“It is fine,” says {n}. And then, at the door, not looking at you: “What if it was not fine?”' },
      { id: 'tell', label: 'Tell {him} to leave', hint: 'Somebody has to say it.', push: -6, liking: -14, text: '{n} says that you have never been happy for {him}. You can hear whose words they are.' },
      { id: 'key', label: 'Give {him} your key, and say nothing', hint: 'It is only a key.', push: 22, liking: 10, text: '{n} puts it in {his} shoe.' } ] },
    { line: 'It is a quarter to two in the morning. {n} is on your step with a carrier bag, and one shoe, and a car is going slowly up and down the road.', ways: [
      { id: 'in', label: 'Pull {him} in, and lock the door', hint: 'And ring the police.', push: 26, stress: 9, liking: 25, text: 'The car stops, and starts, and stops. Then there are blue lights on your ceiling. {n} asks if you have any cheese.' },
      { id: 'talk', label: 'Go out and talk to the car', hint: 'Somebody ought to.', push: 6, stress: 14, liking: 14, text: 'The window comes down. He is quite charming about it. You will hear that voice for some years.' },
      { id: 'home', label: 'Say that they should both sleep on it', hint: 'It is very late.', push: -26, liking: -30, happy: -8, text: '{n} says, “Yes, of course, sorry,” and goes back down the steps, and gets into the car.' } ] },
  ], good: { text: '{n} has a flat of {his} own, with four locks and a cat. {He} has you round. It is all cheese.', happy: 10, liking: 35, favour: 16, after: 'closer' }, bad: { text: 'They have moved, to somewhere a long way off. There is a card at Christmas, in the other one’s handwriting. “We are very happy.”', happy: -9, liking: -10, after: 'gone_quiet' } },

  { id: 'shop', title: '{n} is going to open a shop', who: 'friend', ages: [25, 58], odds: 0.36, parts: [
    { line: '{n} is going to open a shop, and sell nothing but lamps. {He} has drawn it on the back of a gas bill. {He} has never looked so well.', ways: [
      { id: 'sums', label: 'Go through the sums with {him}', hint: 'All of them. With a pencil.', push: 16, liking: 2, text: 'There are eleven months in {his} year. You put the other one in. {n} goes white, and then finds a cheaper street.' },
      { id: 'in', label: 'Put some money in', hint: 'For a tenth of it.', push: 14, cost: 6, liking: 14, text: '{n} writes it on a napkin, and you both sign the napkin.' },
      { id: 'no', label: 'Tell {him} to keep the job', hint: 'It is a good job.', push: -8, liking: -12, text: '{n} folds up the gas bill, and says that you are probably right, and hands in {his} notice on the Monday.' } ] },
    { line: 'The lamp shop has been open for eight months. It is beautiful, and there is nobody in it. {n} dusts it every morning.', ways: [
      { id: 'saturday', label: 'Work there on Saturdays, for nothing', hint: 'You could learn about lamps.', push: 16, stress: 4, liking: 14, text: 'You sell one. You both watch it go all the way down the street.' },
      { id: 'mend', label: 'Say that people have lamps, and that they break', hint: 'Mending is a business too.', push: 22, liking: 4, text: '{n} puts a card in the window. By Friday there are nineteen lamps on the floor, and none of them work.' } ] },
    { line: 'The bank wants its money by the end of the month. {n} has not told anybody at home. {He} has told you, in the back, sitting on a box.', ways: [
      { id: 'pay', label: 'Lend {him} enough for the bank', hint: 'You might see it again.', push: 24, cost: 9, liking: 20, text: '{n} counts it twice, and then has to go and stand in the lavatory for a bit.' },
      { id: 'home', label: 'Go with {him} to tell them at home', hint: 'It might be the worst of it over.', push: 12, liking: 14, stress: 4, text: 'There is shouting, and after that there is soup. It turns out that there was some money in a teapot.' },
      { id: 'close', label: 'Tell {him} to close it, while there is something left', hint: 'It is what you would do.', push: -14, liking: -6, text: '{n} nods for some time. {He} asks if you would like a lamp.' } ] },
  ], good: { text: 'There are two shops now, and a van with {his} name on it. Your own lamp was free, and has never once worked.', happy: 8, liking: 20, favour: 14, job: 'shopkeeper', gift: 1.3 }, bad: { text: 'The lamps went for a pound each, on a wet Thursday. {n} drives a bus. {He} always looks into the windows, going by, to see who has got one.', happy: -5, liking: -4, job: 'bus driver' } },

  { id: 'fallout', title: '{n} and {m} are not speaking', who: 'friend', ages: [18, 80], pair: true, odds: 0.38, parts: [
    { line: '{n} and {m} are not speaking. It was about a chair. {n} says that it was not about a chair.', ways: [
      { id: 'n', label: 'Say that {n} is right', hint: 'You heard it from {n} first.', push: -8, liking: 14, otherLiking: -18, text: '{n} squeezes your arm. By the evening {m} has heard what you said, with some extra.' },
      { id: 'm', label: 'Say that {m} is right', hint: 'It was {m}’s chair.', push: -8, liking: -18, otherLiking: 14, text: '{m} says that at least somebody has some sense. {n} has taken you off the list for the summer.' },
      { id: 'none', label: 'Say that you like them both', hint: 'Neither of them will like it.', push: 10, liking: -3, otherLiking: -3, text: 'They each tell you, separately, that you are no help at all.' } ] },
    { line: 'You are asked to two parties, on the same night. One is {n}’s. One is {m}’s. They are on the same street.', ways: [
      { id: 'both', label: 'Go to both, and run', hint: 'It is a long street.', push: 10, stress: 7, text: 'You meet eleven other people running the other way.' },
      { id: 'one', label: 'Go to {n}’s', hint: 'You have known {him} longer.', push: -10, liking: 10, otherLiking: -16, text: 'It is a good party. Through the wall, you can hear the other one, which sounds better.' },
      { id: 'home', label: 'Stay in, and tell them both why', hint: 'In the same letter.', push: 18, liking: -4, otherLiking: -4, text: 'You send the same letter to both. Neither party is much good, you hear. Everybody was looking at the door.' } ] },
    { line: '{m} is ill. It is nothing much, they say, but it is not nothing. {n} has asked you, looking at something else, how {m} is.', ways: [
      { id: 'take', label: 'Put {n} in the car, and drive there', hint: 'Do not say where you are going.', push: 30, stress: 4, text: '{n} works it out at the second roundabout, and does not say anything, and does not get out.' },
      { id: 'say', label: 'Tell {him} the truth about it', hint: 'And leave it to {him}.', push: 12, text: '{n} says, “Oh,” and then, “Well,” and then goes to look for {his} shoes.' },
      { id: 'fine', label: 'Say that {m} is fine', hint: 'You are tired of it.', push: -16, text: '“Good,” says {n}. {He} had got as far as picking up {his} coat.' } ] },
  ], good: { text: '{n} and {m} are laughing in somebody’s kitchen, so hard that they have to hold on to each other. Nobody can tell you what is funny. It is about a chair.', happy: 10, liking: 15, otherLiking: 15, favour: 6 }, bad: { text: 'They never speak again. You find that you have two of everything: two birthdays, two Christmases. Everybody is slightly less themselves at both.', happy: -6, liking: -5, otherLiking: -5 } },

  { id: 'cards', title: '{n} owes some people', who: 'sibling', ages: [19, 55], needs: 'mother', odds: 0.32, parts: [
    { line: '{n} has a new coat, and has paid for everybody. {He} has a system. It is something to do with the third race.', ways: [
      { id: 'ask', label: 'Ask what {he} has lost', hint: 'Not what {he} has won.', push: 14, liking: -6, text: '{n} starts to tell you, and gets as far as the number, and stops.' },
      { id: 'bet', label: 'Put something on as well', hint: 'It is only once.', push: -14, liking: 10, cost: 0.3, text: 'It wins. That is the worst thing that could have happened.' } ] },
    { line: 'The coat has gone. So have your mother’s earrings. {n} was the only one who knew where they were kept.', ways: [
      { id: 'back', label: 'Find them, and buy them back', hint: 'There are three pawn shops. {n} will be standing outside one of them.', push: 10, cost: 2, liking: 6, text: 'They are in the second one, in the window, on a small velvet ear.' },
      { id: 'tell', label: 'Say it out loud, at Sunday lunch', hint: 'In front of everybody.', push: 16, liking: -20, stress: 6, text: 'Nobody picks up a fork. {n} says, “It was only until the third race.” Your mother had known since the Tuesday.' },
      { id: 'quiet', label: 'Say that you had moved them', hint: 'And let nobody look at {n}.', push: -12, liking: 8, stress: 3, text: '{n} looks at you, across the potatoes, with such love that it frightens you.' } ] },
    { line: 'There are two men in {n}’s kitchen, and they have made themselves some toast. They would like it by Friday. {n} is quite cheerful. {He} has a feeling about Thursday.', ways: [
      { id: 'pay', label: 'Pay them, and make {him} give you {his} wages', hint: 'All of them, every week, for two years.', push: 26, cost: 10, liking: -4, text: '{n} hands you the envelope every Friday, like a boy. In the second year {he} starts to look you in the eye.' },
      { id: 'police', label: 'Ring the police about the toast', hint: 'The men might tell them some things about {n}.', push: 10, liking: -10, stress: 6, text: 'The police are very interested in the men. They are also a little interested in {n}.' },
      { id: 'no', label: 'Say that it is {his} toast', hint: 'You have bought the earrings twice.', push: -20, liking: -18, happy: -6, text: 'You go home. You keep the radio on all evening, and listen to it for {his} name.' } ] },
  ], good: { text: '{n} walks past the window with the screens in it, and keeps walking, and comes and tells you, as if {he} had been to the moon.', happy: 9, liking: 20, favour: 16 }, bad: { text: '{n} did a stupid thing, in a petrol station, with a cucumber in a bag. It was in the paper. The judge asked about the cucumber.', happy: -8, stress: 6, after: 'jail' } },

  { id: 'letter', title: '{n} has not opened the letter', who: 'family', ages: [48, 84], odds: 0.4, parts: [
    { line: 'There is a letter on {n}’s shelf, from the hospital, with the clock standing on it. The postmark is seven weeks old.', ways: [
      { id: 'open', label: 'Open it for {him}', hint: '{He} would have to be sitting down.', push: 20, liking: 4, text: 'They would like to see {him}. They had liked to see {him} five weeks ago. {n} says that {he} had thought it was about the car park.' },
      { id: 'point', label: 'Say that there is something under the clock', hint: 'And leave it at that.', push: 8, text: '“It keeps it level,” says {n}.' },
      { id: 'leave', label: 'Say nothing', hint: 'It is {his} letter.', push: -14, text: 'You drink your tea. The clock is four minutes fast.' } ] },
    { line: 'It has a name now, and there is something they can do about it. {n} would rather not. {He} has the tomatoes to think of.', ways: [
      { id: 'tom', label: 'Say that you will do the tomatoes', hint: 'Every day, until {he} is back.', push: 22, liking: 14, stress: 4, text: '{n} writes it all out for you, on four sheets of paper. The last line is “Talk to them. Not about me.”' },
      { id: 'row', label: 'Shout at {him}', hint: 'You are frightened.', push: 6, liking: -8, stress: 5, text: 'You have never shouted at {him} before. {n} is quite interested. “You sound like my mother,” {he} says.' } ] },
    { line: 'They are doing it on Wednesday, at eight. {n} says that nobody need come. {He} has said so nine times.', ways: [
      { id: 'come', label: 'Be there at seven', hint: 'With the good flask.', push: 14, liking: 22, text: '{n} pretends to be annoyed, and holds on to your sleeve all the way to the doors.' },
      { id: 'work', label: 'Ring at lunchtime', hint: 'You have used up all your days.', push: 0, liking: -8, happy: -4, text: 'You ring at noon, and at ten past, and at quarter past. Somebody says that they will ask somebody.' } ] },
  ], good: { text: '{n} is on {his} knees in the earth, being rude about what you have done to the tomatoes.', happy: 12, liking: 18, after: 'closer' }, bad: { text: '{n} went in {his} sleep, on the Sunday. In the autumn you find that you have eleven jars of something, all labelled, in {his} writing, with next year on them.', happy: -16, stress: 9, after: 'dies' } },

  { id: 'baby', title: '{n} has not told anybody yet', who: 'sibling', ages: [18, 38], odds: 0.6, parts: [
    { line: '{n} is going to be a parent, and has not told anybody yet. {He} has told you, in the queue at the chemist, because you were there.', ways: [
      { id: 'glad', label: 'Be glad', hint: '{He} is watching your face.', push: 16, liking: 14, text: 'You are glad. {n} lets out a breath that {he} has been holding since Thursday, and buys a comb.' },
      { id: 'how', label: 'Ask how {he} will manage', hint: 'It is a fair question.', push: -8, liking: -10, text: '“I do not know,” says {n}. “I thought that you might say something else first.”' } ] },
    { line: 'It came early, and is the size of a loaf. {n} is living at the hospital, and eating out of a machine.', ways: [
      { id: 'sit', label: 'Take a turn beside the glass box', hint: 'At night, so that {n} can sleep.', push: 18, stress: 6, liking: 22, text: 'You put one finger in through the hole, and it is held on to, extremely hard, until six in the morning.' },
      { id: 'food', label: 'Bring real food, every day', hint: 'Even if nobody eats it.', push: 10, cost: 0.4, liking: 12, text: '{n} eats a whole pie standing up, and has no memory of it.' } ] },
    { line: 'They are home. Nobody has slept for some months. {n} has rung to ask you, quite calmly, whether babies are supposed to be this loud, and has not hung up.', ways: [
      { id: 'over', label: 'Go over, and send {him} to bed', hint: 'You will be sick on.', push: 20, stress: 5, liking: 20, text: 'You walk up and down for five hours, singing the only thing that you know, which is an advertisement for soap.' },
      { id: 'tips', label: 'Tell {him} that it gets easier', hint: 'You read it somewhere.', push: -6, liking: -4, text: '“When?” says {n}.' } ] },
  ], good: { text: 'It can say your name. It says it wrong, and that is your name now.', happy: 14, liking: 20, favour: 10, after: 'closer' }, bad: { text: '{n} moved in with a cousin for a bit, with the pram and the machine that hums. It has been a year. Nobody calls it a bit any more.', happy: -3, stress: 3 } },

  { id: 'secret_life', title: 'The other side of {n}', who: 'colleague', ages: [30, 60], odds: 0.45, parts: [
    { line: '{n} at work leaves at four on the dot each Wednesday, and will not say where. You saw {him} last night coming out of a lift, in a hotel, in sequins and a cape.', ways: [
      { id: 'nothing', label: 'Say good morning, as usual', hint: 'It is not your cape.', push: 14, liking: 8, text: '“Good morning,” says {n}, and waits. You ask {him} for the stapler. {n} hands it to you as if it were a medal.' },
      { id: 'joke', label: 'Mention capes', hint: 'In the kitchen, with other people there.', push: -16, liking: -22, text: 'Everybody laughs. {n} laughs too. {He} washes up {his} mug, and dries it, and takes it home.' } ] },
    { line: '{n} sings, it turns out, and is astonishing. There is a photograph going round the office. Your boss has asked if anybody knows anything about it.', ways: [
      { id: 'me', label: 'Say that it is a cousin of yours', hint: 'Your boss is not very bright.', push: 14, liking: 20, stress: 4, text: '“She ought to be on the stage, your cousin,” says your boss. {n} has to go and stand in the stationery cupboard.' },
      { id: 'tell', label: 'Say that it is {n}, and that {he} is wonderful', hint: 'You mean it well.', push: -6, liking: -14, text: 'It was not yours to say. You see that at exactly the moment that you have said it.' },
      { id: 'shrug', label: 'Shrug', hint: 'Somebody else can.', push: 0, text: 'You shrug. Somebody else does not.' } ] },
    { line: '{n} has been offered a week at a real theatre, with {his} own name outside, in lights. It would mean everybody knowing. {He} has not slept.', ways: [
      { id: 'front', label: 'Buy the whole front row', hint: 'And fill it.', push: 24, cost: 1.2, liking: 24, text: 'You fill it with the whole of accounts. Even your boss is there. Between them they know all the words.' },
      { id: 'safe', label: 'Say that it is a good job, with a pension', hint: 'It is.', push: -18, liking: -6, text: '“It is a very good pension,” says {n}, and looks at {his} hands.' } ] },
  ], good: { text: '{n} has left. There is a poster of {him} at the bus stop, nine feet high. Every Wednesday, at four, somebody at work puts down their pen and says, “Curtain up.”', happy: 9, liking: 20, favour: 12, job: 'singer' }, bad: { text: '{n} stays until {he} is sixty-five, and is given a clock. At the party somebody puts on a record. {He} stands there with a paper plate, not moving at all.', happy: -6, liking: -8 } },

  { id: 'dream', title: '{n} is leaving', who: 'friend', ages: [22, 62], odds: 0.5, parts: [
    { line: '{n} has a map on the wall with a pin in it. It is the other side of the world. {He} has been saying it for years, but there was not a pin.', ways: [
      { id: 'go', label: 'Help {him} to sell the piano', hint: 'It is the only thing keeping {him} here.', push: 20, liking: 10, text: 'It takes six of you, and a door. {n} plays one last note on it, on the pavement, and it is the wrong one.' },
      { id: 'stay', label: 'Ask {him} not to go', hint: 'You could at least ask.', push: -20, liking: 12, text: '{n} looks at the pin for a long time. “Nobody has ever asked me that,” {he} says.' } ] },
    { line: 'It is all arranged. Then {n}’s mother has a fall. It is only a wrist. {He} has started to talk about next year.', ways: [
      { id: 'mum', label: 'Say that you will look in on {his} mother', hint: 'Every Sunday. You would have to mean it.', push: 26, liking: 24, stress: 4, text: 'You mean it. She cheats at cards, and calls you by {n}’s name, and you stop putting her right.' },
      { id: 'next', label: 'Say that next year would be sensible', hint: 'It would.', push: -20, liking: 2, text: 'It would. {n} takes the pin out, to see if the hole shows.' } ] },
  ], good: { text: 'You go to the airport. Neither of you can think of anything to say, so you talk about parking. After that there is a card, every year, with too much sun in it.', happy: 3, liking: 18, favour: 10, after: 'leaves' }, bad: { text: '{n} never goes. {He} is happy enough, {he} says. The map is still up. When {he} is out of the room, you look, and somebody has put the pin back.', happy: 1, liking: 6 } },

  { id: 'accused', title: 'They are saying something about {n}', who: 'colleague', ages: [25, 62], odds: 0.4, parts: [
    { line: 'Some money has gone from the tin at work, and everybody has decided that it was {n}. {He} is eating {his} sandwiches on the stairs.', ways: [
      { id: 'sit', label: 'Sit on the stairs too', hint: 'They will talk about you as well.', push: 14, liking: 24, text: '{n} moves {his} sandwiches over. “You do not have to,” {he} says, and gives you half of the egg one.' },
      { id: 'look', label: 'Find out who had the key', hint: 'It is a small tin, and a short list.', push: 22, stress: 4, text: 'Four people had it. One of them has been buying a great many scratch cards.' },
      { id: 'away', label: 'Eat at your desk', hint: 'You do not really know {him}.', push: -10, liking: -16, text: 'You eat at your desk. It is a very loud sandwich.' } ] },
    { line: 'They have called a meeting. {n} has asked if anybody would come in with {him}. {He} asked it to the room, and the room looked at its shoes.', ways: [
      { id: 'in', label: 'Go in with {him}', hint: 'Your boss will write your name down.', push: 24, stress: 6, liking: 25, text: 'Your boss writes your name down. You ask, quite quietly, who counted the tin. It turns out that nobody ever has.' },
      { id: 'note', label: 'Slip your boss a note about the scratch cards', hint: 'With no name on it.', push: 16, text: 'Your boss reads it, and turns it over, and looks at the ink, and then all round the room at the pens.' },
      { id: 'no', label: 'Look at your shoes', hint: 'They are quite good shoes.', push: -18, liking: -25, happy: -5, text: '{n} goes in on {his} own, and shuts the door behind {him} very gently.' } ] },
  ], good: { text: 'It was the manager. It had been the manager for six years. {n} is given {his} job, and a real apology, and the tin.', happy: 8, liking: 25, favour: 18, job: 'manager' }, bad: { text: '{n} is let go, with nothing said, and a reference that says nothing. In the spring they move a cabinet, and find the money, all of it, in its envelope.', happy: -9, liking: -20, grudge: 8, job: 'out of work', after: 'gone_quiet' } },
];
