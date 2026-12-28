import { World } from './world';
import { knownBefore, isSmall, LESSONS, lessonOf, lower, MASTERED, soundsLike, type LetterProgress, type Word } from './alphabet';

/** Liczby trybu literek. */
export const LCFG = {
  half: 1400,
  speedMul: 0.55,
  radius: 34,
  bubble: 52,
  spread: 440, // najmniejsza odległość między bańkami
  clear: 480, // tyle wolnego miejsca wokół głowy, gdy pojawiają się nowe bańki
  gap: 1.1, // przerwa po trafieniu
  wordGap: 2.6, // przerwa po ułożonym słowie
  talkMax: 6, // najdłuższe czekanie na koniec wypowiedzi
  hintAfter: 15, // sekundy szukania do podpowiedzi
  hintMistakes: 2,
  copies: 2, // ile razy każda litera lekcji jest na planszy do wyczyszczenia
  reviews: 3,
  hard: 3, // tyle mylonych liter daje osobną wyprawę z powtórką
  feed: 5, // litery w wyzwaniu
  rush: 1.5, // o tyle razy szybciej płynie wąż do ostatniej, dalekiej litery przy czyszczeniu planszy
  near: 350, // bliżej litery wąż płynie już zwykłym tempem
  tries: 3, // tyle pomyłek w wyzwaniu, zanim zacznie się lekcja
};

export type Stage = 'meet' | 'clear' | 'word' | 'feed';
export interface Task { stage: Stage; letter: string; others: number; word?: Word; pos?: number }
export interface Bubble { letter: string; x: number; y: number; vx: number; vy: number; age: number; tint: number; cool: number }
/** Bańka, która znika po trafieniu właściwej litery; t od 0 do 1. */
export interface Fading { bubble: Bubble; t: number }
export interface Flying { letter: string; x: number; y: number; t: number; tint: number }
export type LetterNews =
  | { type: 'task'; task: Task; first: boolean }
  | { type: 'right'; letter: string }
  | { type: 'clean' }
  | { type: 'wrong'; letter: string; target: string }
  | { type: 'word'; word: Word }
  | { type: 'slip'; letter: string; target: string; left: number }
  | { type: 'lesson'; letter: string }
  | { type: 'hint'; task: Task }
  | { type: 'done' };

const TINTS = [0xff6b7d, 0xff9d3c, 0xe8b71a, 0x35c98a, 0x3aa6f5, 0x8d7bff, 0xe46bd6];

export interface LetterOptions { seed: number; name: string; skin: number; progress: LetterProgress; challenge?: boolean }

/**
 * Wyprawa po literki: bez zegara, przeciwników i przegranej. Zaczyna się wyzwaniem: pięć liter z rzędu
 * bez pomyłki kończy ją od razu. Po `LCFG.tries` pomyłkach zamienia się w pełną lekcję.
 */
export class LetterWorld extends World {
  readonly trip: number;
  readonly small: boolean;
  /** Powtórka: same trudne litery zamiast nowych. */
  readonly review: boolean;
  /** Litery tej wyprawy. */
  readonly letters: string[];
  tasks: Task[];
  challenge: boolean;
  /** Pozostałe próby wyzwania. */
  tries = LCFG.tries;
  /** W wyzwaniu: tę literę dziecko właśnie pomyliło, więc widać, jak wygląda. */
  slipped = false;
  at = -1;
  bubbles: Bubble[] = [];
  fading: Fading[] = [];
  /** Zjedzone litery, noszone na ciele węża. */
  beads: { letter: string; tint: number }[] = [];
  flying: Flying[] = [];
  fed = 0;
  news: LetterNews[] = [];
  hint = false;
  /** Wynik liter pytanych w tej wyprawie: true, gdy za każdym razem trafione od razu. */
  score = new Map<string, boolean>();
  /** Pomyłki już dopisane do postępów. */
  noted = new Set<string>();
  /** Ustawia gra: głos właśnie mówi. Wtedy nie ma nowych liter ani reakcji na pomyłki, żeby go nie urywać. */
  talking = false;
  private readonly lesson: Task[];
  private talkT = 0;
  private resting = true;
  private gap = 0.6;
  private search = 0;
  private mistakes = 0;

