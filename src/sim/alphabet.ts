/** Litery, przykłady i słowa trybu nauki. Kolejność wypraw: słowa używają tylko liter już poznanych. */
export interface Letter {
  id: string;
  /** Nazwa litery wymawiana przez głos gry. */
  say: string;
  word: string;
  emoji: string;
}

const L = (id: string, say: string, word: string, emoji: string): Letter => ({ id, say, word, emoji });

export const LETTERS: Letter[] = [
  L('A', 'a', 'arbuz', '🍉'), L('M', 'em', 'motyl', '🦋'), L('O', 'o', 'okulary', '👓'),
  L('T', 'te', 'tort', '🎂'), L('E', 'e', 'ekran', '🖥️'), L('L', 'el', 'lew', '🦁'),
  L('I', 'i', 'indyk', '🦃'), L('K', 'ka', 'kot', '🐱'), L('D', 'de', 'dom', '🏠'),
  L('S', 'es', 'słoń', '🐘'), L('N', 'en', 'nos', '👃'), L('P', 'pe', 'pies', '🐶'),
  L('R', 'er', 'ryba', '🐟'), L('B', 'be', 'banan', '🍌'), L('U', 'u', 'ucho', '👂'),
  L('Y', 'y', 'tygrys', '🐯'), L('J', 'jot', 'jabłko', '🍎'), L('W', 'wu', 'wieloryb', '🐳'),
  L('C', 'ce', 'cytryna', '🍋'), L('G', 'gie', 'gitara', '🎸'), L('Z', 'zet', 'zebra', '🦓'),
  L('Ł', 'eł', 'łódka', '⛵'), L('H', 'ha', 'hamburger', '🍔'), L('F', 'ef', 'flaga', '🚩'),
  L('Ż', 'żet', 'żaba', '🐸'), L('Ó', 'o z kreską', 'król', '🤴'), L('Ś', 'eś', 'świnka', '🐷'),
  L('Ą', 'ą', 'wąż', '🐍'), L('Ę', 'ę', 'księżyc', '🌙'), L('Ć', 'cie', 'liść', '🍁'),
  L('Ń', 'eń', 'koń', '🐴'), L('Ź', 'ziet', 'źrebak', '🐎'),
];

export const upper = (s: string) => s.toLocaleUpperCase('pl');
export const lower = (s: string) => s.toLocaleLowerCase('pl');
const byId = new Map(LETTERS.map((l) => [l.id, l]));
export const letter = (id: string) => byId.get(id)!;
/** „jak arbuz”, a dla liter ze środka wyrazu „jak w słowie tygrys”. */
export const example = (l: Letter) => (upper(l.word).startsWith(l.id) ? `jak ${l.word}` : `jak w słowie ${l.word}`);

export interface Word { text: string; emoji: string }
export interface Lesson { letters: string[]; words: Word[] }
const lesson = (letters: string, ...words: [string, string][]): Lesson => ({
  letters: [...letters],
  words: words.map(([text, emoji]) => ({ text, emoji })),
});

export const LESSONS: Lesson[] = [
  lesson('AMO', ['MAMA', '👩']),
  lesson('TEL', ['TATA', '👨'], ['LATO', '☀️'], ['LAMA', '🦙']),
  lesson('IKD', ['KOT', '🐱'], ['DOM', '🏠'], ['OKO', '👁️']),
  lesson('SNP', ['NOS', '👃'], ['SOK', '🥤'], ['PIES', '🐶']),
  lesson('RBU', ['BUT', '👟'], ['ROBOT', '🤖'], ['KRAB', '🦀']),
  lesson('YJW', ['RYBA', '🐟'], ['WODA', '💧'], ['JAJO', '🥚']),
  lesson('CGZ', ['CYRK', '🎪'], ['ZEBRA', '🦓'], ['ZEGAR', '⏰']),
  lesson('ŁHF', ['ŁAPA', '🐾'], ['FALA', '🌊'], ['HOTEL', '🏨']),
  lesson('ŻÓŚ', ['ŻABA', '🐸'], ['KRÓL', '🤴'], ['ŚLIMAK', '🐌']),
  lesson('ĄĘĆ', ['WĄŻ', '🐍'], ['RĘKA', '✋'], ['LIŚĆ', '🍁']),
  lesson('ŃŹ', ['KOŃ', '🐴'], ['ŹREBAK', '🐎']),
];

/** Litery, które brzmią tak samo, nie mogą pływać obok siebie. */
export const soundsLike = (a: string, b: string) => a !== b && 'UÓ'.includes(a) && 'UÓ'.includes(b);

/** Dwa przejścia alfabetu: wielkie, potem małe. Dalej wyprawy powtarzają się na zmianę. */
export const TRIPS = LESSONS.length * 2;
export const lessonOf = (trip: number) => LESSONS[trip % LESSONS.length];
export const isSmall = (trip: number) => Math.floor(trip / LESSONS.length) % 2 === 1;
/** Litery poznane przed tą wyprawą. */
export const knownBefore = (trip: number) =>
  trip >= LESSONS.length ? LETTERS.map((l) => l.id) : LESSONS.slice(0, trip).flatMap((l) => l.letters);

/** Tyle bezbłędnych wypraw oznacza literę umianą. */
export const MASTERED = 3;
export interface LetterProgress {
  /** Numer następnej wyprawy, od zera. */
  trip: number;
  /** Wyprawy, w których dziecko trafiało literę za pierwszym razem. */
  good: Record<string, number>;
  /** Ostatnia wyprawa była powtórką trudnych liter; dwie z rzędu się nie zdarzają. */
  reviewed?: boolean;
  /** Niedawne pomyłki; im więcej, tym częściej litera wraca. */
  miss: Record<string, number>;
}
