/**
 * Standalone preview sheet for the procedural portraits.
 *
 * Shows one person through a life (age and era together), the same face across decades and cities
 * (the face must never change), and a mixed street of neighbours. Pure deterministic data; no
 * gameplay streams are touched. Run with:  npx vite src/render/portrait --port 5206
 */
import { portraitSvg, type PortraitInput } from './index';

interface Card {
  readonly who: PortraitInput;
  readonly note: string;
  readonly tags: readonly string[];
}

interface View {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly blurb: string;
  readonly className: string;
  readonly cards: readonly Card[];
}

const ADA: PortraitInput = {
  id: 'preview-ada',
  firstName: 'Ada',
  surname: 'Hale',
  sex: 'female',
  age: 34,
  year: 1985,
  familyKey: 'Hale',
};

const TOMAS: PortraitInput = {
  id: 'preview-tomas',
  firstName: 'Tomás',
  surname: 'Brandt',
  sex: 'male',
  age: 34,
  year: 1985,
  familyKey: 'Brandt',
};

const AGES: readonly number[] = [1, 6, 14, 26, 42, 60, 76, 92];
const ERA_YEARS: readonly number[] = [1955, 1965, 1975, 1985, 1995, 2007, 2025];
const CITIES: readonly string[] = ['london', 'new_york', 'berlin'];

const people: readonly PortraitInput[] = [
  { id: 'n-1', firstName: 'Priya', surname: 'Nair', sex: 'female', age: 28, year: 1978, familyKey: 'Nair', city: 'london' },
  { id: 'n-2', firstName: 'Samuel', surname: 'Okafor', sex: 'male', age: 61, year: 1994, familyKey: 'Okafor', city: 'new_york' },
  { id: 'n-3', firstName: 'Greta', surname: 'Vogel', sex: 'female', age: 81, year: 2018, familyKey: 'Vogel', city: 'berlin' },
  { id: 'n-4', firstName: 'Joe', surname: 'Marsh', sex: 'male', age: 9, year: 1962, familyKey: 'Marsh', city: 'london' },
  { id: 'n-5', firstName: 'Lena', surname: 'Brandt', sex: 'female', age: 45, year: 2022, familyKey: 'Brandt', city: 'berlin' },
  { id: 'n-6', firstName: 'Marcus', surname: 'Reid', sex: 'male', age: 47, year: 2013, familyKey: 'Reid', city: 'new_york' },
  { id: 'n-7', firstName: 'Yuki', surname: 'Tan', sex: 'female', age: 17, year: 2003, familyKey: 'Tan', city: 'london' },
  { id: 'n-8', firstName: 'Ali', surname: 'Haddad', sex: 'male', age: 32, year: 1971, familyKey: 'Haddad', city: 'berlin' },
  { id: 'n-9', firstName: 'Bess', surname: 'Hale', sex: 'female', age: 74, year: 1957, familyKey: 'Hale', city: 'london' },
  { id: 'n-10', firstName: 'Theo', surname: 'Hale', sex: 'male', age: 12, year: 1988, familyKey: 'Hale', city: 'london' },
  { id: 'n-11', firstName: 'Rosa', surname: 'Delgado', sex: 'female', age: 55, year: 1999, familyKey: 'Delgado', city: 'new_york' },
  { id: 'n-12', firstName: 'Karl', surname: 'Vogel', sex: 'male', age: 88, year: 2026, familyKey: 'Vogel', city: 'berlin' },
];

