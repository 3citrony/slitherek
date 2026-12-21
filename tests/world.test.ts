import { describe, expect, it } from 'vitest';
import { CFG, lengthFor, radiusFor, upgradeCost } from '../src/sim/config';
import { World, type WorldOptions } from '../src/sim/world';
import { Snake } from '../src/sim/snake';

const DT = 1 / 60;

function empty(opts: Partial<WorldOptions> = {}) {
  const w = new World({ seed: 1, name: 'Test', skin: 0, bots: 0, ...opts });
  w.foods = [];
  w.items = [];
  return w;
}

/** Przeciwnik bez sztucznej inteligencji, płynie prosto. */
function add(w: World, level: number, x: number, y: number, angle = 0) {
  const s = new Snake(100 + w.snakes.length, 'Cel', 1, level, x, y, angle);
  w.snakes.push(s);
  return s;
}

const run = (w: World, sec: number) => {
  for (let i = 0; i < sec / DT; i++) w.step(DT);
};

describe('ruch', () => {
  it('wąż płynie w wybranym kierunku i nie opuszcza areny', () => {
    const w = empty();
    w.setPlayerDirection(0);
    run(w, 30);
    expect(w.player.x).toBeGreaterThan(w.half - 100);
    expect(w.player.x).toBeLessThanOrEqual(w.half);
    expect(w.phase).toBe('running');
  });

  it('segmenty zachowują równe odstępy także po skręcie', () => {
    const w = empty({ startLevel: 500 });
    w.setPlayerDirection(0);
    run(w, 1);
    w.setPlayerDirection(2);
    run(w, 1);
    const p = w.player;
    for (let i = 2; i < p.n; i++) {
      const d = Math.hypot(p.sx[i] - p.sx[i - 1], p.sy[i] - p.sy[i - 1]);
      expect(d).toBeLessThan(p.spacing * 1.1);
      expect(d).toBeGreaterThan(p.spacing * 0.6);
    }
  });

  it('wyższy poziom to dłuższy i grubszy wąż', () => {
    expect(radiusFor(2000)).toBeGreaterThan(radiusFor(20));
    expect(lengthFor(2000)).toBeGreaterThan(lengthFor(20));
  });
});

describe('walka', () => {
  it('silniejsza głowa zjada słabszą i zostawia szczątki', () => {
    const w = empty({ startLevel: 100 });
    const e = add(w, 50, 0, -25, Math.PI / 2);
    w.step(DT);
    expect(e.alive).toBe(false);
    expect(w.player.kills).toBe(1);
    expect(w.player.level).toBeGreaterThan(100);
    expect(w.orbs.length).toBeGreaterThan(3);
  });

  it('słabszy gracz ginie i może odrodzić się tylko raz, z tym samym poziomem', () => {
    const w = empty({ startLevel: 50 });
    const e = add(w, 500, 0, -30, Math.PI / 2);
    w.step(DT);
    expect(w.phase).toBe('dead');
    expect(w.killer).toBe('Cel');
    w.revive();
    expect(w.phase).toBe('running');
    expect(w.player.level).toBe(50);
    w.step(DT);
    expect(w.phase).toBe('running'); // chwilowa ochrona
    w.player.invulnT = 0;
    e.x = w.player.x;
    e.y = w.player.y;
    w.step(DT);
    expect(w.phase).toBe('over');
    expect(w.endReason).toBe('death');
  });

  it('równe poziomy odbijają się od siebie', () => {
    const w = empty({ startLevel: 50 });
    const e = add(w, 50, 0, -30, Math.PI / 2);
    run(w, 0.5);
    expect(e.alive).toBe(true);
    expect(w.phase).toBe('running');
  });

  it('tarcza chroni przed jednym atakiem', () => {
    const w = empty({ startLevel: 50 });
    add(w, 500, 0, -30, Math.PI / 2);
    w.applyItem(w.player, 'shield');
    w.step(DT);
    expect(w.phase).toBe('running');
    expect(w.player.shieldT).toBe(0);
    expect(w.player.invulnT).toBeGreaterThan(0);
  });

  it('ugryzienie odcina ogon i zabiera część poziomów', () => {
    const w = empty({ startLevel: 800 });
    const e = add(w, 400, 700, 0, 0);
    w.player.x = e.sx[e.n - 4];
    w.player.y = e.sy[e.n - 4];
    const n = e.n;
    w.step(DT);
    expect(e.alive).toBe(true);
    expect(e.level).toBeLessThan(400);
    expect(e.level).toBeGreaterThan(250);
    expect(e.n).toBeLessThan(n);
    expect(w.orbs.length).toBeGreaterThan(0);
  });

  it('ciało silniejszego odpycha, ale nie zabija', () => {
    const w = empty({ startLevel: 20 });
    const e = add(w, 900, 700, 0, 0);
    w.player.x = e.sx[8];
    w.player.y = e.sy[8] + 20;
    run(w, 0.5);
    expect(w.phase).toBe('running');
    expect(w.player.level).toBe(20);
    expect(Math.abs(w.player.y)).toBeGreaterThan(20);
  });
});