  constructor(opts: LetterOptions) {
    super({ seed: opts.seed, name: opts.name, skin: opts.skin, bots: 0, half: LCFG.half, speedMul: LCFG.speedMul });
    this.foods = [];
    this.items = [];
    this.boss.alive = false;
    this.trip = opts.progress.trip;
    this.small = isSmall(this.trip);
    const { miss, reviewed } = opts.progress;
    const hard = this.shuffle(knownBefore(this.trip).filter((l) => miss[l])).sort((a, b) => miss[b] - miss[a]);
    this.review = !reviewed && hard.length >= LCFG.hard;
    // Mylone litery zawsze idą pierwsze.
    this.letters = this.review
      ? hard.slice(0, LCFG.hard)
      : this.shuffle([...lessonOf(this.trip).letters]).sort((a, b) => (miss[b] ?? 0) - (miss[a] ?? 0));
    const p = this.player;
    p.r = LCFG.radius;
    p.len = this.targetLen();
    p.layTrail();
    this.lesson = this.plan(opts.progress);
    this.challenge = opts.challenge ?? false;
    this.tasks = this.challenge ? this.quiz(opts.progress) : this.lesson;
  }

  get task(): Task | undefined {
    return this.tasks[this.at];
  }
  get progress() {
    return Math.min(1, Math.max(0, this.at) / this.tasks.length);
  }
  /** Zapis litery w tej wyprawie: wielka albo mała. */
  glyph(s: string) {
    return this.small ? lower(s) : s;
  }

  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /** Poznane wcześniej litery do powtórki: najpierw mylone, potem jeszcze nieumiane. */
  private reviews(pr: LetterProgress, n: number) {
    const fresh = this.letters;
    const old = this.shuffle(knownBefore(this.trip).filter((l) => !fresh.includes(l)));
    const weight = (l: string) => (pr.miss[l] ?? 0) * 10 + Math.max(0, MASTERED - (pr.good[l] ?? 0));
    return old.sort((a, b) => weight(b) - weight(a)).slice(0, n);
  }

  /** Wyzwanie: najpierw mylone litery, potem wszystkie nowe i zwykła powtórka. Brakujące miejsca zajmują nowe. */
  private quiz(pr: LetterProgress): Task[] {
    const fresh = this.letters;
    const old = this.reviews(pr, LCFG.feed - fresh.length);
    const list = [...old.filter((l) => pr.miss[l]), ...fresh, ...old.filter((l) => !pr.miss[l])];
    for (let i = 0; list.length < LCFG.feed; i++) list.push(fresh[i % fresh.length]);
    return list.map((letter) => ({ stage: 'feed', letter, others: 3 }));
  }

  private plan(pr: LetterProgress): Task[] {
    const fresh = this.letters;
    const review = this.reviews(pr, LCFG.reviews);
    const hard = review.filter((l) => pr.miss[l]);
    // Każdą literę pokazujemy raz, mylone najpierw.
    const out: Task[] = [...hard, ...fresh].map((letter) => ({ stage: 'meet', letter, others: 0 }));
    // Na planszy nie ma dwóch liter, które brzmią tak samo.
    const set: string[] = [];
    for (const l of [...hard, ...fresh, ...review]) if (!set.includes(l) && !set.some((o) => soundsLike(o, l))) set.push(l);
    const again = set.filter((l) => hard.includes(l) || fresh.includes(l));
    // Pełne kolejki po sobie: do ostatniej rundy na planszy jest z czego wybierać.
    let last = '';
    for (let i = 0; i < LCFG.copies; i++) {
      const round = this.shuffle([...(i ? again : set)]);
      if (round[0] === last) round.push(round.shift()!);
      for (const letter of round) out.push({ stage: 'clear', letter, others: 0 });
      last = round[round.length - 1];
    }
    const word = this.pickWord();
    [...word.text].forEach((letter, pos) => out.push({ stage: 'word', letter, others: 2, word, pos }));
    // Strażnik prosi raz o każdą ćwiczoną literę.
    for (const letter of this.shuffle([...new Set([...fresh, ...review])])) out.push({ stage: 'feed', letter, others: 3 });
    return out;
  }

