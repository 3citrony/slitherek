import { World } from './world';
import { knownBefore, isSmall, lessonOf, lower, MASTERED, soundsLike, type LetterProgress, type Word } from './alphabet';

/** Liczby trybu literek. */
export const LCFG = {
  half: 1100,
  speedMul: 0.55,
  radius: 34,
  bubble: 52,
  gap: 1.1, // przerwa po trafieniu
  wordGap: 2.6, // przerwa po ułożonym słowie
  hintAfter: 10, // sekundy szukania do podpowiedzi
  hintMistakes: 2,
  meet: 3, // ile baniek z nową literą
  finds: 2, // ile razy szukamy każdej nowej litery
  reviews: 3,
  feed: 5,
};

export type Stage = 'meet' | 'find' | 'word' | 'feed';
export interface Task { stage: Stage; letter: string; need: number; others: number; word?: Word; pos?: number }
export interface Bubble { letter: string; x: number; y: number; vx: number; vy: number; age: number; tint: number; cool: number }
export interface Flying { letter: string; x: number; y: number; t: number; tint: number }
export type LetterNews =
  | { type: 'task'; task: Task; first: boolean }
  | { type: 'right'; letter: string; more: boolean }
  | { type: 'wrong'; letter: string; target: string }
  | { type: 'word'; word: Word }
  | { type: 'hint'; task: Task }
  | { type: 'done' };

const TINTS = [0xff6b7d, 0xff9d3c, 0xe8b71a, 0x35c98a, 0x3aa6f5, 0x8d7bff, 0xe46bd6];

export interface LetterOptions { seed: number; name: string; skin: number; progress: LetterProgress }

/** Wyprawa po literki: bez zegara, przeciwników i przegranej. */
export class LetterWorld extends World {
  readonly trip: number;
  readonly small: boolean;
  readonly tasks: Task[];
  at = -1;
  bubbles: Bubble[] = [];
  /** Zjedzone litery, noszone na ciele węża. */
  beads: { letter: string; tint: number }[] = [];
  flying: Flying[] = [];
  fed = 0;
  news: LetterNews[] = [];
  hint = false;
  /** Wynik liter pytanych w tej wyprawie: true, gdy za każdym razem trafione od razu. */
  score = new Map<string, boolean>();
  /** Widoczny obszar wokół głowy; bańki nie odpływają poza niego. */
  view = { x: 216, top: 220, bottom: 460 };
  private gap = 0.6;
  private search = 0;
  private mistakes = 0;
  private eaten = 0;

