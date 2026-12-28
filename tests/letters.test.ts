import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isSmall, knownBefore, LESSONS, LETTERS, soundsLike, TRIPS, upper, type LetterProgress } from '../src/sim/alphabet';
import { LCFG, learn, LetterWorld, noteMistakes, type LetterNews } from '../src/sim/letters';
import { SCRIPT, voiceFile } from '../src/voice';

const DT = 1 / 50;
const fresh = (trip = 0): LetterProgress => ({ trip, good: {}, miss: {} });
const make = (progress = fresh(), seed = 5) => new LetterWorld({ seed, name: 'Test', skin: 0, progress });

/** Dziecko, które płynie prosto do właściwej litery (albo do złej). */
function play(w: LetterWorld, until: (n: LetterNews[]) => boolean, pick = (l: string, t: string) => l === t) {
  const news: LetterNews[] = [];
  for (let i = 0; i < 600 / DT && w.phase === 'running'; i++) {
    const p = w.player;
    const near = (x: { x: number; y: number }) => Math.hypot(x.x - p.x, x.y - p.y);
    const b = w.bubbles.filter((x) => pick(x.letter, w.task?.letter ?? '')).sort((x, y) => near(x) - near(y))[0];
    if (b) w.setPlayerDirection(Math.atan2(b.y - p.y, b.x - p.x));
    w.step(DT);
    news.push(...w.news.splice(0));
    if (until(news)) break;
  }
  return news;
}

describe('alfabet', () => {
  it('wyprawy obejmują każdą z 32 liter dokładnie raz', () => {
    const all = LESSONS.flatMap((l) => l.letters);
    expect(all).toHaveLength(32);
    expect([...all].sort()).toEqual(LETTERS.map((l) => l.id).sort());
  });

  it('przykład zawiera swoją literę', () => {
    for (const l of LETTERS) expect(upper(l.word)).toContain(l.id);
  });
});

