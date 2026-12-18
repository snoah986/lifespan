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

function bucket(year: number): string {
  if (year < 1930) return '1900';
  if (year < 1955) return '1940';
  if (year < 1975) return '1960';
  if (year < 1993) return '1980';
  if (year < 2012) return '2000';
  return '2020';
}

export function givenName(region: Region, sex: Sex, birthYear: number, rng: RandomStream): string {
  const table = byRegion(region, { uk: UK_GIVEN, us: US_GIVEN });
  return rng.pick(table[bucket(birthYear)]![sex]);
}

export function surname(region: Region, rng: RandomStream): string {
  return rng.pick(byRegion(region, { uk: UK_SURNAMES, us: US_SURNAMES }));
}
