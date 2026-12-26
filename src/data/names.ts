/**
 * Era- and region-weighted given names and surnames for procedurally generated people.
 * Lists are broad popularity buckets by birth decade, not exact rankings.
 */
import type { RandomStream } from '../engine/rng';
import { byRegion, type Region } from '../world/countries';

type Sex = 'female' | 'male';

const UK_GIVEN: Record<string, Record<Sex, string[]>> = {
  '1900': {
    male: ['William', 'John', 'George', 'Thomas', 'Arthur', 'Frederick', 'Albert', 'Charles', 'Harry', 'Ernest', 'Walter', 'Alfred', 'Sidney', 'Herbert', 'Leonard'],
    female: ['Mary', 'Florence', 'Doris', 'Edith', 'Dorothy', 'Annie', 'Margaret', 'Elsie', 'Ivy', 'Lilian', 'Gladys', 'Winifred', 'Ethel', 'Violet', 'Hilda'],
  },
  '1940': {
    male: ['John', 'David', 'Michael', 'Peter', 'Robert', 'Anthony', 'Brian', 'Alan', 'Terence', 'Kenneth', 'Derek', 'Roy', 'Barry', 'Colin', 'Keith', 'Raymond'],
    female: ['Margaret', 'Patricia', 'Christine', 'Mary', 'Jean', 'Ann', 'Susan', 'Janet', 'Maureen', 'Barbara', 'Pauline', 'Sheila', 'Brenda', 'Valerie', 'Carol', 'Sandra'],
  },
  '1960': {
    male: ['David', 'Paul', 'Andrew', 'Mark', 'John', 'Michael', 'Stephen', 'Ian', 'Robert', 'Richard', 'Gary', 'Simon', 'Neil', 'Darren', 'Kevin', 'Martin'],
    female: ['Susan', 'Julie', 'Karen', 'Jacqueline', 'Deborah', 'Tracey', 'Jane', 'Helen', 'Diane', 'Sharon', 'Alison', 'Amanda', 'Nicola', 'Lorraine', 'Elaine', 'Joanne'],
  },
  '1980': {
    male: ['Christopher', 'James', 'David', 'Daniel', 'Michael', 'Matthew', 'Andrew', 'Richard', 'Paul', 'Mark', 'Thomas', 'Adam', 'Robert', 'Lee', 'Craig', 'Wayne'],
    female: ['Sarah', 'Claire', 'Emma', 'Laura', 'Rebecca', 'Gemma', 'Rachel', 'Kelly', 'Lisa', 'Nicola', 'Stacey', 'Louise', 'Michelle', 'Hayley', 'Kerry', 'Katie'],
  },
  '2000': {
    male: ['Jack', 'Thomas', 'Joshua', 'Oliver', 'Harry', 'James', 'William', 'Samuel', 'Daniel', 'Charlie', 'Benjamin', 'Joseph', 'Callum', 'George', 'Jake', 'Alfie', 'Mohammed'],
    female: ['Chloe', 'Emily', 'Megan', 'Jessica', 'Sophie', 'Charlotte', 'Hannah', 'Lauren', 'Rebecca', 'Lucy', 'Amy', 'Georgia', 'Katie', 'Bethany', 'Ellie', 'Olivia', 'Amelia'],
  },
  '2020': {
    male: ['Noah', 'Oliver', 'George', 'Arthur', 'Leo', 'Harry', 'Oscar', 'Charlie', 'Jack', 'Henry', 'Freddie', 'Archie', 'Theo', 'Luca', 'Muhammad', 'Ethan'],
    female: ['Olivia', 'Amelia', 'Isla', 'Ava', 'Ivy', 'Freya', 'Lily', 'Florence', 'Mia', 'Willow', 'Rosie', 'Sophia', 'Grace', 'Evelyn', 'Poppy', 'Aria'],
  },
};