describe('wyprawa', () => {
  it('każdą wyprawę da się ukończyć bez pomyłek i w rozsądnym czasie', () => {
    for (let t = 0; t < TRIPS; t++) {
      const w = make(fresh(t), t + 1);
      const news = play(w, () => false);
      expect(w.phase, `wyprawa ${t}`).toBe('over');
      expect(news.at(-1)!.type).toBe('done');
      expect(w.elapsed).toBeLessThan(300);
      expect(w.fed).toBeGreaterThanOrEqual(w.tasks.filter((t) => t.stage === 'feed').length - 1);
    }
  });

  it('bez ruchu dziecka nic złego się nie dzieje, a po chwili jest podpowiedź', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'feed'));
    expect(w.hint).toBe(false);
    w.bubbles = w.bubbles.map((b) => ({ ...b, cool: 99 }));
    for (let i = 0; i < (LCFG.hintAfter + 1) / DT; i++) w.step(DT);
    expect(w.hint).toBe(true);
    expect(w.phase).toBe('running');
  });

  it('zła litera nie zabiera niczego, tylko się odbija', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'feed'));
    const beads = w.beads.length;
    const target = w.task!.letter;
    const news = play(w, (n) => n.filter((x) => x.type === 'wrong').length === 2, (l, t) => l !== t);
    expect(news.filter((x) => x.type === 'wrong')).toHaveLength(2);
    expect(w.beads.length).toBe(beads);
    expect(w.task!.letter).toBe(target);
    w.step(DT);
    expect(w.hint).toBe(true);
    expect(w.score.get(target)).toBe(false);
  });

  it('litery są rozrzucone daleko od siebie i od głowy, a każda ma kilka kopii', () => {
    for (let seed = 1; seed < 9; seed++) {
      const w = make(fresh(4), seed);
      const news = play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'feed'));
      expect(news.length).toBeGreaterThan(0);
      const count = new Map<string, number>();
      w.bubbles.forEach((b, i) => {
        count.set(b.letter, (count.get(b.letter) ?? 0) + 1);
        expect(Math.hypot(b.x - w.player.x, b.y - w.player.y)).toBeGreaterThan(LCFG.clear - 10);
        for (const o of w.bubbles.slice(i + 1)) expect(Math.hypot(b.x - o.x, b.y - o.y)).toBeGreaterThanOrEqual(LCFG.spread - 1);
      });
      expect(count.size).toBe(1 + w.task!.others);
      for (const n of count.values()) expect(n).toBeGreaterThanOrEqual(4);
    }
  });

  it('po dobrej literze od razu znikają wszystkie', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'right'));
    expect(w.bubbles).toHaveLength(0);
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'feed'));
    expect(w.bubbles.length).toBeGreaterThan(8);
    play(w, (n) => n.some((x) => x.type === 'right'));
    expect(w.bubbles).toHaveLength(0);
  });

  it('w lekcji każda litera pokazuje się raz, a potem plansza czyści się do zera', () => {
    for (let trip = 0; trip < TRIPS; trip++) {
      const w = make(fresh(trip), trip + 1);
      const stages = w.tasks.map((t) => t.stage);
      expect(stages.filter((s) => s === 'meet')).toHaveLength(w.letters.length);
      const total = stages.filter((s) => s === 'clear').length;
      expect(total).toBeGreaterThanOrEqual(w.letters.length * LCFG.copies);
      play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'clear'));
      for (let left = total; left > 0; left--) {
        expect(w.bubbles).toHaveLength(left);
        expect(w.pointer?.letter).toBe(w.task!.letter);
        // Aż do ostatniej kolejki jest z czego wybierać.
        if (left > w.letters.length) expect(new Set(w.bubbles.map((b) => b.letter)).size).toBeGreaterThan(1);
        const news = play(w, (n) => n.some((x) => x.type === 'right'));
        expect(news.some((n) => n.type === 'clean')).toBe(left === 1);
        if (left > 1) play(w, (n) => n.some((x) => x.type === 'task'));
      }
    }
  });

  it('Strażnik prosi raz o każdą ćwiczoną literę', () => {
    for (let trip = 0; trip < TRIPS; trip++) {
      const { tasks } = make({ ...fresh(trip), miss: trip > 2 ? { A: 1 } : {} }, trip + 1);
      const of = (s: string) => tasks.filter((t) => t.stage === s).map((t) => t.letter);
      expect(new Set(of('feed')).size).toBe(of('feed').length);
      for (const l of [...of('meet'), ...of('clear')]) expect(of('feed')).toContain(l);
    }
  });

  it('w lekcji wąż pędzi do niewidocznej litery i zwalnia, gdy ją widać', () => {
    const speed = (challenge: boolean, dist: number, inSight: boolean) => {
      const w = new LetterWorld({ seed: 3, name: 'T', skin: 0, progress: fresh(), challenge });
      play(w, (n) => n.some((x) => x.type === 'task'));
      const b = { ...w.goal!, vx: 0, vy: 0 };
      const usual = w.player.speed();
      w.inSight = inSight;
      for (let i = 0; i < 3 / DT; i++) {
        w.player.x = w.player.y = 0;
        w.bubbles = [{ ...b, x: dist, y: 0 }];
        w.step(DT);
      }
      return w.player.speed() / usual;
    };
    expect(speed(false, 1000, false)).toBeCloseTo(3.5, 1);
    expect(speed(false, 400, true)).toBeCloseTo(1.75, 1);
    expect(speed(false, 200, true)).toBeCloseTo(1, 1);
    // Wyzwanie niczego nie podpowiada, także prędkością.
    expect(speed(true, 1000, false)).toBeCloseTo(1, 1);
  });

  it('strzałka działa w całej lekcji, a w wyzwaniu nie', () => {
    const w = make();
    const seen = new Set<string>();
    play(w, () => {
      if (w.pointer) seen.add(w.task!.stage);
      return false;
    });
    expect([...seen].sort()).toEqual(['clear', 'feed', 'meet']);
    const c = new LetterWorld({ seed: 3, name: 'T', skin: 0, progress: fresh(), challenge: true });
    play(c, (n) => n.some((x) => x.type === 'task'));
    expect(c.pointer).toBeNull();
  });

  it('dopóki głos mówi, nie ma nowych liter ani reakcji na pomyłki', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'right'));
    w.talking = true;
    for (let i = 0; i < 4 / DT; i++) w.step(DT);
    expect(w.bubbles).toHaveLength(0);
    w.talking = false;
    w.step(DT);
    expect(w.bubbles.length).toBeGreaterThan(0);

    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'feed'));
    const b = w.bubbles.find((x) => x.letter !== w.task!.letter)!;
    w.bubbles = [b];
    for (let i = 0; i < 0.5 / DT; i++) w.step(DT);
    w.talking = true;
    b.x = w.player.x + 20;
    b.y = w.player.y;
    w.step(DT);
    expect(w.news.some((n) => n.type === 'wrong')).toBe(false);
    // Głos, który nigdy nie zgłosi końca, nie blokuje gry.
    for (let i = 0; i < (LCFG.talkMax + 1) / DT; i++) w.step(DT);
    b.x = w.player.x + 20;
    b.y = w.player.y;
    b.cool = 0;
    w.step(DT);
    expect(w.news.some((n) => n.type === 'wrong')).toBe(true);
  });

  it('dziecko, które pływa na oślep, znajduje literę przed upływem minuty', () => {
    let worst = 0;
    for (let seed = 1; seed < 7; seed++) {
      const w = make(fresh(5), seed);
      let from = 0;
      let turn = 0;
      for (let i = 0; i < 1500 / DT && w.phase === 'running'; i++) {
        // Co 3 sekundy losowy kierunek, a po podpowiedzi prosto za strzałką.
        if (i % (3 / DT) === 0) turn = w.rng() * Math.PI * 2;
        const g = w.hint ? w.goal : null;
        w.setPlayerDirection(g ? Math.atan2(g.y - w.player.y, g.x - w.player.x) : turn);
        w.step(DT);
        for (const n of w.news.splice(0)) {
          if (n.type === 'task') from = w.elapsed;
          if (n.type === 'right') {
            worst = Math.max(worst, w.elapsed - from);
            from = w.elapsed;
          }
        }
      }
      expect(w.phase).toBe('over');
    }
    expect(worst).toBeLessThan(60);
  });

  it('wyzwanie bez pomyłki kończy wyprawę po pięciu literach', () => {
    for (let t = 0; t < TRIPS; t++) {
      const w = new LetterWorld({ seed: t + 1, name: 'T', skin: 0, progress: fresh(t), challenge: true });
      const asked = w.tasks.map((x) => x.letter);
      for (const l of LESSONS[t % LESSONS.length].letters) expect(asked).toContain(l);
      const news = play(w, () => false);
      expect(news.filter((n) => n.type === 'right')).toHaveLength(LCFG.feed);
      expect(news.at(-1)!.type).toBe('done');
      expect(w.elapsed).toBeLessThan(60);
    }
  });

  it('pomyłka w wyzwaniu zaczyna liczenie od pomylonej litery, a trzecia otwiera lekcję', () => {
    const w = new LetterWorld({ seed: 4, name: 'T', skin: 0, progress: fresh(2), challenge: true });
    play(w, (n) => n.filter((x) => x.type === 'right').length === 2);
    play(w, (n) => n.some((x) => x.type === 'task'));
    const target = w.task!.letter;
    const letters = w.tasks.map((t) => t.letter).sort();
    const wrong = (l: string, t: string) => l !== t;
    play(w, (n) => n.some((x) => x.type === 'slip'), wrong);
    expect([w.at, w.tries, w.task!.letter, w.slipped]).toEqual([0, 2, target, true]);
    expect(w.tasks.map((t) => t.letter).sort()).toEqual(letters);
    play(w, (n) => n.some((x) => x.type === 'slip'), wrong);
    play(w, (n) => n.some((x) => x.type === 'lesson'), wrong);
    expect(w.challenge).toBe(false);
    expect(w.bubbles).toHaveLength(0);
    const news = play(w, () => false);
    expect(news.find((n) => n.type === 'task')).toMatchObject({ task: { stage: 'meet' } });
    expect(news.at(-1)!.type).toBe('done');
    expect(w.score.get(target)).toBe(false);
  });

  it('U i Ó nigdy nie pływają razem', () => {
    for (let seed = 1; seed < 12; seed++) {
      const w = make(fresh(8), seed);
      for (let i = 0; i < 400 / DT && w.phase === 'running'; i++) {
        const b = w.bubbles.find((x) => x.letter === w.task?.letter);
        if (b) w.setPlayerDirection(Math.atan2(b.y - w.player.y, b.x - w.player.x));
        w.step(DT);
        if (w.news.splice(0).some((n) => n.type === 'task')) expect(w.bubbles.some((o) => soundsLike(o.letter, w.task!.letter))).toBe(false);
      }
    }
  });
});

