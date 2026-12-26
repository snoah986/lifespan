/** The ten businesses. All numbers are modelled. Makers, rivals and products are invented. */
import type { Answer, Option, Plan, Post, Slot, Taste, Trade, TradeId, Trouble } from './types';

const o = (id: string, label: string, taste: Taste, good: number, cost: number, pace = 0, risk = 0, from?: number, to?: number): Option => ({ id, label, taste, good, cost, pace, risk, ...(from ? { from } : {}), ...(to ? { to } : {}) });
const slot = (id: string, label: string, ...options: Option[]): Slot => ({ id, label, options });
const plan = (id: string, label: string, hint: string, e: Omit<Plan, 'id' | 'label' | 'hint'> = {}): Plan => ({ id, label, hint, ...e });
const post = (id: string, label: string, does: Post['does'], hint: string): Post => ({ id, label, does, hint });
const a = (id: string, label: string, hint: string, text: string, e: Omit<Answer, 'id' | 'label' | 'hint' | 'text'> = {}): Answer => ({ id, label, hint, text, ...e });
const t = (id: string, title: string, text: string, ...answers: Answer[]): Trouble => ({ id, title, text, answers });
const RUNS = [
  plan('careful', 'Make fewer than you hope to sell', 'Nothing left over, and some people go home without one.', { run: 0.85 }),
  plan('steady', 'Make what should sell', 'A few over, or a few short.', { run: 1.05 }),
  plan('big', 'Make a great many', 'Cheaper each, and a warehouse full if you are wrong.', { run: 1.4, cost: -4 }),
];