const US_GIVEN: Record<string, Record<Sex, string[]>> = {
  '1900': {
    male: ['John', 'William', 'James', 'George', 'Charles', 'Robert', 'Joseph', 'Frank', 'Edward', 'Henry', 'Walter', 'Harry'],
    female: ['Mary', 'Helen', 'Margaret', 'Anna', 'Ruth', 'Elizabeth', 'Dorothy', 'Marie', 'Florence', 'Mildred', 'Alice', 'Ethel'],
  },
  '1940': {
    male: ['James', 'Robert', 'John', 'William', 'Richard', 'David', 'Charles', 'Thomas', 'Michael', 'Ronald', 'Larry', 'Donald', 'Gary', 'Kenneth'],
    female: ['Mary', 'Linda', 'Barbara', 'Patricia', 'Carol', 'Sandra', 'Nancy', 'Sharon', 'Judith', 'Susan', 'Betty', 'Carolyn', 'Margaret', 'Shirley'],
  },
  '1960': {
    male: ['Michael', 'David', 'John', 'James', 'Robert', 'Mark', 'William', 'Richard', 'Thomas', 'Jeffrey', 'Steven', 'Joseph', 'Timothy', 'Kevin'],
    female: ['Lisa', 'Mary', 'Karen', 'Susan', 'Kimberly', 'Patricia', 'Linda', 'Donna', 'Michelle', 'Cynthia', 'Sandra', 'Deborah', 'Tammy', 'Pamela'],
  },
  '1980': {
    male: ['Michael', 'Christopher', 'Matthew', 'Joshua', 'David', 'James', 'Daniel', 'Robert', 'John', 'Joseph', 'Jason', 'Justin', 'Andrew', 'Ryan'],
    female: ['Jessica', 'Jennifer', 'Amanda', 'Ashley', 'Sarah', 'Stephanie', 'Melissa', 'Nicole', 'Elizabeth', 'Heather', 'Tiffany', 'Michelle', 'Amber', 'Megan'],
  },
  '2000': {
    male: ['Jacob', 'Michael', 'Joshua', 'Matthew', 'Ethan', 'Andrew', 'Daniel', 'Anthony', 'Christopher', 'Joseph', 'William', 'Alexander', 'Ryan', 'David'],
    female: ['Emily', 'Hannah', 'Madison', 'Ashley', 'Sarah', 'Alexis', 'Samantha', 'Jessica', 'Elizabeth', 'Taylor', 'Lauren', 'Alyssa', 'Kayla', 'Abigail'],
  },
  '2020': {
    male: ['Liam', 'Noah', 'Oliver', 'Elijah', 'Mateo', 'Lucas', 'Levi', 'Asher', 'James', 'Leo', 'Ezra', 'Milo', 'Kai', 'Julian', 'Aiden', 'Daniel'],
    female: ['Olivia', 'Emma', 'Amelia', 'Sophia', 'Isabella', 'Ava', 'Mia', 'Evelyn', 'Luna', 'Harper', 'Camila', 'Sofia', 'Aria', 'Nora', 'Layla', 'Zoe'],
  },
};

const UK_SURNAMES = [
  'Smith', 'Jones', 'Taylor', 'Brown', 'Williams', 'Wilson', 'Johnson', 'Davies', 'Robinson', 'Wright', 'Thompson', 'Evans',
  'Walker', 'White', 'Roberts', 'Green', 'Hall', 'Wood', 'Jackson', 'Clarke', 'Patel', 'Hughes', 'Edwards', 'Turner',
  'Harris', 'Martin', 'Cooper', 'Hill', 'Ward', 'Morris', 'Moore', 'Clark', 'Lee', 'King', 'Baker', 'Harrison', 'Morgan',
  'Allen', 'James', 'Scott', 'Phillips', 'Watson', 'Davis', 'Parker', 'Price', 'Bennett', 'Young', 'Griffiths', 'Mitchell',
  'Kelly', 'Cook', 'Carter', 'Richardson', 'Bailey', 'Collins', 'Bell', 'Shaw', 'Murphy', 'Miller', 'Cox', 'Richards',
  'Khan', 'Marshall', 'Anderson', 'Simpson', 'Ellis', 'Adams', 'Singh', 'Begum', 'Wilkinson', 'Foster', 'Chapman', 'Powell',
  'Webb', 'Rogers', 'Gray', 'Mason', 'Ali', 'Hunt', 'Hussain', 'Campbell', 'Matthews', 'Owen', 'Palmer', 'Holmes', 'Mills',
  'Barnes', 'Knight', 'Lloyd', 'Butler', 'Russell', 'Barker', 'Fisher', 'Stevens', 'Jenkins', 'Murray', 'Dixon', 'Harvey',
];

