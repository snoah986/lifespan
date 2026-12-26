import type { BigJob } from './types';

export const JOURNALIST: BigJob = {
  id: 'journalist',
  titles: {
    UK: ['Cub reporter', 'Reporter', 'Senior reporter', 'News editor', 'Deputy editor', 'Editor', 'Editor-in-chief'],
    US: ['Cub reporter', 'Reporter', 'Senior reporter', 'City editor', 'Managing editor', 'Editor', 'Editor-in-chief'],
    DE: ['Volontär', 'Reporter', 'Senior reporter', 'News editor', 'Deputy editor', 'Chefredakteur', 'Publisher'],
  },
  work: [
    'Flower shows, dog shows, and the spelling of councillors.', 'Fires, courts, and people on the worst day they have had.', 'You choose your own stories, and somebody has to pay for the trains.',
    'You decide what is on page one. It is always dark when you decide.', 'You decide what is not.', 'It is your paper. Everybody who hates it hates you.', 'Several papers, and lunch with people who are afraid of them.',
  ],
  pay: [1, 1, 1.25, 1, 1.4, 2.2, 4],
  knack: ['languageAptitude', 'assertiveness'],
  fall: 'Somebody you made up a quotation for turns out to keep a diary.',
  matters: [
    { id: 'door', from: 0, to: 2, who: 'mother', ages: [30, 55], title: 'The photograph', body: '{full}’s son was killed this morning. Your editor wants a photograph of him, a nice one, and there are four other reporters in the road. You are the only one {he} has opened the door to.', ways: [
      { id: 'ask', label: 'Sit down, and ask', hint: 'It may take all afternoon.', odds: 0.7, good: { text: '{n} makes you tea, in his cup. You write down what he was like, and none of the other papers have any of it.', name: 6, liking: 20, stress: 3 }, bad: { text: '{n} talks for three hours, and then asks you not to print it, and you do not. Your editor asks what you did all day.', name: -3, liking: 25 } },
      { id: 'take', label: 'Take one off the piano while {he} makes the tea', hint: 'You could post it back.', good: { text: 'It is on page one, very large. You post it back. You had not noticed that there was a lock of hair behind the glass.', name: 4, liking: -60, grudge: 30, dirt: 10, stress: 5 } },
      { id: 'leave', label: 'Say you are sorry, and go', hint: 'And tell the others that nobody is in.', good: { text: 'You tell them that nobody is in. One of them looks at the smoke from the chimney, and then at you, and folds up his notebook.', name: -2, liking: 15, happy: 3 } },
    ] },
    { id: 'quote', from: 0, to: 3, who: 'shopkeeper', ages: [35, 70], title: 'A better way of putting it', body: 'It is eleven at night and the story is flat. {full} said, “It was quite loud.” It would be a great deal better if {he} had said something else.', ways: [
      { id: 'flat', label: 'Print what {he} said', hint: 'Page nine.', good: { text: 'Page nine. {n} cuts it out and puts it up by the till, where it goes yellow. “Quite loud.”', name: 1, liking: 12 } },
      { id: 'better', label: 'Make it better', hint: 'Page two. {He} might not mind.', odds: 0.65, good: { text: '“Like the end of the world,” says {n}, on page two. {He} tells people about it for years, in those words. {He} thinks {he} said it.', name: 4, dirt: 8 }, bad: { text: '{n} comes in with the paper under {his} arm, to ask who this person is who has {his} name.', name: -7, dirt: 10, liking: -30 } },
      { id: 'ring', label: 'Ring {him} up and ask again', hint: 'At eleven at night.', odds: 0.5, good: { text: '“I thought it was the war,” says {n}, in the dark, after a while. “I got under the table. I am sixty.” Page one.', name: 6 }, bad: { text: '“It was quite loud,” says {n}. “So are you.”', liking: -5 } },
    ] },
    { id: 'source', from: 2, to: 5, who: 'civil servant', ages: [28, 55], title: 'Who told you?', body: '{full} gave you the papers, in a car park, shaking. Now you are in front of a judge, who would like the name, and says you may think about it in a cell.', ways: [
      { id: 'cell', label: 'Go to the cell', hint: 'Until they get tired of it.', good: { text: 'Eleven days. There is a crowd on the steps when you come out, and at the back of it, in a hat, somebody not clapping.', name: 14, liking: 60, favour: 40, stress: 12, news: 'good' } },
      { id: 'name', label: 'Give them the name', hint: 'You never promised. You nodded.', good: { text: 'You say it quite quietly. {n} loses the job, the pension, and in the end the house. Nobody ever tells you anything in a car park again.', name: -16, liking: -80, grudge: 60 } },
      { id: 'burn', label: 'Say it came in the post', hint: 'You would have to swear to it.', odds: 0.6, good: { text: 'You swear to it. The judge looks at you, and then at the clock. It came in the post.', name: 5, liking: 40, dirt: 12 }, bad: { text: 'You swear to it. Then they show you a photograph of a car park.', name: -8, dirt: 20, stress: 10 } },
    ] },
    { id: 'actor', from: 2, to: 5, who: 'actor', ages: [28, 60], sex: 'male', title: 'A secret that hurts nobody', body: 'You have a photograph of {full}, whom everybody loves, holding hands with somebody. It is not {his} wife. It is not anybody {he} is allowed, by most people, to love.', ways: [
      { id: 'print', label: 'Print it', hint: 'It would sell more than the war did.', good: { text: 'It sells more than the war did. {n} makes one more film. You are asked at dinners how you got the picture, and you tell it well.', name: 6, cash: 2, liking: -90, grudge: 70, happy: -5 } },
      { id: 'burn', label: 'Burn it', hint: 'And say nothing.', good: { text: 'You burn it in a sink. A year later {n}, passing your table, puts a hand on the back of your chair for a moment, and goes on.', liking: 40, favour: 35, happy: 5 } },
      { id: 'trade', label: 'Show it to {him}', hint: '{He} knows things about other people.', good: { text: '{n} looks at it for a long time. Then {he} tells you something about somebody else. It is a very good story. You keep the photograph, and {he} knows it.', name: 7, dirt: 18, liking: -50, grudge: 35 } },
    ] },
    { id: 'owner', from: 3, to: 6, who: 'newspaper owner', ages: [50, 74], title: 'The owner’s friend', body: '{full} owns the paper. You have a story, checked twice, about a builder whose towers have the wrong bolts in them. The builder and {n} have a boat together.', ways: [
      { id: 'run', label: 'Print it', hint: '{n} will read it at breakfast.', odds: 0.7, good: { text: 'Nine towers are emptied by the weekend, and in the fourth of them they find the crack. {n} says on the radio that {he} is proud. {He} has not rung you.', name: 14, liking: -30, grudge: 20, mods: { housingAccessBp: 30, unrestBp: -20 }, news: 'good' }, bad: { text: 'The builder has four lawyers, and one of your two checks has a cousin. You print the apology yourself, quite small.', name: -8, liking: -40, grudge: 25, stress: 8 } },
      { id: 'spike', label: 'Put it in the drawer', hint: '{n} would remember.', good: { text: 'It goes in the drawer. {n} sends salmon. You look at the towers from the train, each morning, on the left.', favour: 40, liking: 25, dirt: 20, stress: 8 } },
      { id: 'give', label: 'Give it to another paper', hint: 'In a brown envelope.', good: { text: 'They print it on Tuesday, badly. {n} asks how you missed it. You say that you cannot think.', name: -2, happy: 5, mods: { housingAccessBp: 20 } } },
    ] },
    { id: 'war', from: 4, to: 6, who: 'press officer', ages: [36, 58], title: 'They would rather you waited', body: '{full} rings from the ministry. You have the date the soldiers leave. {n} says that people will die if you print it. {He} said that last time, and last time it was about a bill.', ways: [
      { id: 'hold', label: 'Hold it for a week', hint: 'And ask for something.', odds: 0.6, good: { text: 'They go. They come back, nearly all. {n} gives you the whole story first, before the minister has finished lying about it.', name: 6, favour: 20 }, bad: { text: 'It was about a vote. The other paper has it on Wednesday, with a map.', name: -6 } },
      { id: 'print', label: 'Print it', hint: 'People have a right to know.', odds: 0.55, good: { text: 'The date moves. There are questions, and a vote, and a lot of people do not go who would have gone.', name: 8, liking: -30, mods: { unrestBp: 30 }, news: 'good' }, bad: { text: 'Somebody else could read it too. There are four coffins, and a widow who has kept the front page.', name: -9, stress: 18, happy: -14, news: 'bad' } },
      { id: 'half', label: 'Print that there is something you cannot print', hint: 'A white square on page one.', good: { text: 'A white square, very neat. People hold it up to the light. {n} says it was worse than printing it.', name: 5, liking: -10, mods: { unrestBp: 20 } } },
    ] },
  ],
  powers: [
    { id: 'expose', group: 'country', from: 1, days: 180, real: 'expose', label: 'Print what somebody around here did', hint: 'A real crime that never came to court. Print the name, and the police have to look.', good: { text: '' } },
    { id: 'series', group: 'climb', from: 2, days: 365, label: 'Spend months on one story', hint: 'If it comes off, there is a prize with a silly name.', odds: 0.5, good: { text: 'Eleven thousand words. People read it on trains and miss their stops. The prize is a glass thing, and you keep pens in it.', name: 13, stress: 6, news: 'good' }, bad: { text: 'The man at the centre of it dies in the last week, of nothing, and the lawyers say that is that.', name: -3, stress: 8 } },
    { id: 'column', group: 'climb', from: 2, days: 120, label: 'Write what you really think', hint: 'More people know your name. About half want to hit you.', odds: 0.6, good: { text: 'People read it out in kitchens. You get four hundred letters, and a cake.', name: 5, news: 'good' }, bad: { text: 'You get four hundred letters. One of them ticks.', name: -4, stress: 6 } },
    { id: 'campaign', group: 'country', from: 4, days: 730, label: 'Make the paper fight for cheaper homes', hint: 'Every day, on page one, until they do something.', odds: 0.6, good: { text: 'On the ninetieth day a minister says the words “cheaper homes” with your front page in his hand. It is a start. You print a photograph of his hand.', name: 6, mods: { housingAccessBp: 160, housingCostBp: -140 } }, bad: { text: 'On the fortieth day people begin to turn over straight to the football.', name: -3 } },
    { id: 'fear', group: 'country', from: 4, days: 730, label: 'Frighten people about crime', hint: 'It sells. The police get what they ask for, and people stop saying hello.', good: { text: 'You sell more papers in a month than in the year before it. Locks sell too. An old man tells you he does not go out now, and thanks you for the warning.', name: 2, cash: 4, mods: { policeHeatBp: 300, unrestBp: 90 } } },
    { id: 'listen', group: 'quiet', from: 1, days: 90, label: 'Listen to other people’s messages', hint: 'Easy stories. It is a crime, and there would be a list of who did it.', odds: 0.85, good: { text: 'You sit in a car with a notebook. By Sunday three marriages are in it, and one of them is on page one.', name: 6, dirt: 18, cash: 1 }, bad: { text: 'You hear yourself mentioned. Somebody is saying that they think there is somebody on the line.', dirt: 28, heat: 12, stress: 9 } },
    { id: 'spike', group: 'quiet', from: 3, days: 180, label: 'Take money to leave somebody out of it', hint: 'Five weeks’ pay for an empty space on page four.', good: { text: 'There is an advertisement for beds on page four. You find that you notice beds, for a time.', cash: 5, dirt: 22, stress: 3 } },
  ],
};