describe('gwiazdki', () => {
  it('duża daje wielokrotność zwykłej i odradza się jako duża', () => {
    const gain = (big: boolean) => {
      const w = empty();
      w.foods = [{ x: w.player.x, y: w.player.y, phase: 0, big }];
      const before = w.player.level;
      w.step(1 / 60);
      expect(w.foods[0].big).toBe(big);
      return w.player.level - before;
    };
    expect(gain(true) / gain(false)).toBeCloseTo(CFG.food.bigValue, 1);
  });

  it('część zwykłych leży w skupiskach wokół dużych, a wszystkie na arenie', () => {
    const w = new World({ seed: 5, name: 'T', skin: 0 });
    const big = w.foods.filter((f) => f.big);
    expect(big).toHaveLength(CFG.food.big);
    const near = w.foods.filter((f) => !f.big && big.some((b) => Math.hypot(b.x - f.x, b.y - f.y) <= CFG.food.spread));
    expect(near.length).toBeGreaterThan(CFG.food.count * CFG.food.clustered * 0.7);
    expect(w.foods.every((f) => Math.abs(f.x) < w.half && Math.abs(f.y) < w.half)).toBe(true);
  });
});

describe('wzmocnienia i moce', () => {
  it('magnes przyciąga jedzenie z daleka', () => {
    const w = empty();
    w.foods = [{ x: 250, y: 0, phase: 0 }];
    w.applyItem(w.player, 'magnet');
    run(w, 0.6);
    expect(w.player.level).toBeGreaterThan(CFG.startLevel);
  });

  it('w połowie rundy gra czeka na użycie mocy', () => {
    const w = empty();
    run(w, CFG.roundTime - CFG.power.at + 1);
    expect(w.phase).toBe('power');
    const t = w.timeLeft;
    run(w, 1);
    expect(w.timeLeft).toBe(t);
    w.startPower();
    run(w, 1);
    expect(w.timeLeft).toBeLessThan(t);
  });

  it.each(['ice', 'fire'] as const)('moc %s działa na trafionego', (kind) => {
    const w = empty({ startLevel: 100 });
    const e = add(w, 300, 420, -300, Math.PI / 2);
    w.power = kind;
    w.startPower();
    run(w, 1.4);
    if (kind === 'ice') expect(e.frozenT).toBeGreaterThan(0);
    else expect(e.level).toBeLessThan(300);
  });

  it('oferta pojawia się i dodaje poziomy', () => {
    const w = empty();
    run(w, CFG.offer.first + 0.5);
    expect(w.offer).not.toBeNull();
    w.offer!.kind = 'level';
    const l = w.player.level;
    w.takeOffer();
    expect(w.player.level).toBe(l + CFG.levelBoost.min);
    expect(w.offer).toBeNull();
  });
});

describe('finał', () => {
  it('boss wchodzi przy progu, dokłada czas i ginie po 5 ugryzieniach', () => {
    const w = empty({ startLevel: CFG.boss.level });
    w.step(DT);
    expect(w.bossIn).toBe(true);
    expect(w.timeLeft).toBeGreaterThan(CFG.roundTime);
    for (let i = 1; i <= CFG.boss.hp; i++) {
      expect(w.phase).toBe('running');
      // Kładziemy bossa prosto na arenie, z ogonem przy głowie gracza.
      const b = w.boss;
      b.invulnT = 0;
      b.angle = b.targetAngle = 0;
      b.x = 1500;
      b.y = 0;
      b.layTrail();
      w.player.x = b.sx[b.n - 8];
      w.player.y = 0;
      w.step(DT);
      expect(w.bossHp).toBe(CFG.boss.hp - i);
    }
    expect(w.phase).toBe('over');
    expect(w.endReason).toBe('boss');
  });

  it('głowa bossa zabija nawet silniejszego gracza', () => {
    const w = empty({ startLevel: CFG.boss.level + 500 });
    w.step(DT);
    w.player.x = 0;
    w.boss.x = 40;
    w.boss.y = w.player.y;
    w.step(DT);
    expect(w.phase).toBe('dead');
  });

  it('koniec czasu kończy rundę', () => {
    const w = empty();
    w.powerUsed = true;
    run(w, CFG.roundTime + 0.5);
    expect(w.phase).toBe('over');
    expect(w.endReason).toBe('time');
  });

  it('to samo ziarno daje ten sam przebieg', () => {
    const play = () => {
      const w = new World({ seed: 7, name: 'A', skin: 0, autopilot: true });
      run(w, 20);
      return w.standings().map((s) => `${s.name}:${s.level}`).join();
    };
    expect(play()).toBe(play());
  });

  it('ulepszenia drożeją', () => {
    expect(upgradeCost('speed', 3)).toBeGreaterThan(upgradeCost('speed', 0));
  });
});
