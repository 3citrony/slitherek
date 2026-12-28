import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isSmall, knownBefore, LESSONS, LETTERS, soundsLike, TRIPS, upper, type LetterProgress } from '../src/sim/alphabet';
import { LCFG, learn, LetterWorld, type LetterNews } from '../src/sim/letters';
import { SCRIPT, voiceFile } from '../src/voice';

const DT = 1 / 50;
const fresh = (trip = 0): LetterProgress => ({ trip, good: {}, miss: {} });
const make = (progress = fresh(), seed = 5) => new LetterWorld({ seed, name: 'Test', skin: 0, progress });

/** Dziecko, które płynie prosto do właściwej litery (albo do złej). */
function play(w: LetterWorld, until: (n: LetterNews[]) => boolean, pick = (l: string, t: string) => l === t) {
  const news: LetterNews[] = [];
  for (let i = 0; i < 600 / DT && w.phase === 'running'; i++) {
    const p = w.player;
    const b = w.bubbles.find((x) => pick(x.letter, w.task?.letter ?? ''));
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

  it('słowa składają się tylko z liter już poznanych', () => {
    LESSONS.forEach((l, i) => {
      const known = knownBefore(i + 1);
      for (const w of l.words) for (const c of w.text) expect(known, w.text).toContain(c);
    });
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
      expect(w.fed).toBeGreaterThanOrEqual(LCFG.feed - 1);
    }
  });

  it('bez ruchu dziecka nic złego się nie dzieje, a po chwili jest podpowiedź', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'find'));
    expect(w.hint).toBe(false);
    w.bubbles = w.bubbles.map((b) => ({ ...b, cool: 99 }));
    for (let i = 0; i < 11 / DT; i++) w.step(DT);
    expect(w.hint).toBe(true);
    expect(w.phase).toBe('running');
  });

  it('zła litera nie zabiera niczego, tylko się odbija', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'find'));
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

  it('bańki zostają na ekranie, gdy dziecko odpływa', () => {
    const w = make();
    play(w, (n) => n.some((x) => x.type === 'task' && x.task.stage === 'find'));
    w.bubbles.forEach((b) => (b.cool = 99));
    w.setPlayerDirection(0);
    for (let i = 0; i < 4 / DT; i++) w.step(DT);
    for (const b of w.bubbles) expect(Math.abs(b.x - w.player.x)).toBeLessThan(w.view.x + 20);
  });

  it('U i Ó nigdy nie pływają razem', () => {
    for (let seed = 1; seed < 12; seed++) {
      const w = make(fresh(8), seed);
      for (let i = 0; i < 400 / DT && w.phase === 'running'; i++) {
        const b = w.bubbles.find((x) => x.letter === w.task?.letter);
        if (b) w.setPlayerDirection(Math.atan2(b.y - w.player.y, b.x - w.player.x));
        w.step(DT);
        for (const o of w.bubbles) expect(soundsLike(o.letter, w.task!.letter)).toBe(false);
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
    expect(pr).toEqual({ trip: 2, good: { T: 1 }, miss: { T: 0, E: 1 } });
    const next = make(pr);
    expect(next.tasks.some((t) => t.stage === 'find' && t.letter === 'E')).toBe(true);
  });

  it('po wielkich literach przychodzą małe', () => {
    expect(isSmall(0)).toBe(false);
    expect(make(fresh(LESSONS.length)).glyph('Ą')).toBe('ą');
  });
});

describe('głos', () => {
  it('każde polecenie, litera i słowo ma wbudowany plik', () => {
    for (const { part } of SCRIPT.flatMap((g) => g.items)) expect(existsSync(`public/voice/${voiceFile(part.id)}`), part.id).toBe(true);
  });
});