  /** Słowo z lekcji, a w powtórce znane słowo z jak największą liczbą trudnych liter. */
  private pickWord(): Word {
    if (!this.review) return this.shuffle([...lessonOf(this.trip).words])[0];
    const known = knownBefore(this.trip);
    const words = this.shuffle(LESSONS.flatMap((l) => l.words).filter((w) => [...w.text].every((c) => known.includes(c))));
    const hits = (w: Word) => this.letters.filter((l) => w.text.includes(l)).length;
    return words.sort((a, b) => hits(b) - hits(a))[0];
  }

  /** Mnożnik prędkości przy czyszczeniu planszy: rośnie, gdy zostało mało liter, a szukana jest daleko. */
  private rush() {
    const g = this.task?.stage === 'clear' && !this.resting ? this.goal : null;
    if (!g) return 1;
    const total = this.tasks.filter((t) => t.stage === 'clear').length;
    const few = 1 - (this.bubbles.length - 1) / Math.max(1, total - 1);
    const far = Math.min(1, Math.max(0, (Math.hypot(g.x - this.player.x, g.y - this.player.y) - LCFG.near) / 300));
    return 1 + LCFG.rush * few * far;
  }

  private targetLen() {
    return (this.beads.length * 2 + 6) * this.player.spacing;
  }

  override step(dt: number) {
    if (this.phase !== 'running') return;
    this.elapsed += dt;
    const p = this.player;
    p.tickTimers(dt);
    const rush = LCFG.speedMul * this.rush();
    p.speedMul += (rush - p.speedMul) * Math.min(1, dt * 3);
    p.len = Math.min(this.targetLen(), p.len + 90 * dt);
    p.move(dt);
    const h = this.half - p.r;
    p.x = Math.max(-h, Math.min(h, p.x));
    p.y = Math.max(-h, Math.min(h, p.y));

    this.talkT = this.talking ? this.talkT + dt : 0;
    this.moveBubbles(dt);
    this.moveGuest(dt);
    if (this.resting) {
      this.gap -= dt;
      if (this.gap <= 0 && !this.hushed) this.next();
    } else {
      this.search += dt;
      if (this.challenge) {
        // W wyzwaniu nie ma podświetlenia, tylko powtórzone polecenie.
        if (this.search > LCFG.hintAfter) {
          this.search = 0;
          this.news.push({ type: 'hint', task: this.task! });
        }
      } else if (!this.hint && (this.search > LCFG.hintAfter || this.mistakes >= LCFG.hintMistakes)) {
        this.hint = true;
        this.news.push({ type: 'hint', task: this.task! });
      }
      this.touch();
    }
    p.updateSegments();
  }

  /** Głos mówi. Limit czasu chroni przed utknięciem, gdy urządzenie nie zgłosi końca dźwięku. */
  private get hushed() {
    return this.talking && this.talkT < LCFG.talkMax;
  }

  /** Litera z bieżącego zadania jest już złapana. */
  get caught() {
    return this.resting && this.at >= 0;
  }

