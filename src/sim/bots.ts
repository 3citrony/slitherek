import { CFG, foodValue } from './config';
import type { Snake } from './snake';
import type { World } from './world';

const toward = (s: Snake, x: number, y: number) => Math.atan2(y - s.y, x - s.x);

/** Prosta, celowo niedoskonała sztuczna inteligencja: ograniczony wzrok i opóźniona reakcja. */
export function think(w: World, s: Snake, dt: number) {
  const b = s.brain!;
  b.burstCd -= dt;
  b.thinkIn -= dt;
  if (b.huntId >= 0) b.huntTime -= dt;
  if (b.thinkIn > 0) return;
  b.thinkIn = 0.16 + w.rng() * 0.2;

  const vision = 520 + s.r * 6;

  // 1. Ucieczka przed silniejszymi głowami.
  let fx = 0;
  let fy = 0;
  const flee = (t: Snake, extra: number) => {
    const dx = s.x - t.x;
    const dy = s.y - t.y;
    const d = Math.hypot(dx, dy) || 1;
    const danger = 170 + (s.r + t.r) * 1.6 + extra;
    if (d < danger) {
      fx += (dx / d) * (danger / d);
      fy += (dy / d) * (danger / d);
    }
  };
  if (s.invulnT <= 0.5) {
    for (const t of w.snakes) if (t !== s && t.alive && t.frozenT <= 0.4 && t.level >= s.level) flee(t, 0);
    if (w.bossIn) flee(w.boss, 160);
  }
  if (fx || fy) {
    // Przy ścianie uciekaj wzdłuż niej.
    const edge = w.half - 220;
    if (s.x > edge && fx > 0) fx = -0.2;
    if (s.x < -edge && fx < 0) fx = 0.2;
    if (s.y > edge && fy > 0) fy = -0.2;
    if (s.y < -edge && fy < 0) fy = 0.2;
    s.targetAngle = Math.atan2(fy, fx);
    b.huntId = -1;
    if (b.burstCd <= 0) {
      s.speedT = Math.max(s.speedT, 0.9);
      b.burstCd = 9 + w.rng() * 6;
    }
    return;
  }

  // 2. Pościg za słabszym.
  if (b.huntId >= 0) {
    const t = w.snakes.find((o) => o.id === b.huntId);
    if (t && t.alive && t.level < s.level && b.huntTime > 0 && Math.hypot(t.x - s.x, t.y - s.y) < vision * 1.4) {
      const lead = Math.min(0.7, Math.hypot(t.x - s.x, t.y - s.y) / 700);
      const v = t.frozenT > 0 ? 0 : t.speed();
      s.targetAngle = toward(s, t.x + Math.cos(t.angle) * v * lead, t.y + Math.sin(t.angle) * v * lead);
      if (b.burstCd <= 0) {
        s.speedT = Math.max(s.speedT, 1.3);
        b.burstCd = 8 + w.rng() * 6;
      }
      return;
    }
    b.huntId = -1;
  }
  const huntChance = b.kind === 'hunter' ? 0.5 : b.kind === 'opportunist' ? 0.12 : 0.03;
  if (w.rng() < huntChance) {
    let best = vision;
    let id = -1;
    for (const t of w.snakes) {
      if (t === s || !t.alive || t.level >= s.level || t.invulnT > 0) continue;
      const d = Math.hypot(t.x - s.x, t.y - s.y);
      if (d < best) {
        best = d;
        id = t.id;
      }
    }
    if (id === w.player.id) {
      const hunters = w.snakes.filter((o) => o.brain?.huntId === id).length;
      if (w.elapsed < CFG.bot.playerGrace || hunters >= CFG.bot.maxHuntersOnPlayer) id = -1;
    }
    if (id >= 0) {
      b.huntId = id;
      b.huntTime = 2.5 + w.rng() * 2.5;
    }
  }

  // 3. Szczątki, ogony, jedzenie i przedmioty: najlepsza wartość na drogę.
  let bestScore = 0;
  let gx = 0;
  let gy = 0;
  const consider = (x: number, y: number, value: number) => {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d > vision) return;
    // Cel tuż obok, ale za plecami, kończyłby się kręceniem w kółko.
    let turn = Math.abs(toward(s, x, y) - s.angle) % (Math.PI * 2);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    const score = value / (d + 60 + turn * s.r * 3);
    if (score > bestScore) {
      bestScore = score;
      gx = x;
      gy = y;
    }
  };
  const meal = foodValue(s.level, w.elapsed);
  const orbTaste = b.kind === 'opportunist' ? 1.6 : 1;
  for (const o of w.orbs) consider(o.x, o.y, (o.value + 0.5) * orbTaste);
  if (b.kind === 'opportunist') {
    for (const t of w.snakes) {
      if (t === s || !t.alive || t.level >= s.level * 0.95 || t.invulnT > 0) continue;
      consider(t.sx[t.n - 2], t.sy[t.n - 2], t.level * 0.02 + meal);
    }
  }
  // Boty nie doceniają dużych gwiazdek, żeby więcej zostało dla gracza.
  const bigTaste = s === w.player ? CFG.food.bigValue : 1;
  for (const f of w.foods) consider(f.x, f.y, f.big ? meal * bigTaste : meal);
  for (const i of w.items) consider(i.x, i.y, meal * 2.5);

  if (bestScore > 0) s.targetAngle = toward(s, gx, gy);
  else {
    b.wander += (w.rng() - 0.5) * 1.2;
    s.targetAngle = Math.hypot(s.x, s.y) > w.half * 0.7 ? toward(s, 0, 0) : b.wander;
  }
}