export const VIEWS: readonly View[] = [
  {
    id: 'ages',
    label: 'One life',
    title: 'One person through eight ages',
    blurb: 'Born 1949 in London. Face, hair, posture and clothes age with the decade.',
    className: 'ages',
    cards: AGES.map((age) => ({
      who: { ...ADA, id: 'life-ada', age, year: 1949 + age, city: 'london', familyKey: 'Hale' },
      note: `Age ${age} · ${1949 + age}`,
      tags: [`age ${age}`],
    })),
  },
  {
    id: 'eras',
    label: 'Eras & cities',
    title: 'Same face across decades and cities',
    blurb: 'Top row: Ada at 34 in seven eras. Bottom row: the same face and traits in London, New York and Berlin.',
    className: 'eras',
    cards: [
      ...ERA_YEARS.map((year) => ({
        who: { ...ADA, age: 34, year, city: 'london' },
        note: `Year ${year}`,
        tags: [String(year)],
      })),
      ...CITIES.map((city) => ({
        who: { ...ADA, age: 34, year: 2025, city },
        note: `${city.replace('_', ' ')} · same face`,
        tags: [city.replace('_', ' ')],
      })),
      ...CITIES.map((city) => ({
        who: { ...TOMAS, age: 34, year: 2025, city },
        note: `Tomás · ${city.replace('_', ' ')}`,
        tags: [city.replace('_', ' ')],
      })),
      { who: { ...ADA, id: 'twin-1', firstName: 'Kate', surname: 'Hale', age: 34, year: 2025, familyKey: 'Hale', city: 'london' }, note: 'Sibling · same family', tags: ['kin'] },
      { who: { ...ADA, id: 'twin-2', firstName: 'Nora', surname: 'Hale', age: 52, year: 2025, familyKey: 'Hale', city: 'london' }, note: 'Sibling at 52 · same family', tags: ['kin'] },
    ],
  },
  {
    id: 'people',
    label: 'Neighbours',
    title: 'A street of neighbours',
    blurb: 'Varied ages, eras, families and places. Every face is fixed by id and family, never random.',
    className: '',
    cards: people.map((who) => ({
      who,
      note: `${who.age} · ${who.year} · ${(who.city ?? 'london').replace('_', ' ')}`,
      tags: [who.sex === 'female' ? 'F' : 'M', `age ${who.age}`, (who.city ?? 'london').slice(0, 2)],
    })),
  },
];

const tabsHost = document.querySelector<HTMLElement>('#tabs');
const sheet = document.querySelector<HTMLElement>('#sheet');
const summary = document.querySelector<HTMLElement>('#summary');
const count = document.querySelector<HTMLElement>('#count');

if (!tabsHost || !sheet || !summary || !count) {
  throw new Error('Portrait preview: markup is missing');
}

const tabs: HTMLElement = tabsHost;
const grid: HTMLElement = sheet;
const summaryEl: HTMLElement = summary;
const countEl: HTMLElement = count;

let viewIndex = 0;

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function renderTabs(): void {
  tabs.innerHTML = '';
  VIEWS.forEach((view, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tab';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(index === viewIndex));
    button.dataset.view = view.id;
    button.textContent = view.label;
    button.addEventListener('click', () => select(index));
    tabs.appendChild(button);
  });
}

function render(): void {
  const view = VIEWS[viewIndex]!;
  grid.className = view.className;
  grid.innerHTML = view.cards
    .map((card) => {
      const tags = card.tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join('');
      return `<article class="card">
        <div class="face">${portraitSvg(card.who)}</div>
        <div class="name">${esc(card.who.firstName)} ${esc(card.who.surname)}</div>
        <div class="meta">${tags}${esc(card.note)}</div>
      </article>`;
    })
    .join('');
  summaryEl.innerHTML = `<b>${esc(view.title)}</b><br />${esc(view.blurb)}`;
  countEl.textContent = `${view.cards.length} portraits · view ${viewIndex + 1} of ${VIEWS.length}`;
  tabs.querySelectorAll<HTMLButtonElement>('button.tab').forEach((button, index) => {
    button.setAttribute('aria-selected', String(index === viewIndex));
  });
}

function select(index: number): void {
  viewIndex = ((index % VIEWS.length) + VIEWS.length) % VIEWS.length;
  render();
}

function step(delta: number): void {
  viewIndex = (viewIndex + delta + VIEWS.length) % VIEWS.length;
  render();
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'ArrowRight' || event.code === 'KeyD') {
    event.preventDefault();
    step(1);
  } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
    event.preventDefault();
    step(-1);
  } else if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3') {
    const index = Number(event.code.slice(-1)) - 1;
    if (index < VIEWS.length) {
      event.preventDefault();
      select(index);
    }
  }
});

renderTabs();
render();