const US_SURNAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Garcia', 'Rodriguez', 'Wilson', 'Martinez',
  'Anderson', 'Taylor', 'Thomas', 'Hernandez', 'Moore', 'Martin', 'Jackson', 'Thompson', 'White', 'Lopez', 'Lee',
  'Gonzalez', 'Harris', 'Clark', 'Lewis', 'Robinson', 'Walker', 'Perez', 'Hall', 'Young', 'Allen', 'Sanchez', 'Wright',
  'King', 'Scott', 'Green', 'Baker', 'Adams', 'Nelson', 'Hill', 'Ramirez', 'Campbell', 'Mitchell', 'Roberts', 'Carter',
  'Phillips', 'Evans', 'Turner', 'Torres', 'Parker', 'Collins', 'Edwards', 'Stewart', 'Flores', 'Morris', 'Nguyen',
  'Murphy', 'Rivera', 'Cook', 'Rogers', 'Morgan', 'Peterson', 'Cooper', 'Reed', 'Bailey', 'Bell', 'Gomez', 'Kelly',
  'Howard', 'Ward', 'Cox', 'Diaz', 'Richardson', 'Wood', 'Watson', 'Brooks', 'Bennett', 'Gray', 'James', 'Reyes',
  'Cohen', 'Goldberg', 'Russo', 'Romano', 'Esposito', 'O\'Brien', 'Sullivan', 'Kowalski', 'Chen', 'Wong', 'Schwartz',
];

/**
 * Germany: the most popular names of representative birth years from beliebte-vornamen.de (Knud Bielefeld's
 * sampled rankings since 1890; no official statistics exist), two years per bucket: 1915+1925, 1940+1950,
 * 1965+1970, 1985+1990, 2000+2005. The 2020 bucket is the 2025 national top ten plus Berlin's 2024 list, as given
 * by en.wikipedia "List of most popular given names". National lists, East and West pooled.
 */
const DE_GIVEN: Record<string, Record<Sex, string[]>> = {
  '1900': {
    male: ['Hans', 'Karl', 'Walter', 'Wilhelm', 'Herbert', 'Werner', 'Heinz', 'Otto', 'Ernst', 'Kurt', 'Hermann', 'Günther', 'Gerhard', 'Helmut', 'Erich'],
    female: ['Gertrud', 'Elfriede', 'Hildegard', 'Erna', 'Margarete', 'Hertha', 'Ilse', 'Irmgard', 'Lieselotte', 'Frieda', 'Käthe', 'Ursula', 'Gerda', 'Ingeborg', 'Edith'],
  },
  '1940': {
    male: ['Peter', 'Klaus', 'Hans', 'Jürgen', 'Dieter', 'Günther', 'Horst', 'Manfred', 'Uwe', 'Wolfgang', 'Werner', 'Rolf', 'Michael', 'Bernd', 'Helmut', 'Rainer'],
    female: ['Karin', 'Ingrid', 'Helga', 'Renate', 'Elke', 'Ursula', 'Erika', 'Christa', 'Gisela', 'Monika', 'Brigitte', 'Angelika', 'Marion', 'Barbara', 'Jutta', 'Gabriele'],
  },
  '1960': {
    male: ['Thomas', 'Michael', 'Andreas', 'Stefan', 'Frank', 'Torsten', 'Jörg', 'Ralf', 'Matthias', 'Christian', 'Dirk', 'Jens', 'Sven', 'Markus', 'Oliver', 'Martin'],
    female: ['Sabine', 'Petra', 'Claudia', 'Susanne', 'Andrea', 'Martina', 'Birgit', 'Anja', 'Kerstin', 'Heike', 'Katrin', 'Nicole', 'Stefanie', 'Tanja', 'Sandra', 'Silke'],
  },
  '1980': {
    male: ['Christian', 'Daniel', 'Sebastian', 'Alexander', 'Stefan', 'Jan', 'Tobias', 'Florian', 'Philipp', 'Dennis', 'Patrick', 'Marcel', 'Kevin', 'Michael', 'Benjamin', 'Fabian'],
    female: ['Julia', 'Stefanie', 'Jennifer', 'Katharina', 'Sarah', 'Anna', 'Sandra', 'Nadine', 'Christina', 'Jessica', 'Nina', 'Melanie', 'Lisa', 'Sabrina', 'Vanessa', 'Laura'],
  },
  '2000': {
    male: ['Lukas', 'Jan', 'Tim', 'Finn', 'Leon', 'Niklas', 'Tom', 'Jonas', 'Jannik', 'Luca', 'Maximilian', 'Philipp', 'Paul', 'Felix', 'Julian', 'Louis'],
    female: ['Anna', 'Lea', 'Sarah', 'Hannah', 'Michelle', 'Laura', 'Lisa', 'Lara', 'Lena', 'Julia', 'Leonie', 'Marie', 'Johanna', 'Sophie', 'Emily', 'Lilly'],
  },
  '2020': {
    male: ['Noah', 'Matteo', 'Elias', 'Theo', 'Leo', 'Luca', 'Paul', 'Leon', 'Emil', 'Felix', 'Mohammed', 'Liam', 'Henry', 'Oskar', 'Finn'],
    female: ['Sophia', 'Emma', 'Emilia', 'Hannah', 'Lina', 'Mia', 'Clara', 'Ella', 'Mila', 'Lia', 'Mathilda', 'Charlotte'],
  },
};