export const TRADES: Record<TradeId, Trade> = {
  fast_food: {
    id: 'fast_food', label: 'Fast food', line: 'Burgers, a queue, and forty seconds each.', sector: 'hospitality', unit: ['meal', 'meals'], local: true, from: 1954,
    open: 90, takes: 36, rent: 4.4, redo: 3, stuff: 14, hands: 4, pay: 0.55, sells: 3800, tires: 0.5,
    slots: [
      slot('meat', 'The meat', o('frozen', 'Frozen patties', 'plain', -7, 1, 10), o('fresh', 'Fresh, pressed by hand', 'smart', 9, 7, -10, 1), o('double', 'Two of them, and cheese', 'bold', 6, 6, -3), o('beans', 'A bean one that tastes of something', 'smart', 5, 3, 0, 0, 1990)),
      slot('bun', 'The bun', o('soft', 'Soft and white', 'plain', 0, 1, 4), o('toasted', 'Toasted, with seeds', 'smart', 4, 2, -3), o('giant', 'One as big as a hat', 'bold', 2, 3)),
      slot('side', 'On the side', o('chips', 'Chips', 'plain', 3, 2), o('salad', 'Something green', 'smart', 2, 3, -2), o('loaded', 'Chips with everything on them', 'bold', 6, 5, -6)),
      slot('deal', 'The deal', o('single', 'Everything sold by itself', 'plain', -2, 0, 4), o('meal', 'A meal with a drink', 'plain', 4, 3), o('toy', 'A toy in the box', 'bold', 5, 5, -2, 1, 1977)),
      slot('serve', 'How it is served', o('counter', 'Over a counter', 'plain', 0, 0), o('window', 'Through a car window', 'bold', 3, 2, 8, 1), o('table', 'Brought to the table', 'smart', 6, 4, -14)),
    ],
    plans: [plan('usual', 'Usual shifts', 'Nobody is thrilled and nobody rings in sick.'), plan('rush', 'Everybody on at lunch', 'More through the door, and tired people by Friday.', { pace: 18, morale: -2 }), plan('special', 'A special this month', 'People come to try it. It eats into what each one makes.', { want: 12, cost: 4 }), plan('late', 'Open until two', 'A different crowd, and what comes with it.', { want: 16, morale: -2, risk: 3 })],
    posts: [post('cook', 'Head of the kitchen', 'good', 'Better food'), post('floor', 'Shift manager', 'pace', 'A faster queue')],
    troubles: [
      t('sick', 'Eleven people were ill', 'They all had the same thing on Saturday, and one of them works for the council.', a('close', 'Close for a week and scrub it', 'Costs the week. Saves the name.', 'You shut the doors yourself, before anybody made you. People notice the order it was done in.', { costs: 6, name: 2 }), a('pay', 'Pay them back, and say sorry', 'Cheaper, and some of them will talk.', 'Nine of them take the money. Two of them take it to the paper.', { costs: 2, name: -5 }), a('deny', 'Say it was something else', 'It might have been.', 'The council finds the fridge. It was the fridge.', { name: -14, want: [-18, 4] })),
      t('queue', 'The queue is out of the door', 'It sounds like good news. The people at the back do not look as if it is.', a('till', 'Put in another till', 'Money now, a shorter queue for good.', 'It is half as long by the weekend.', { costs: 4, want: [6, 6] }), a('cut', 'Take four things off the menu', 'Quicker. Somebody will miss each of them.', 'The kitchen breathes out. You get two letters about the onion rings.', { name: -2, want: [3, 4] }), a('leave', 'Let them queue', 'A queue is an advertisement, up to a point.', 'You are past the point.', { name: -5 })),
    ],
    rivals: ['Burger Baron', 'Cluckingham', 'The Golden Bap', 'Fry Tuck’s'],
  },
  pub: {
    id: 'pub', label: 'Pub or nightclub', line: 'Drinks, music, and who is let in.', sector: 'hospitality', unit: ['customer', 'customers'], local: true,
    open: 95, takes: 36, rent: 4.2, redo: 4, stuff: 13, hands: 4, pay: 0.52, sells: 3100, tires: 0.4,
    slots: [
      slot('drink', 'What is on the bar', o('usual', 'The usual, kept well', 'plain', 3, 1), o('craft', 'Beers with names', 'smart', 6, 6), o('shots', 'Bright things in small glasses', 'bold', 3, 3, 8, 3)),
      slot('music', 'What it sounds like', o('none', 'People talking', 'plain', 1, 0), o('band', 'A band on Fridays', 'smart', 6, 4, -3, 1), o('dj', 'A floor and a very large speaker', 'bold', 7, 5, 4, 4, 1970)),
      slot('food', 'To eat', o('crisps', 'Crisps, and pickled eggs', 'plain', 0, 0), o('dinners', 'Proper dinners', 'smart', 7, 7, -9), o('pizza', 'Pizza until late', 'bold', 4, 4, -3)),
      slot('door', 'The door', o('open', 'Open to anybody', 'plain', 0, 0, 3, 2), o('list', 'A list, and somebody holding it', 'bold', 4, 3, -4, -2), o('book', 'Tables you book', 'smart', 4, 1, -4, -1)),
      slot('room', 'The room', o('old', 'Left as it was', 'plain', 2, 0), o('done', 'Done up, with lamps', 'smart', 6, 4), o('dark', 'Dark, with lights that move', 'bold', 4, 3, 0, 1)),
    ],
    plans: [plan('usual', 'An ordinary month', 'The regulars know where to sit.'), plan('quiz', 'Quiz on Tuesdays', 'Fills the dead night. Nobody drinks much.', { want: 9, cost: 1 }), plan('big_night', 'A big night every week', 'Loud, full, and noticed by the neighbours.', { want: 20, cost: 4, risk: 5, morale: -1 }), plan('early', 'Close early', 'Easier on everybody, the till included.', { want: -10, morale: 3, risk: -4 })],
    posts: [post('bar', 'Bar manager', 'good', 'Better drinks, better kept'), post('door', 'Head of the door', 'risk', 'Fewer fights')],
    troubles: [
      t('fight', 'Two tables and one bottle', 'It lasted ninety seconds. The police took an hour. The licence people are reading the notes.', a('staff', 'Pay for two more on the door', 'It will not happen again this year, probably.', 'They are both enormous and both very polite.', { costs: 4, name: 2 }), a('bar', 'Ban both tables for good', 'Free, and one of them has cousins.', 'The cousins drink somewhere else now, with friends.', { want: [-6, 4] }), a('nothing', 'Say it was high spirits', 'The licence people have a word for that.', 'The word is “conditions”. You shut at eleven for three months.', { name: -8, want: [-16, 3] })),
      t('noise', 'The people upstairs have written', 'It is a reasonable letter, with times in it, and a photograph of a baby.', a('wall', 'Line the ceiling', 'Expensive. It works.', 'The baby sleeps. The mother comes down for a half, and stays for two.', { costs: 6, name: 4 }), a('low', 'Turn it down at eleven', 'Free, and it feels like it.', 'The dancing stops at eleven. So do some of the dancers.', { want: [-7, 5] }), a('bin', 'Put the letter in a drawer', 'There is a drawer.', 'The next one is from the council, and does not mention the baby.', { costs: 3, name: -7 })),
    ],
    rivals: ['The Dog and Trumpet', 'Velvet', 'The Railway', 'Nine Steps Down'],
  },
  shop: {
    id: 'shop', label: 'Shop', line: 'Shelves, prices, and guessing what people want.', sector: 'retail', unit: ['basket', 'baskets'], local: true,
    open: 95, takes: 40, rent: 4.4, redo: 3, stuff: 42, hands: 2, pay: 0.52, sells: 1400, tires: 0.3, stock: true,
    slots: [
      slot('lines', 'What you sell', o('needs', 'What people run out of', 'plain', 3, 0, 4), o('fine', 'Good things, fewer of them', 'smart', 7, 6), o('odd', 'Things nobody knew they wanted', 'bold', 5, 4, -2, 2)),
      slot('own', 'Your own brand', o('none', 'None', 'plain', 0, 0), o('cheap', 'A plain label, and cheaper', 'plain', -2, -6), o('good', 'A better one than the name', 'smart', 6, 1, 0, 1)),
      slot('look', 'The window', o('stack', 'Stacked high', 'plain', 0, 0, 3), o('dressed', 'Dressed every Monday', 'smart', 5, 2, -4), o('loud', 'Signs you can read from a bus', 'bold', 3, 1)),
      slot('hours', 'Hours', o('nine', 'Nine to half past five', 'plain', 0, 0), o('late', 'Open until ten', 'bold', 5, 2, -5, 2), o('round', 'You take it round to them', 'smart', 6, 4, -8)),
      slot('till', 'At the till', o('chat', 'Somebody who knows your name', 'smart', 5, 1, -6), o('quick', 'Quick, and next please', 'plain', 0, 0, 5), o('sweets', 'Sweets at the height of a child', 'bold', 2, -2, 0, 1)),
    ],
    plans: [plan('careful', 'Order less than you will need', 'Nothing goes off. Some people go elsewhere.', { run: 0.85 }), plan('steady', 'Order what should sell', 'A little over, or a little short.', { run: 1.05 }), plan('sale', 'Mark things down', 'It clears the shelves, and teaches people to wait.', { want: 18, cost: 7, run: 1.15, name: -0.3 }), plan('bulk', 'Buy by the lorry', 'Cheaper each, and it all has to go somewhere.', { cost: -5, run: 1.35 })],
    posts: [post('buyer', 'Buyer', 'good', 'Better things for the shelves'), post('manager', 'Shop manager', 'risk', 'Less walks out of the door')],
    troubles: [
      t('theft', 'The shelves do not add up', 'Somebody is taking things. It is either everybody a little, or one person a lot.', a('watch', 'Pay somebody to watch', 'Costs a bit every month until it stops.', 'It was one person, a lot. He had a very big coat.', { costs: 3 }), a('staff', 'Search the staff’s bags', 'It might be them.', 'It was not them. They will remember that you looked.', { morale: -12 }), a('bear', 'Put it down to the cost of trading', 'It is one.', 'It goes up.', { costs: 5 })),
      t('giant', 'A supermarket is opening opposite', 'It has a car park. It has a man in a waistcoat giving out cheese.', a('know', 'Do what they cannot: know people', 'Slow, and it lasts.', 'You put aside Mrs Hale’s bread every day. She tells everybody she has ever met.', { name: 6, want: [-6, 4] }), a('match', 'Match their prices until they stop', 'They have more money than you.', 'They do not stop. You keep most of your people, and none of your profit.', { costs: 9, want: [-3, 4] }), a('ignore', 'Carry on', 'They might be bad at it.', 'They are quite good at it.', { want: [-20, 6] })),
    ],
    rivals: ['Pennywise & Daughters', 'Hollis Stores', 'Cornerways', 'The Bargain Hall'],
  },
  gym: {
    id: 'gym', label: 'Gym', line: 'Everybody joins in January.', sector: 'retail', unit: ['member', 'members'], local: true, from: 1962,
    open: 100, takes: 26, rent: 6.4, redo: 5, stuff: 5, hands: 2, pay: 0.6, sells: 420, tires: 0.6,
    slots: [
      slot('kit', 'The kit', o('irons', 'Iron, and a mat', 'plain', 1, 1), o('machines', 'Machines with pictures on', 'smart', 7, 6, 4, 0, 1972), o('rope', 'Ropes, tyres and a sledgehammer', 'bold', 6, 3, 0, 4)),
      slot('classes', 'Classes', o('none', 'None', 'plain', 0, 0, 6), o('box', 'Boxing, for people who are not boxers', 'bold', 7, 4, -4, 3), o('stretch', 'Slow ones, on the floor', 'smart', 6, 4, -4, -1)),
      slot('deal', 'The deal', o('month', 'Pay by the month', 'plain', 3, 0), o('year', 'A year, and no way out of it', 'bold', -3, -4, 0, 2), o('visit', 'Pay each time', 'smart', 2, 1)),
      slot('wash', 'The changing rooms', o('basic', 'Hooks, and one shower', 'plain', -4, 0), o('clean', 'Warm, clean and dull', 'smart', 5, 3), o('sauna', 'A sauna, and towels like loaves', 'bold', 6, 7)),
      slot('hours', 'Open', o('day', 'Seven until nine', 'plain', 0, 0), o('all', 'All night', 'bold', 5, 3, -5, 3), o('women', 'Women-only mornings', 'smart', 5, 1)),
    ],
    plans: [plan('usual', 'An ordinary month', 'The same six people at six in the morning.'), plan('join', 'No joining fee', 'A crowd, most of whom you will never see again.', { want: 16, cost: 5 }), plan('chase', 'Chase the people who stopped paying', 'It works. It is not loved.', { cost: -6, name: -0.7 }), plan('care', 'Somebody asks how you are getting on', 'They stay longer when they are asked.', { want: 6, cost: 2, name: 0.6 })],
    posts: [post('coach', 'Head coach', 'good', 'Better classes'), post('desk', 'Front desk', 'known', 'People who bring a friend')],
    troubles: [
      t('hurt', 'Somebody has been hurt on the bench', 'He was lifting too much, alone, in front of a mirror. He is all right. His solicitor is excellent.', a('settle', 'Pay him, and put a coach on the floor', 'It hurts once.', 'He comes back in the spring and lifts something sensible.', { costs: 7, name: 3 }), a('sign', 'Put up a sign', 'You should have had one already.', 'The solicitor says so too.', { costs: 4, name: -3 }), a('blame', 'Say it was his own fault', 'It was, mostly.', 'He tells it better than you do.', { name: -10 })),
      t('march', 'It is March', 'The car park is empty. The machines are very clean.', a('ring', 'Ring them up, one by one', 'Slow and slightly embarrassing.', 'A third of them were waiting for somebody to ask.', { costs: 1, want: [8, 3] }), a('friend', 'Bring a friend for nothing', 'It fills the room.', 'The friends are better at it than the members.', { costs: 2, want: [6, 4] }), a('wait', 'Wait for January', 'It always comes.', 'It is a long way off.', { want: [-14, 5] })),
    ],
    rivals: ['Iron House', 'Pulse & Sons', 'The Sweat Room', 'Bodyworks'],
  },
  devices: {
    id: 'devices', label: 'Phones and computers', line: 'Pick the parts, set the price, and find out.', sector: 'tech', unit: ['machine', 'machines'], local: false, from: 1978,
    open: 420, takes: 200, rent: 18, redo: 40, stuff: 38, hands: 14, pay: 0.8, sells: 340, tires: 1.8, stock: true,
    slots: [
      slot('screen', 'The screen', o('telly', 'None: it plugs into the television', 'bold', -4, -3, 5, 1, undefined, 1990), o('green', 'Green letters on black', 'plain', -2, 2, 0, 0, undefined, 1994), o('colour', 'Colour', 'smart', 7, 7, 0, 0, 1984), o('small', 'Small, and readable in the sun', 'plain', 1, 2, 0, 0, 1990), o('glass', 'Glass from edge to edge', 'bold', 9, 9, -3, 3, 2006)),
      slot('chip', 'What it thinks with', o('last', 'Last year’s chip', 'plain', -5, 2), o('good', 'A good one everybody can get', 'smart', 4, 6), o('newest', 'The newest, if they can make enough', 'bold', 10, 11, -5, 4)),
      slot('power', 'What keeps it going', o('torch', 'Six torch batteries', 'bold', -1, 0, 0, 1, undefined, 1995), o('wall', 'A plug and a long lead', 'plain', -1, 1, 0, 0, undefined, 2004), o('day', 'A battery that lasts the day', 'smart', 5, 4, 0, 0, 1988), o('thin', 'A thin battery, charged quickly', 'bold', 5, 5, 0, 6, 1996)),
      slot('case', 'What it feels like', o('box', 'A beige box', 'plain', -2, 0, 4), o('metal', 'Metal, with rounded corners', 'smart', 6, 6, -4), o('colours', 'Six colours, one of them orange', 'bold', 5, 3)),
      slot('trick', 'The thing people will mention', o('none', 'It works', 'plain', 2, 0), o('camera', 'A camera', 'bold', 7, 6, 0, 1, 2000), o('games', 'It plays games', 'bold', 5, 3), o('write', 'It does the accounts', 'smart', 4, 2)),
    ],
    plans: RUNS,
    posts: [post('design', 'Head of design', 'good', 'A better thing to hold'), post('works', 'Head of the works', 'risk', 'Fewer come back')],
    troubles: [
      t('hot', 'Some of them are getting hot', 'Forty so far. One of them was on a pillow. Nobody was on the pillow.', a('recall', 'Call every one of them back', 'It could finish a smaller firm. It might make this one.', 'It costs a fortune, and in a year it is the thing people say about you, kindly.', { costs: 45, name: 7 }), a('swap', 'Swap the ones that complain', 'Cheaper, and slower, and somebody is counting.', 'The number reaches two hundred, and then the evening news.', { costs: 18, name: -7 }), a('quiet', 'Say it is within the normal range', 'It is a kind of range.', 'There is a film of one of them on fire. It is a good film.', { name: -20, want: [-25, 6] })),
      t('launch', 'A rival has announced theirs', 'It is thinner than yours. The man on the stage is wearing a jumper about it.', a('cut', 'Take a tenth off yours today', 'It will move. It will also look frightened.', 'It moves.', { costs: 12, want: [12, 3] }), a('show', 'Put yours next to theirs, in public', 'Fine, if yours is better.', 'People line up to drop them both. Yours bounces.', { costs: 7, name: 3, want: [5, 3] }), a('wait', 'Say nothing', 'It might be bad.', 'It is not bad.', { want: [-16, 4] })),
    ],
    rivals: ['Orbit', 'Kestrel Electronics', 'Nakamori', 'Bright & Hale'],
  },
  software: {
    id: 'software', label: 'Software', line: 'Nothing to ship, and it can still break.', sector: 'tech', unit: ['subscriber', 'subscribers'], local: false, from: 1979,
    open: 130, takes: 42, rent: 6, redo: 14, stuff: 10, hands: 5, pay: 1.2, sells: 2600, tires: 1.3,
    slots: [
      slot('does', 'What it does', o('one', 'One thing, very well', 'smart', 7, 2), o('all', 'Everything, more or less', 'plain', 2, 5, -4, 3), o('fun', 'Something people cannot put down', 'bold', 8, 5, 0, 2)),
      slot('pays', 'Who pays', o('buy', 'They buy it once', 'plain', 2, 0), o('firms', 'Offices, a hundred at a time', 'smart', 3, 3, -3), o('month', 'They pay every month', 'smart', 0, -3, 0, 0, 1998), o('free', 'Nobody. You sell the advertisements', 'bold', 6, 6, 0, 2, 1997)),
      slot('data', 'What you keep about them', o('little', 'Nothing you do not need', 'smart', 4, 2, 0, -3), o('some', 'What everybody keeps', 'plain', 0, 0), o('lots', 'Everything', 'bold', 1, -7, 0, 7, 1996)),
      slot('looks', 'What it looks like', o('grey', 'Grey, with a menu', 'plain', -2, 0, 4), o('clean', 'White, with a lot of nothing', 'smart', 5, 3), o('loud', 'It wobbles when you touch it', 'bold', 4, 3, 0, 1)),
      slot('help', 'When they are stuck', o('book', 'A manual', 'plain', -1, 0, 3), o('people', 'A person answers', 'smart', 7, 5, -6), o('forum', 'They help each other', 'bold', 3, 1, 0, 1, 1994)),
    ],
    plans: [plan('mend', 'Mend it before adding to it', 'Dull, and people stop swearing at it.', { risk: -6, name: 0.7, want: -3 }), plan('ship', 'Ship it now', 'New things every week, some of which work.', { want: 13, risk: 7, morale: -1 }), plan('sell', 'Everybody sells this month', 'More through the door. Nothing gets mended.', { want: 9, risk: 3 }), plan('rest', 'Let people sleep', 'It costs a month. You get it back.', { pace: -8, morale: 5, risk: -2 })],
    posts: [post('code', 'Head of the code', 'risk', 'It falls over less'), post('product', 'Whoever decides what it does', 'good', 'It does the right thing')],
    troubles: [
      t('down', 'It is down', 'It has been down for six hours. A hospital uses it. You did not know that a hospital uses it.', a('all', 'Wake everybody, and tell people the truth', 'It will be a long night.', 'It is up by four. You wrote to every one of them, by name. Most of them wrote back.', { costs: 2, name: 4, morale: -3 }), a('page', 'Put up a page that says “soon”', 'It is usually soon.', 'It is not soon.', { name: -7 }), a('blame', 'Blame the company that hosts it', 'It might be them.', 'It was a comma. Somebody finds the comma.', { name: -12, want: [-10, 3] })),
      t('leak', 'Somebody has their names', 'All of them. Names, addresses, and what they typed at night.', a('tell', 'Tell everybody today', 'The law may make you anyway.', 'You are the example of how to do it. You would rather not have been an example.', { costs: 6, name: -3 }), a('pay', 'Pay the people who have them', 'They promise to delete it.', 'They promise again in June.', { costs: 14, name: -4 }), a('hide', 'Say nothing', 'Perhaps nobody will look.', 'Everybody looks.', { name: -22, want: [-28, 6] })),
    ],
    rivals: ['Tangent', 'Bluebottle', 'Marrow Systems', 'Quill'],
  },
  clothes: {
    id: 'clothes', label: 'Clothes label', line: 'What people will want in six months.', sector: 'retail', unit: ['piece', 'pieces'], local: false,
    open: 150, takes: 56, rent: 7, redo: 12, stuff: 33, hands: 5, pay: 0.6, sells: 600, tires: 2.6, stock: true,
    slots: [
      slot('cut', 'The cut', o('easy', 'Easy to wear', 'plain', 3, 0, 4), o('sharp', 'Sharp enough to post a letter', 'smart', 7, 4, -5), o('huge', 'Three sizes too big, on purpose', 'bold', 6, 3)),
      slot('cloth', 'The cloth', o('mix', 'Something that does not crease', 'plain', -2, 0), o('wool', 'Wool, cotton, linen', 'smart', 8, 8), o('shine', 'Something that shines', 'bold', 4, 4, 0, 1)),
      slot('made', 'Where it is made', o('here', 'Ten streets away', 'smart', 6, 10, -4, -3), o('cheap', 'Wherever is cheapest', 'plain', -2, -4, 6, 7), o('known', 'A factory you have been to', 'plain', 3, 3, 0, -1)),
      slot('label', 'The label', o('inside', 'Inside, where you find it later', 'smart', 4, 0), o('front', 'Across the front', 'bold', 5, 1), o('none', 'There is not one', 'plain', 0, 0)),
      slot('sold', 'Where it is sold', o('shops', 'In other people’s shops', 'plain', 2, 4), o('own', 'In one shop, with a queue', 'bold', 6, 5, -2), o('post', 'By post, then by screen', 'smart', 4, 2)),
    ],
    plans: RUNS,
    posts: [post('designer', 'Designer', 'good', 'A better collection'), post('press', 'Whoever talks to the papers', 'known', 'Being photographed on the right people')],
    troubles: [
      t('factory', 'There are photographs of the factory', 'The windows are painted over. One of the girls at the machines is about twelve.', a('stop', 'Stop, pay them, and say so', 'It costs a season.', 'You say what you found and what you did about it, in that order. It is the first thing you have made that you are sure about.', { costs: 14, name: 4 }), a('move', 'Move to another one, quietly', 'The same owner has another one.', 'The same photographer has another camera.', { costs: 6, name: -9 }), a('deny', 'Say you did not know', 'You did not. You did not ask.', 'That is what they print: that you did not ask.', { name: -18, want: [-20, 5] })),
      t('worn', 'Somebody famous wore it', 'Nobody sent it to them. They bought it. There is a picture.', a('make', 'Make a thousand more by Friday', 'If the works can stand it.', 'The works can just about stand it.', { morale: -5, want: [22, 2] }), a('few', 'Make fifty, and number them', 'Scarcity is free.', 'People you have never met are rude to each other about it.', { name: 5, want: [8, 3] }), a('leave', 'Enjoy it', 'It is nice.', 'It lasts until Tuesday.', { want: [3, 1] })),
    ],
    rivals: ['Maison Dray', 'Halt', 'Fenwick Road', 'Oddments'],
  },
  cars: {
    id: 'cars', label: 'Car maker', line: 'A thousand parts, and one of them squeaks.', sector: 'logistics', unit: ['car', 'cars'], local: false,
    open: 1900, takes: 860, rent: 46, redo: 150, stuff: 34, hands: 64, pay: 0.85, sells: 30, tires: 1.1, stock: true,
    slots: [
      slot('engine', 'The engine', o('small', 'Small, and mean with petrol', 'plain', 3, 3), o('big', 'Eight cylinders and a noise', 'bold', 7, 9, -3, 1), o('smooth', 'Quiet, and expensive to mend', 'smart', 6, 7), o('electric', 'Electric', 'bold', 9, 11, 0, 3, 2010)),
      slot('body', 'The body', o('family', 'Room for five and a dog', 'plain', 4, 3), o('low', 'Low, with two doors', 'bold', 6, 5, -3), o('long', 'Long, black and dignified', 'smart', 6, 7, -3)),
      slot('safe', 'If it hits something', o('law', 'What the law asks for', 'plain', -2, 0, 0, 5), o('belts', 'More than the law asks for', 'smart', 6, 5, 0, -4), o('later', 'You will look at that later', 'bold', -5, -3, 3, 12)),
      slot('trim', 'Inside', o('wipe', 'Something you can wipe', 'plain', 0, 0, 3), o('wood', 'Wood, and a clock', 'smart', 5, 5, -4), o('dials', 'Eleven dials', 'bold', 4, 3)),
      slot('built', 'How it is built', o('hand', 'By people', 'smart', 5, 6, -12), o('line', 'On a line', 'plain', 0, 0), o('robots', 'By arms, with a man watching', 'bold', 3, -3, 14, 2, 1979)),
    ],
    plans: [...RUNS, plan('overtime', 'Overtime, every Saturday', 'More cars. More tired people round presses.', { run: 1.15, pace: 14, morale: -4, risk: 4 })],
    posts: [post('engineer', 'Chief engineer', 'good', 'A better car'), post('line', 'Head of the line', 'pace', 'More of them')],
    troubles: [
      t('brakes', 'It is the brakes', 'One supplier, one bolt, four thousand cars. Two people are in hospital.', a('recall', 'Stop the line and bring them all in', 'It is the only right one, and it is enormous.', 'It takes nine weeks. The two people come out of hospital. One of them still drives yours.', { costs: 140, name: 5 }), a('letter', 'Write to the owners', 'They may read it.', 'Half of them read it.', { costs: 40, name: -10 }), a('sums', 'Work out what it would cost to do nothing', 'Somebody in accounts has already started.', 'The piece of paper with the sums on it is read out in court.', { costs: 90, name: -30, want: [-30, 8] })),
      t('strike', 'They have walked out', 'It is about the clock in the canteen. It is not about the clock in the canteen.', a('talk', 'Go down and listen', 'Nobody from upstairs has, in years.', 'You are there until ten at night. It was about a man called Reg.', { costs: 16, morale: 14 }), a('pay', 'Offer five per cent', 'It is usually money.', 'They take it. They are still angry about Reg.', { costs: 40, morale: 5 }), a('wait', 'Wait for them to get hungry', 'They will.', 'It takes seven weeks. You get hungry too.', { costs: 70, morale: -16, want: [-10, 4] })),
    ],
    rivals: ['Albion Motor Works', 'Castellan', 'Drummond', 'Volt & Sable'],
  },
  studio: {
    id: 'studio', label: 'Film and game studio', line: 'Two years’ work, and one weekend.', sector: 'media', unit: ['ticket', 'tickets'], local: false,
    open: 260, takes: 105, rent: 9, redo: 40, stuff: 12, hands: 12, pay: 0.95, sells: 9000, tires: 2.6,
    slots: [
      slot('story', 'The story', o('true', 'It really happened', 'smart', 6, 2), o('chase', 'Somebody is being chased', 'bold', 5, 4), o('love', 'They hate each other, at first', 'plain', 5, 1), o('again', 'The last one, again', 'plain', -1, -2)),
      slot('star', 'Who is in it', o('nobody', 'Nobody you have heard of', 'smart', 2, 0), o('face', 'A face people know', 'plain', 6, 7), o('huge', 'The most famous person available', 'bold', 9, 14, 0, 6)),
      slot('look', 'What it looks like', o('street', 'Real streets, real rain', 'smart', 5, 2), o('studio', 'Built in a shed', 'plain', 2, 3, 4), o('effects', 'Everything explodes', 'bold', 8, 10, -7, 3)),
      slot('long', 'How long', o('ninety', 'Ninety minutes', 'plain', 3, 0, 5), o('epic', 'Three hours, and an interval', 'bold', 3, 6, -8, 2), o('parts', 'In eight parts', 'smart', 5, 6, -3)),
      slot('music', 'What it sounds like', o('strings', 'Strings', 'smart', 4, 3), o('songs', 'Songs people already know', 'bold', 5, 6), o('piano', 'One piano', 'plain', 2, 0)),
    ],
    plans: [plan('time', 'Take the time it needs', 'Better, later, dearer.', { cost: 5, name: 0.9, pace: -6 }), plan('usual', 'Keep to the days', 'On time and roughly on money.'), plan('cut', 'Cut the last act', 'It saves a fortune, and people will ask.', { cost: -8, name: -1.3 }), plan('hype', 'Talk about it everywhere', 'It had better be good.', { want: 18, cost: 4, risk: 3 })],
    posts: [post('director', 'Director', 'good', 'A better picture'), post('producer', 'Producer', 'pace', 'It gets finished')],
    troubles: [
      t('walks', 'The star has walked', 'It is about the trailer. There are eleven days left to film, and they are in nine of them.', a('trailer', 'Get them a better trailer', 'It is only money.', 'They come back. They are, annoyingly, wonderful.', { costs: 9 }), a('double', 'Film the back of somebody’s head', 'It has been done.', 'A critic calls it “brave”. The rest call it the back of somebody’s head.', { name: -5 }), a('sue', 'Read them the contract', 'You are in the right.', 'You are in the right for fourteen months.', { costs: 14, want: [-8, 5] })),
      t('test', 'They hated the ending', 'Three hundred people in a shopping centre. One of them drew a picture of how much.', a('film', 'Film another one', 'It means everybody back, in the wrong season.', 'It is better. You will never say so to the director.', { costs: 15, name: 6 }), a('keep', 'Keep it', 'They are only three hundred people.', 'They were right. In ten years they will not have been.', { want: [-12, 4], name: 1 }), a('voice', 'Put a voice over it, explaining', 'It is cheap.', 'Now they hate it, and understand it.', { costs: 2, name: -4 })),
    ],
    rivals: ['Pinnacle Row', 'Lantern', 'Big Dog Pictures', 'Mercer & Fay'],
  },
  airline: {
    id: 'airline', label: 'Airline', line: 'Full seats, on time, in the rain.', sector: 'logistics', unit: ['seat', 'seats'], local: false, from: 1948,
    open: 2200, takes: 800, rent: 66, redo: 90, stuff: 29, hands: 50, pay: 1, sells: 4500, tires: 0.6,
    slots: [
      slot('fleet', 'What you fly', o('old', 'Somebody else’s old ones', 'plain', -5, -3, 0, 9), o('new', 'New, and all the same', 'smart', 6, 6, 5, -4), o('big', 'The biggest there is', 'bold', 7, 9, 2, 1, 1970)),
      slot('routes', 'Where you go', o('sun', 'Where it is warm', 'plain', 5, 2), o('work', 'Where people have meetings', 'smart', 6, 4), o('far', 'Where nobody else goes', 'bold', 6, 7, -4, 2)),
      slot('seat', 'The seats', o('tight', 'Closer together', 'plain', -6, -6, 8), o('room', 'Somewhere to put your knees', 'smart', 6, 5, -6), o('beds', 'Beds at the front', 'bold', 7, 8, -8)),
      slot('eat', 'On the way', o('buy', 'You can buy a sandwich', 'plain', -2, -2, 3), o('tray', 'A hot tray', 'smart', 4, 3), o('champagne', 'Champagne before you have sat down', 'bold', 5, 5)),
      slot('bag', 'The bags', o('free', 'Included', 'smart', 4, 2), o('charge', 'Extra', 'plain', -4, -5), o('weigh', 'Extra, and so is your coat', 'bold', -8, -8, 0, 1)),
    ],
    plans: [plan('usual', 'The usual timetable', 'It is a timetable.'), plan('squeeze', 'One more flight a day out of each', 'More seats. Less time to look at the wheels.', { pace: 16, risk: 7, morale: -3 }), plan('care', 'An extra check on every one', 'Late, and alive.', { pace: -7, risk: -9, name: 0.5, cost: 2 }), plan('sale', 'A seat sale', 'Everybody goes to Spain.', { want: 18, cost: 6 })],
    posts: [post('engineer', 'Chief engineer', 'risk', 'They stay up'), post('routes', 'Whoever draws the map', 'good', 'Going where people want')],
    troubles: [
      t('fog', 'Two hundred people on the floor of an airport', 'It is fog. It is nobody’s fault. They have been there since yesterday and somebody has begun to sing.', a('hotel', 'Hotels and dinner for all of them', 'You do not have to.', 'You did not have to. They tell people that for years.', { costs: 16, name: 7 }), a('soup', 'Soup, and a blanket', 'It is something.', 'The soup is on the news. It looks like very little soup.', { costs: 4, name: -3 }), a('rules', 'Point at the rules', 'The rules say weather.', 'So does the headline.', { name: -13 })),
      t('wheel', 'A wheel came off', 'It landed on two of the three. Everybody walked away. The wheel is in a field, with a man from the ministry.', a('ground', 'Ground all of them until you know why', 'Every day costs a fortune.', 'It was a crack the length of a fingernail, and there were two more.', { costs: 80, name: 4 }), a('check', 'Check them overnight, one by one', 'If nothing else goes wrong.', 'Nothing else goes wrong. You do not sleep for a month.', { costs: 30, name: -5 }), a('fly', 'Keep flying', 'It was one wheel.', 'The ministry grounds them for you, on television.', { costs: 100, name: -24, want: [-30, 7] })),
    ],
    rivals: ['Meridian', 'Albatross', 'Crown & Continental', 'SkyLark'],
  },
};