  constructor(opts: LetterOptions) {
    super({ seed: opts.seed, name: opts.name, skin: opts.skin, bots: 0, half: LCFG.half, speedMul: LCFG.speedMul });
    this.foods = [];
    this.items = [];
    this.boss.alive = false;
    this.trip = opts.progress.trip;
    this.small = isSmall(this.trip);
    const p = this.player;
    p.r = LCFG.radius;
    p.len = this.targetLen();
    p.layTrail();
    this.tasks = this.plan(opts.progress);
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

  private plan(pr: LetterProgress): Task[] {
    const lesson = lessonOf(this.trip);
    const fresh = lesson.letters;
    const old = this.shuffle(knownBefore(this.trip).filter((l) => !fresh.includes(l)));
    // Najpierw mylone, potem jeszcze nieumiane.
    const weight = (l: string) => (pr.miss[l] ?? 0) * 10 + Math.max(0, MASTERED - (pr.good[l] ?? 0));
    const review = old.sort((a, b) => weight(b) - weight(a)).slice(0, LCFG.reviews);
    const out: Task[] = fresh.map((letter) => ({ stage: 'meet', letter, need: LCFG.meet, others: 0 }));
    const add = (stage: Stage, list: string[], others: (i: number) => number) => {
      // Ta sama litera nie pojawia się dwa razy z rzędu, jeśli da się tego uniknąć.
      for (let i = 1; i < list.length; i++) {
        if (list[i] !== list[i - 1]) continue;
        const j = list.findIndex((l, k) => l !== list[i] && list[k - 1] !== list[i] && list[k + 1] !== list[i]);
        if (j >= 0) [list[i], list[j]] = [list[j], list[i]];
      }
      list.forEach((letter, i) => out.push({ stage, letter, need: 1, others: others(i) }));
    };
    const finds: string[] = [];
    for (let i = 0; i < LCFG.finds; i++) finds.push(...this.shuffle([...fresh]));
    add('find', finds.concat(this.shuffle(review)), (i) => (i < 3 ? 2 : i < 6 ? 3 : 4));
    const word = lesson.words[Math.floor(this.rng() * lesson.words.length)];
    [...word.text].forEach((letter, pos) => out.push({ stage: 'word', letter, need: 1, others: 2, word, pos }));
    const menu = this.shuffle([...fresh]);
    while (menu.length < LCFG.feed) menu.push(...this.shuffle([...fresh]));
    add('feed', menu.slice(0, LCFG.feed), () => 3);
    return out;
  }

  private targetLen() {
    return (this.beads.length * 2 + 6) * this.player.spacing;
  }

  override step(dt: number) {
    if (this.phase !== 'running') return;
    this.elapsed += dt;
    const p = this.player;
    p.tickTimers(dt);
    p.len = Math.min(this.targetLen(), p.len + 90 * dt);
    p.move(dt);
    const h = this.half - p.r;
    p.x = Math.max(-h, Math.min(h, p.x));
    p.y = Math.max(-h, Math.min(h, p.y));

    this.moveBubbles(dt);
    this.moveGuest(dt);
    if (this.gap > 0) {
      if ((this.gap -= dt) <= 0) this.next();
    } else {
      this.search += dt;
      if (!this.hint && (this.search > LCFG.hintAfter || this.mistakes >= LCFG.hintMistakes)) {
        this.hint = true;
        this.news.push({ type: 'hint', task: this.task! });
      }
      this.touch();
    }
    p.updateSegments();
  }

  private next() {
    const before = this.task;
    this.at++;
    this.bubbles = [];
    const t = this.task;
    if (!t) {
      this.news.push({ type: 'done' });
      this.finish('time');
      return;
    }
    this.eaten = this.mistakes = this.search = 0;
    this.hint = t.stage === 'meet';
    if (t.stage === 'feed' && !this.boss.alive) this.inviteGuest();
    for (let i = 0; i < t.need; i++) this.spawn(t.letter);
    const pool = this.shuffle([...new Set([...lessonOf(this.trip).letters, ...knownBefore(this.trip)])]
      .filter((l) => l !== t.letter && !soundsLike(l, t.letter)));
    for (let i = 0; i < t.others && pool.length; i++) this.spawn(pool[i % pool.length]);
    this.news.push({ type: 'task', task: t, first: before?.stage !== t.stage });
  }

  private spawn(letter: string) {
    const p = this.player;
    const v = this.view;
    const m = LCFG.bubble + 10;
    let x = 0;
    let y = 0;
    for (let i = 0; i < 80; i++) {
      x = p.x + (this.rng() * 2 - 1) * (v.x - m);
      y = p.y - v.top + this.rng() * (v.top + v.bottom - m);
      // Z każdą próbą wymagania maleją, żeby w rogu areny też znalazło się miejsce.
      const loose = 1 - i / 100;
      const d = Math.hypot(x - p.x, y - p.y);
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(y - p.y, x - p.x) - p.angle), Math.cos(Math.atan2(y - p.y, x - p.x) - p.angle)));
      if (Math.abs(x) > this.half - m || Math.abs(y) > this.half - m) continue;
      if (d < 160 * loose || (off < 0.4 && d < 280 * loose)) continue;
      if (this.bubbles.some((b) => Math.hypot(b.x - x, b.y - y) < 135 * loose)) continue;
      break;
    }
    // Kolor jest losowy, żeby dziecko rozpoznawało kształt, a nie barwę.
    this.bubbles.push({ letter, x, y, vx: 0, vy: 0, age: 0, tint: TINTS[Math.floor(this.rng() * TINTS.length)], cool: 0 });
  }

  private moveBubbles(dt: number) {
    const p = this.player;
    const v = this.view;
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
      // Bańki płyną za dzieckiem: żadna nie zostaje poza ekranem.
      const k = Math.min(1, dt * 6);
      const tx = Math.max(p.x - v.x + m, Math.min(p.x + v.x - m, b.x));
      const ty = Math.max(p.y - v.top, Math.min(p.y + v.bottom - m, b.y));
      b.x = Math.max(-lim, Math.min(lim, b.x + (tx - b.x) * k));
      b.y = Math.max(-lim, Math.min(lim, b.y + (ty - b.y) * k));
    }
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
        const a = d > 0 ? Math.atan2(b.y - p.y, b.x - p.x) : p.angle;
        b.vx = Math.cos(a) * 560;
        b.vy = Math.sin(a) * 560;
        b.cool = 1;
        this.mistakes++;
        this.score.set(t.letter, false);
        this.events.push({ type: 'block', x: b.x, y: b.y, r: 24, player: false });
        this.news.push({ type: 'wrong', letter: b.letter, target: t.letter });
        continue;
      }
      this.bubbles.splice(this.bubbles.indexOf(b), 1);
      this.eaten++;
      this.search = 0;
      this.events.push({ type: 'pickup', x: b.x, y: b.y, kind: 'level' });
      if (t.stage === 'feed') this.flying.push({ letter: b.letter, x: b.x, y: b.y, t: 0, tint: b.tint });
      else this.beads.push({ letter: b.letter, tint: b.tint });
      const more = this.eaten < t.need;
      this.news.push({ type: 'right', letter: b.letter, more });
      if (more) return;
      if (t.stage !== 'meet' && !this.score.has(t.letter)) this.score.set(t.letter, true);
      this.gap = LCFG.gap;
      if (t.word && t.pos === t.word.text.length - 1) {
        this.news.push({ type: 'word', word: t.word });
        this.gap = LCFG.wordGap;
      } else if (this.at === this.tasks.length - 1) this.gap = LCFG.wordGap;
      return;
    }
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

/** Dopisuje wynik ukończonej wyprawy do postępów dziecka. */
export function learn(pr: LetterProgress, w: LetterWorld) {
  for (const [l, ok] of w.score) {
    if (ok) {
      pr.good[l] = (pr.good[l] ?? 0) + 1;
      pr.miss[l] = Math.max(0, (pr.miss[l] ?? 0) - 1);
    } else pr.miss[l] = Math.min(3, (pr.miss[l] ?? 0) + 1);
  }
  pr.trip = w.trip + 1;
}