/** The 30 most common German surnames (de.wikipedia "Liste der häufigsten Familiennamen in Deutschland"). */
const DE_SURNAMES = [
  'Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Schulz', 'Bauer', 'Becker',
  'Meier', 'Hoffmann', 'Koch', 'Klein', 'Richter', 'Wolf', 'Schwarz', 'Schäfer', 'Neumann', 'Schröder',
  'Braun', 'Zimmermann', 'Krüger', 'Hartmann', 'Werner', 'Lange', 'Lehmann', 'König', 'Krause', 'Schulze',
];

function bucket(year: number): string {
  if (year < 1930) return '1900';
  if (year < 1955) return '1940';
  if (year < 1975) return '1960';
  if (year < 1993) return '1980';
  if (year < 2012) return '2000';
  return '2020';
}

/** Given names that fit a family surname, so a family does not read as two cultures spliced together. */
const UK_SURNAME_GIVEN: Record<string, Record<Sex, string[]>> = {
  'south-asian-muslim': {
    male: ['Mohammed', 'Muhammad', 'Ali', 'Imran', 'Yusuf', 'Omar', 'Hassan', 'Tariq', 'Ibrahim', 'Rashid'],
    female: ['Aisha', 'Fatima', 'Zainab', 'Maryam', 'Aaliyah', 'Sana', 'Nadia', 'Shabana', 'Yasmin', 'Amina'],
  },
  'south-asian': {
    male: ['Raj', 'Amit', 'Sanjay', 'Vikram', 'Arjun', 'Ravi', 'Deepak', 'Sunil'],
    female: ['Priya', 'Anita', 'Sunita', 'Meera', 'Kavita', 'Asha', 'Nisha', 'Rekha'],
  },
};
const US_SURNAME_GIVEN: Record<string, Record<Sex, string[]>> = {
  hispanic: {
    male: ['José', 'Luis', 'Carlos', 'Miguel', 'Jorge', 'Diego', 'Mateo', 'Rafael'],
    female: ['María', 'Sofía', 'Lucía', 'Elena', 'Rosa', 'Camila', 'Isabel', 'Carmen'],
  },
  vietnamese: {
    male: ['Minh', 'Anh', 'Duc', 'Huy', 'Khanh', 'Long', 'Nam', 'Tuan'],
    female: ['Linh', 'Mai', 'Lan', 'Thao', 'Trang', 'Ngoc', 'Huong', 'Vy'],
  },
};
const UK_MUSLIM_SURNAMES = new Set(['Khan', 'Begum', 'Ali', 'Hussain']);
const UK_SOUTH_ASIAN_SURNAMES = new Set(['Patel', 'Singh']);
const US_HISPANIC_SURNAMES = new Set(['Garcia', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Perez', 'Sanchez', 'Ramirez', 'Torres', 'Flores']);
const US_VIETNAMESE_SURNAMES = new Set(['Nguyen']);

export function givenName(region: Region, sex: Sex, birthYear: number, rng: RandomStream, familySurname?: string): string {
  if (familySurname) {
    const ukGroup = UK_MUSLIM_SURNAMES.has(familySurname) ? 'south-asian-muslim' : UK_SOUTH_ASIAN_SURNAMES.has(familySurname) ? 'south-asian' : undefined;
    const usGroup = US_HISPANIC_SURNAMES.has(familySurname) ? 'hispanic' : US_VIETNAMESE_SURNAMES.has(familySurname) ? 'vietnamese' : undefined;
    const fit = byRegion(region, {
      uk: ukGroup ? UK_SURNAME_GIVEN[ukGroup] : undefined,
      us: usGroup ? US_SURNAME_GIVEN[usGroup] : undefined,
      de: undefined,
    });
    if (fit) {
      // Ali is a first name and a surname. Nobody is called Ali Ali.
      const names = fit[sex];
      const first = rng.pick(names);
      return first === familySurname ? names[(names.indexOf(first) + 1) % names.length]! : first;
    }
  }
  const table = byRegion(region, { uk: UK_GIVEN, us: US_GIVEN, de: DE_GIVEN });
  return rng.pick(table[bucket(birthYear)]![sex]);
}

export function surname(region: Region, rng: RandomStream): string {
  return rng.pick(byRegion(region, { uk: UK_SURNAMES, us: US_SURNAMES, de: DE_SURNAMES }));
}