/** Ways of being heard of, by the year they start. */
export const ADS = [
  { id: 'leaflets', label: 'Leaflets and the local paper', local: true, each: 0.35, per: 5 },
  { id: 'posters', label: 'Posters', local: false, each: 0.6, per: 6 },
  { id: 'radio', label: 'Radio', local: false, each: 0.9, per: 8 },
  { id: 'telly', label: 'Television', local: false, each: 2.6, per: 15, from: 1955 },
  { id: 'online', label: 'Online', local: true, each: 0.5, per: 9, from: 2003 },
] as const;

export interface Supplier { id: string; label: string; hint: string; good: number; cost: number; risk: number }
export const SUPPLIERS: readonly Supplier[] = [
  { id: 'near', label: 'Somebody you know', hint: 'Fair price, fair goods, answers the telephone.', good: 2, cost: 2, risk: 0 },
  { id: 'best', label: 'The best there is', hint: 'Better, dearer, and never late.', good: 6, cost: 6, risk: -3 },
  { id: 'cheap', label: 'The cheapest', hint: 'It will save you a great deal, until the day it does not.', good: -5, cost: -4, risk: 7 },
];
export const TASTE_WORDS: Record<Taste, string> = { plain: 'something plain that does the job', smart: 'something well made', bold: 'something loud and new' };
