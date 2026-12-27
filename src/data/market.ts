/**
 * What goes on in the shops (milestone 5 of docs/LIVING_CITY.md): things run out, things are suddenly everywhere, and
 * once in a while everybody wants the same thing. Rules: systems/market.ts.
 */
import type { ItemsPack } from '../contracts/fame';

export type ShelfKind = ItemsPack['items'][number]['kind'] | 'phone';
export type WaveKind = 'short' | 'glut' | 'craze';
export interface Turn {
  id: string;
  kind: WaveKind;
  shelf: ShelfKind;
  /** What it does to a price, in ten-thousandths. */
  bp: number;
  /** What is said first, which may not be true. */
  rumour: string;
  line: string;
  over: string;
  from?: number;
  to?: number;
}
export const TURNS: readonly Turn[] = [
  { id: 'meat', kind: 'short', shelf: 'food', bp: 19_000, rumour: 'The butcher’s cousin says that there will be no meat by Friday.', line: 'There is no meat. People who have not spoken for years are in the same queue.', over: 'The butcher has meat again, and is taking compliments.' },
  { id: 'lorries', kind: 'short', shelf: 'food', bp: 16_000, rumour: 'They say that the lorry drivers are coming out.', line: 'The lorry drivers are on strike. The shelves have been spread out, to look like more.', over: 'The lorries are running. Everybody has a cupboard full of flour.', from: 1955 },
  { id: 'panic', kind: 'short', shelf: 'food', bp: 15_000, rumour: 'Somebody saw somebody with two trolleys.', line: 'There was no shortage. Everybody bought twice as much in case there was one, and now there is.', over: 'It is all back on the shelves. Nobody will say how many tins they have.', from: 1965 },
  { id: 'bikes', kind: 'short', shelf: 'bike', bp: 17_000, rumour: 'They say that bicycles will be the next thing to go.', line: 'The buses are off, and there is not a bicycle to be had.', over: 'The buses are back. There is a bicycle leaning on every wall in the street.' },
  { id: 'chips', kind: 'short', shelf: 'computer', bp: 16_500, rumour: 'A man at work says that there will be no computers this year. It is something to do with one factory.', line: 'One factory, a long way away, has had a fire. There are no computers.', over: 'The factory is open, and there are computers in the window again.', from: 1988 },
  { id: 'paper', kind: 'short', shelf: 'book', bp: 14_000, rumour: 'They say that there will be no paper.', line: 'There is no paper, so there are no books. The library has a queue.', over: 'There are books again. Some of them are quite thin.' },
  { id: 'boots', kind: 'short', shelf: 'shoes', bp: 15_000, rumour: 'They say that the boat with the shoes on it has not come in.', line: 'The boat has not come in. The shop has left feet, in a six.', over: 'The boat is in. There are right feet as well.' },
  { id: 'coats', kind: 'glut', shelf: 'clothing', bp: 5_500, rumour: 'They say that the warehouse has too many coats.', line: 'It has been a warm winter, and somebody has eleven thousand coats.', over: 'The coats have gone. Half the street has the same one.' },
  { id: 'records', kind: 'glut', shelf: 'music', bp: 5_000, rumour: 'They say that the record shop is in trouble.', line: 'The record shop is closing down. It has been closing down for some time.', over: 'The record shop has stopped closing down.', from: 1955 },
  { id: 'games', kind: 'glut', shelf: 'game', bp: 5_000, rumour: 'They say that nobody is buying games.', line: 'Somebody made far too many games, and they are nearly giving them away.', over: 'Games cost what they used to.' , from: 1950 },
  { id: 'watches', kind: 'glut', shelf: 'watch', bp: 6_000, rumour: 'They say that a box of watches has turned up.', line: 'A box of watches has turned up. Nobody has asked from where.', over: 'The watches are the usual price. Two men came and asked about the box.' },
  { id: 'trainers', kind: 'craze', shelf: 'shoes', bp: 26_000, rumour: 'A boy on the bus was offered money for his shoes, while he was in them.', line: 'Everybody has to have the shoes. There was a queue at four in the morning, with a man selling soup to it.', over: 'Nobody would be seen dead in the shoes.', from: 1978 },
  { id: 'hats', kind: 'craze', shelf: 'clothing', bp: 22_000, rumour: 'Somebody on the television wore something, and it has started.', line: 'Everybody has to have the coat. You have seen it on a dog.', over: 'The coat is over. It is on all the washing lines, being cut up for cushions.' },
  { id: 'console', kind: 'craze', shelf: 'game', bp: 24_000, rumour: 'The children all want the same thing this year.', line: 'It is the only thing that any child wants. A father has been seen crying in a car park.', over: 'They are all under beds.', from: 1965 },
  { id: 'cycling', kind: 'craze', shelf: 'bike', bp: 19_000, rumour: 'Your doctor has bought a bicycle, and has started to talk about it.', line: 'Everybody has taken up cycling, and has the clothes.', over: 'Nobody is cycling. It rained.' },
  { id: 'guitars', kind: 'craze', shelf: 'music', bp: 21_000, rumour: 'You can hear the same four notes from three different houses.', line: 'Everybody is in a band. There is nobody left to listen.', over: 'The bands have all broken up, over the van.', from: 1956 },
  { id: 'the_book', kind: 'craze', shelf: 'book', bp: 18_000, rumour: 'Three people on one train had the same book.', line: 'Everybody is reading the same book. Nobody will tell you the end.', over: 'There are nine copies of the book in the charity shop. It was the uncle.' },
  { id: 'gold', kind: 'craze', shelf: 'jewellery', bp: 20_000, rumour: 'They say that your money will be worth nothing by the spring, and to buy gold.', line: 'Everybody is buying gold. A man in a van will buy it from you.', over: 'It is spring. Your money is worth what it was, and there is a great deal of gold about.' },
];