describe('postępy', () => {
  it('bezbłędne litery zbierają punkty, mylone wracają w następnej wyprawie', () => {
    const pr = fresh(1);
    const w = make(pr);
    w.score.set('T', true).set('E', false);
    learn(pr, w);
    expect(pr).toEqual({ trip: 2, good: { T: 1 }, miss: { T: 0, E: 1 }, reviewed: false });
    const next = make(pr);
    expect(next.tasks.some((t) => t.stage === 'clear' && t.letter === 'E')).toBe(true);
  });

  it('jedna lub dwie mylone litery otwierają wyzwanie i lekcję', () => {
    for (let seed = 1; seed < 6; seed++) {
      const pr = { ...fresh(5), miss: { K: 1, S: 2 } };
      const w = new LetterWorld({ seed, name: 'T', skin: 0, progress: pr, challenge: true });
      expect(w.review).toBe(false);
      expect(w.tasks.slice(0, 2).map((t) => t.letter)).toEqual(['S', 'K']);
      for (const l of LESSONS[5].letters) expect(w.tasks.map((t) => t.letter)).toContain(l);
      const lesson = make(pr, seed).tasks;
      expect(lesson.slice(0, 2).map((t) => [t.stage, t.letter])).toEqual([['meet', 'S'], ['meet', 'K']]);
      expect(lesson.filter((t) => t.stage === 'clear' && t.letter === 'S')).toHaveLength(LCFG.copies);
    }
  });

  it('trzy mylone litery dają powtórkę, a po niej zawsze nowe litery', () => {
    const pr: LetterProgress = { ...fresh(5), miss: { K: 3, S: 2, T: 3, D: 1 } };
    const w = new LetterWorld({ seed: 2, name: 'T', skin: 0, progress: pr, challenge: true });
    expect(w.review).toBe(true);
    expect([...w.letters].sort()).toEqual(['K', 'S', 'T']);
    expect(new Set(w.tasks.slice(0, 4).map((t) => t.letter))).toEqual(new Set(['K', 'S', 'T', 'D']));
    play(w, () => false);
    learn(pr, w);
    expect(pr).toMatchObject({ trip: 5, reviewed: true, miss: { K: 2, S: 1, T: 2, D: 0 } });
    const next = make(pr);
    expect(next.review).toBe(false);
    expect([...next.letters].sort()).toEqual([...LESSONS[5].letters].sort());
    learn(pr, next);
    expect(make(pr).review).toBe(true);
  });

  it('każdą powtórkę da się przejść jako lekcję', () => {
    for (let t = 1; t < TRIPS; t += 3) {
      const miss = Object.fromEntries(knownBefore(t).slice(-3).map((l) => [l, 1]));
      const w = make({ ...fresh(t), miss }, t);
      expect(w.review).toBe(true);
      expect(play(w, () => false).at(-1)!.type).toBe('done');
    }
  });

  it('pomyłka zapisuje się od razu i tylko raz', () => {
    const pr = fresh(1);
    const w = make(pr);
    w.score.set('T', false);
    noteMistakes(pr, w);
    noteMistakes(pr, w);
    expect(pr.miss).toEqual({ T: 1 });
    learn(pr, w);
    expect(pr.miss).toEqual({ T: 1 });
  });

  it('po wielkich literach przychodzą małe', () => {
    expect(isSmall(0)).toBe(false);
    expect(make(fresh(LESSONS.length)).glyph('Ą')).toBe('ą');
  });
});

describe('głos', () => {
  it('każde polecenie, litera i przykład ma wbudowany plik', () => {
    for (const { part } of SCRIPT.flatMap((g) => g.items)) expect(existsSync(`public/voice/${voiceFile(part.id)}`), part.id).toBe(true);
  });
});