  /** Bańka, do której prowadzi strzałka: po podpowiedzi albo zawsze przy czyszczeniu planszy. */
  get pointer(): Bubble | null {
    return !this.resting && (this.hint || this.task?.stage === 'clear') ? this.goal : null;
  }
  /** Najbliższa bańka z szukaną literą. */
  get goal(): Bubble | null {
    const p = this.player;
    let best: Bubble | null = null;
    let min = Infinity;
    for (const b of this.bubbles) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (b.letter === this.task?.letter && d < min) [best, min] = [b, d];
    }
    return best;
  }

  private next() {
    this.resting = false;
    const before = this.task;
    this.at++;
    const t = this.task;
    if (!t) {
      this.news.push({ type: 'done' });
      this.finish('time');
      return;
    }
    this.mistakes = 0;
    this.slipped = false;
    this.hint = t.stage === 'meet';
    if (t.stage === 'feed' && !this.boss.alive) this.inviteGuest();
    this.search = 0;
    // Przy czyszczeniu plansza zostaje ta sama, ubywa tylko złapanych liter.
    if (t.stage !== 'clear' || before?.stage !== 'clear') this.scatter(t);
    this.news.push({ type: 'task', task: t, first: before?.stage !== t.stage });
  }

  /** Rozrzuca litery po całej arenie, po kilka kopii każdej. */
  private scatter(t: Task) {
    const p = this.player;
    const lim = this.half - LCFG.bubble - 10;
    this.bubbles = [];
    const spots: { x: number; y: number; d: number }[] = [];
    for (let i = 0; i < 600; i++) {
      const x = (this.rng() * 2 - 1) * lim;
      const y = (this.rng() * 2 - 1) * lim;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < LCFG.clear || spots.some((s) => Math.hypot(s.x - x, s.y - y) < LCFG.spread)) continue;
      spots.push({ x, y, d });
    }
    const pool = this.shuffle([...new Set([...this.letters, ...knownBefore(this.trip)])]
      .filter((l) => l !== t.letter && !soundsLike(l, t.letter)));
    const board = t.stage === 'clear' ? this.shuffle(this.tasks.filter((x) => x.stage === 'clear').map((x) => x.letter)) : null;
    const kinds = [t.letter, ...pool.slice(0, t.others)];
    // Od najbliższych miejsc: w każdej kolejnej grupie jest cały zestaw liter, więc właściwa nigdy nie jest daleko.
    spots.sort((a, b) => a.d - b.d);
    let set: string[] = [];
    if (board) {
      set = board;
      spots.length = Math.min(spots.length, board.length);
    }
    for (const { x, y } of spots) {
      if (!set.length) set = this.shuffle([...kinds]);
      // Kolor jest losowy, żeby dziecko rozpoznawało kształt, a nie barwę.
      this.bubbles.push({ letter: set.pop()!, x, y, vx: 0, vy: 0, age: 0, tint: TINTS[Math.floor(this.rng() * TINTS.length)], cool: 0 });
    }
  }

  private moveBubbles(dt: number) {
    const m = LCFG.bubble;
    const lim = this.half - m;
    for (const b of this.bubbles) {
      b.age += dt;
      b.cool = Math.max(0, b.cool - dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.max(0, 1 - 2.6 * dt);
      b.vy *= Math.max(0, 1 - 2.6 * dt);
      for (const o of this.bubbles) {
        if (o === b) continue;
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d >= m * 2.4) continue;
        b.x += (dx / d) * 120 * dt;
        b.y += (dy / d) * 120 * dt;
      }
      b.x = Math.max(-lim, Math.min(lim, b.x));
      b.y = Math.max(-lim, Math.min(lim, b.y));
    }
    for (const f of this.fading) f.t += dt / 0.25;
    this.fading = this.fading.filter((f) => f.t < 1);
  }

  private touch() {
    const p = this.player;
    const t = this.task!;
    for (const b of this.bubbles) {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      const right = b.letter === t.letter;
      // Dobrą literę łatwiej złapać, o złą trudniej zahaczyć przypadkiem.
      if (b.age < 0.35 || b.cool > 0 || d > (right ? p.r + LCFG.bubble : p.r * 0.5 + LCFG.bubble * 0.75)) continue;
      if (!right) {
        // Odbija się w bok, żeby nie wpaść dziecku drugi raz pod głowę.
        const side = Math.sin(Math.atan2(b.y - p.y, b.x - p.x) - p.angle) < 0 ? -1 : 1;
        const a = p.angle + side * 1.2;
        b.vx = Math.cos(a) * 560;
        b.vy = Math.sin(a) * 560;
        b.cool = 1;
        if (this.hushed || this.search < 0.3) continue;
        this.mistakes++;
        this.score.set(t.letter, false);
        this.events.push({ type: 'block', x: b.x, y: b.y, r: 24, player: false });
        if (this.challenge) return this.slip(b.letter, t);
        this.news.push({ type: 'wrong', letter: b.letter, target: t.letter });
        continue;
      }
      const clear = t.stage === 'clear';
      // Razem ze zjedzoną literą od razu znikają wszystkie pozostałe, chyba że to czyszczenie planszy.
      if (!clear) this.fading = this.bubbles.filter((o) => o !== b).map((bubble) => ({ bubble, t: 0 }));
      this.bubbles = clear ? this.bubbles.filter((o) => o !== b) : [];
      this.hint = false;
      this.resting = true;
      this.gap = LCFG.gap;
      this.events.push({ type: 'pickup', x: b.x, y: b.y, kind: 'level' });
      if (t.stage === 'feed') this.flying.push({ letter: b.letter, x: b.x, y: b.y, t: 0, tint: b.tint });
      else this.beads.push({ letter: b.letter, tint: b.tint });
      this.news.push({ type: 'right', letter: b.letter });
      if (t.stage !== 'meet' && !this.score.has(t.letter)) this.score.set(t.letter, true);
      if (clear && !this.bubbles.length) {
        this.news.push({ type: 'clean' });
        this.gap = LCFG.wordGap;
      }
      if (t.word && t.pos === t.word.text.length - 1) {
        this.news.push({ type: 'word', word: t.word });
        this.gap = LCFG.wordGap;
      } else if (this.at === this.tasks.length - 1) this.gap = LCFG.wordGap;
      return;
    }
  }

  /** Pomyłka w wyzwaniu: liczenie zaczyna się od nowa, od pomylonej litery. */
  private slip(letter: string, t: Task) {
    this.tries--;
    this.fed = 0;
    this.flying = [];
    if (this.tries > 0) {
      this.tasks = [t, ...this.shuffle(this.tasks.filter((_, i) => i !== this.at))];
      this.at = 0;
      this.search = 0;
      this.slipped = true;
      this.news.push({ type: 'slip', letter, target: t.letter, left: this.tries });
      return;
    }
    this.challenge = this.slipped = false;
    this.fading = this.bubbles.map((bubble) => ({ bubble, t: 0 }));
    this.bubbles = [];
    this.boss.alive = false;
    this.tasks = this.lesson;
    this.at = -1;
    this.resting = true;
    this.gap = LCFG.wordGap;
    this.news.push({ type: 'lesson', letter });
  }

  // --- głodny Strażnik ------------------------------------------------------

  private inviteGuest() {
    const b = this.boss;
    const p = this.player;
    b.alive = true;
    b.r = 48;
    b.len = 430;
    b.x = p.x;
    b.y = p.y > 0 ? p.y - 900 : p.y + 900;
    b.angle = b.targetAngle = p.y > 0 ? Math.PI / 2 : -Math.PI / 2;
    b.layTrail();
  }

  private moveGuest(dt: number) {
    const b = this.boss;
    if (!b.alive) return;
    const p = this.player;
    // Krąży wokół dziecka i nie wchodzi mu na głowę.
    const a = Math.atan2(b.y - p.y, b.x - p.x) + 0.7;
    const gx = p.x + Math.cos(a) * 290;
    const gy = p.y + Math.sin(a) * 290;
    b.targetAngle = Math.atan2(gy - b.y, gx - b.x);
    b.move(dt, Math.min(420, 120 + Math.max(0, Math.hypot(b.x - p.x, b.y - p.y) - 290) * 1.5), 2.6);
    b.updateSegments();
    for (const f of this.flying) {
      f.t += dt / 0.8;
      const k = Math.min(1, dt * 7);
      f.x += (b.x - f.x) * k;
      f.y += (b.y - f.y) * k;
      if (f.t < 1) continue;
      this.fed++;
      this.events.push({ type: 'pickup', x: b.x, y: b.y, kind: 'level' });
    }
    this.flying = this.flying.filter((f) => f.t < 1);
  }
}

/** Zapisuje nowe pomyłki od razu, żeby nie przepadły, gdy dziecko przerwie wyprawę. */
export function noteMistakes(pr: LetterProgress, w: LetterWorld) {
  for (const [l, ok] of w.score) {
    if (ok || w.noted.has(l)) continue;
    w.noted.add(l);
    pr.miss[l] = Math.min(3, (pr.miss[l] ?? 0) + 1);
  }
}

/** Dopisuje wynik ukończonej wyprawy do postępów dziecka. */
export function learn(pr: LetterProgress, w: LetterWorld) {
  noteMistakes(pr, w);
  for (const [l, ok] of w.score) {
    if (!ok) continue;
    pr.good[l] = (pr.good[l] ?? 0) + 1;
    pr.miss[l] = Math.max(0, (pr.miss[l] ?? 0) - 1);
  }
  // Powtórka nie zabiera nowych liter: przyjdą zaraz po niej.
  if (!w.review) pr.trip = w.trip + 1;
  pr.reviewed = w.review;
}
