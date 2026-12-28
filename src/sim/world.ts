import { CFG, foodValue, radiusFor } from './config';
import { makeRng, type Rng } from './rng';
import { Snake, type Personality } from './snake';
import { BOT_NAMES, SKIN_COUNT } from './names';
import { think } from './bots';

export type ItemKind = 'magnet' | 'speed' | 'shield';
export type BoosterKind = 'level' | 'speed' | 'magnet';
export type PowerKind = 'ice' | 'fire';
export type Phase = 'running' | 'power' | 'dead' | 'over';
export type EndReason = 'time' | 'death' | 'boss' | 'quit';

export interface Food { x: number; y: number; phase: number; big?: boolean }
export interface Orb { x: number; y: number; r: number; value: number; skin: number; life: number }
export interface Item { x: number; y: number; kind: ItemKind }
export interface Shot { x: number; y: number; vx: number; vy: number; life: number; kind: PowerKind }

export type GameEvent =
  /** `gain`: poziomy z dużej gwiazdki. */
  | { type: 'eat'; x: number; y: number; big: boolean; gain?: number }
  | { type: 'kill'; x: number; y: number; r: number; skin: number; byPlayer: boolean; victim: string }
  | { type: 'cut'; x: number; y: number; r: number; skin: number; byPlayer: boolean; ofPlayer: boolean }
  | { type: 'pickup'; x: number; y: number; kind: ItemKind | BoosterKind }
  | { type: 'block'; x: number; y: number; r: number; player: boolean }
  | { type: 'volley'; x: number; y: number; kind: PowerKind }
  | { type: 'hit'; x: number; y: number; kind: PowerKind }
  | { type: 'playerDead' }
  | { type: 'revive'; x: number; y: number }
  | { type: 'bossEnter' }
  | { type: 'bossHit'; x: number; y: number; hp: number }
  | { type: 'bossDead'; x: number; y: number };

export interface WorldOptions {
  seed: number;
  name: string;
  skin: number;
  startLevel?: number;
  speedMul?: number;
  itemMul?: number;
  booster?: BoosterKind | null;
  /** Graczem steruje komputer: tło menu i testy balansu. */
  autopilot?: boolean;
  bots?: number;
  /** Połowa boku areny. */
  half?: number;
}

export interface Standing { name: string; level: number; skin: number; isPlayer: boolean }

export class World {
  readonly half: number;
  readonly rng: Rng;
  phase: Phase = 'running';
  endReason: EndReason = 'time';
  timeLeft = CFG.roundTime;
  elapsed = 0;
  snakes: Snake[] = [];
  player: Snake;
  foods: Food[] = [];
  orbs: Orb[] = [];
  items: Item[] = [];
  shots: Shot[] = [];
  events: GameEvent[] = [];

  boss: Snake;
  bossIn = false;
  bossHp = CFG.boss.hp;
  bossDash = 0;
  private bossDashIn = CFG.boss.dashEvery;
  private bossCorner = 0;

  power: PowerKind;
  powerUsed = false;
  private volleysLeft = 0;
  private nextVolley = 0;

  reviveUsed = false;
  killer = '';
  offer: { kind: BoosterKind; left: number } | null = null;
  private offerIn = CFG.offer.first;

  private nextId = 1;
  private freeNames: string[];
  private itemMul: number;
  private autopilot: boolean;

  constructor(opts: WorldOptions) {
    this.half = opts.half ?? CFG.arenaHalf;
    this.rng = makeRng(opts.seed);
    this.itemMul = opts.itemMul ?? 1;
    this.autopilot = !!opts.autopilot;
    this.power = this.rng() < 0.5 ? 'ice' : 'fire';
    this.freeNames = BOT_NAMES.filter((n) => n !== opts.name);
    for (let i = this.freeNames.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.freeNames[i], this.freeNames[j]] = [this.freeNames[j], this.freeNames[i]];
    }

    const p = new Snake(0, opts.name, opts.skin, opts.startLevel ?? CFG.startLevel, 0, 0, -Math.PI / 2);
    p.speedMul = opts.speedMul ?? 1;
    this.player = p;
    this.snakes.push(p);
    if (this.autopilot) p.brain = this.makeBrain('hunter', 0);

    for (let i = 0; i < CFG.food.count; i++) {
      const f: Food = { x: 0, y: 0, phase: this.rng() * 6, big: i < CFG.food.big };
      this.placeFood(f);
      this.foods.push(f);
    }
    const kinds: ItemKind[] = ['magnet', 'speed', 'magnet', 'speed', 'shield'];
    for (let i = 0; i < CFG.items.count; i++) this.items.push({ ...this.randomPoint(120), kind: kinds[i % kinds.length] });

    const persons: Personality[] = ['collector', 'hunter', 'opportunist'];
    for (let i = 0; i < (opts.bots ?? CFG.bots); i++) {
      // Trójka faworytów rośnie w tempie lidera, reszta wyraźnie wolniej.
      const talent = i < 3 ? 0.95 + this.rng() * 0.2 : 0.2 + this.rng() * 0.55;
      const s = new Snake(this.nextId++, '', 0, 1, 0, 0, 0);
      s.brain = this.makeBrain(persons[i % 3], talent);
      this.snakes.push(s);
      this.placeBot(s, 4 + Math.floor(this.rng() * 5));
    }

    const o = this.half + CFG.boss.orbitOffset;
    this.boss = new Snake(-1, 'Strażnik', -1, CFG.boss.level, -o, -o, 0);
    this.boss.r = radiusFor(CFG.boss.level) * 1.15;
    this.boss.len = 3400;
    this.boss.layTrail();

    if (opts.booster) this.applyBooster(opts.booster);
    this.events.length = 0;
  }

  private makeBrain(kind: Personality, talent: number) {
    return { kind, talent, thinkIn: this.rng() * 0.3, huntId: -1, huntTime: 0, burstCd: 3 + this.rng() * 6, wander: this.rng() * 6 };
  }

  randomPoint(margin: number) {
    const h = this.half - margin;
    return { x: (this.rng() * 2 - 1) * h, y: (this.rng() * 2 - 1) * h };
  }

  /** Duże gwiazdki lądują gdziekolwiek, część zwykłych zbiera się wokół nich. */
  private placeFood(f: Food) {
    const c = CFG.food;
    Object.assign(f, this.randomPoint(40));
    if (f.big || this.rng() >= c.clustered) return;
    // Duże są zawsze na początku listy.
    const near = this.foods[Math.floor(this.rng() * c.big)];
    if (!near?.big) return;
    const a = this.rng() * Math.PI * 2;
    const d = c.bigRadius + this.rng() * (c.spread - c.bigRadius);
    f.x = this.inside(near.x + Math.cos(a) * d);
    f.y = this.inside(near.y + Math.sin(a) * d);
  }

  private placeBot(s: Snake, level: number) {
    let p = this.randomPoint(200);
    const near = () => Math.hypot(p.x - this.player.x, p.y - this.player.y) < CFG.bot.spawnAwayFromPlayer;
    for (let i = 0; i < 12 && near(); i++) p = this.randomPoint(200);
    if (s.name) this.freeNames.push(s.name);
    s.name = this.freeNames.shift()!;
    s.skin = Math.floor(this.rng() * SKIN_COUNT);
    s.level = level;
    s.x = p.x;
    s.y = p.y;
    // Start w stronę środka, żeby wąż nie zaczynał od ściany.
    s.angle = s.targetAngle = Math.atan2(-p.y, -p.x) + (this.rng() - 0.5);
    s.r = radiusFor(level);
    s.len = Math.min(300, 100 + 45 * Math.sqrt(level));
    s.alive = true;
    s.kills = 0;
    s.speedT = s.magnetT = s.shieldT = s.frozenT = s.biteCd = 0;
    s.invulnT = 1.5;
    s.layTrail();
  }

  setPlayerDirection(angle: number) {
    if (!this.autopilot) this.player.targetAngle = angle;
  }

  step(dt: number) {
    if (this.phase !== 'running') return;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (!this.powerUsed && this.timeLeft <= CFG.power.at) {
      this.powerUsed = true;
      if (this.autopilot) this.startPower();
      else {
        this.phase = 'power';
        return;
      }
    }

    for (const s of this.snakes) {
      if (!s.alive) {
        if (s !== this.player && (s.respawnIn -= dt) <= 0) this.respawnBot(s);
        continue;
      }
      s.tickTimers(dt);
      if (s.brain) {
        think(this, s, dt);
        if (s !== this.player) this.botCatchUp(s, dt);
      }
      s.grow(dt);
      if (s.frozenT <= 0) s.move(dt);
      this.clamp(s);
    }
    this.moveBoss(dt);
    this.collide();
    if (this.phase === 'running') {
      this.eat(dt);
      this.updateShots(dt);
      this.updateOffer(dt);
    }
    for (const s of this.snakes) if (s.alive) s.updateSegments();
    this.boss.updateSegments();

    if (this.phase === 'running') {
      if (!this.bossIn && this.bossHp > 0 && this.player.level >= CFG.boss.level) this.enterBoss();
      if (this.timeLeft <= 0) this.finish('time');
    }
  }

  private clamp(s: Snake) {
    const h = this.half - s.r * 0.6;
    s.x = Math.max(-h, Math.min(h, s.x));
    s.y = Math.max(-h, Math.min(h, s.y));
  }

  private botCatchUp(s: Snake, dt: number) {
    const target = Math.min(CFG.bot.maxLevel, CFG.stageLevel(this.elapsed) * s.brain!.talent);
    if (s.level < target) s.level += (target - s.level) * CFG.bot.catchUp * dt + dt;
    s.level = Math.min(s.level, CFG.bot.maxLevel);
  }

  private respawnBot(s: Snake) {
    const stage = CFG.stageLevel(this.elapsed);
    this.placeBot(s, Math.max(4, Math.floor(stage * (0.12 + this.rng() * 0.5))));
  }

  // --- walka ----------------------------------------------------------------

  private collide() {
    const list = this.bossIn ? [...this.snakes, this.boss] : this.snakes;
    for (const a of list) {
      if (!a.alive || a.frozenT > 0) continue;
      for (const b of list) {
        if (a === b || !b.alive || !a.alive) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist > b.len + a.r + b.r) continue;
        if (dist < (a.r + b.r) * CFG.combat.headTouch) this.headOn(a, b);
        else if (a !== this.boss) this.headOnBody(a, b);
        if (this.phase !== 'running') return;
      }
    }
  }

  private wins(a: Snake, b: Snake) {
    if (a === this.boss) return true;
    if (b === this.boss) return false;
    return Math.floor(a.level) > Math.floor(b.level);
  }

  private headOn(a: Snake, b: Snake) {
    const min = (a.r + b.r) * CFG.combat.headTouch;
    if (this.wins(a, b)) {
      if (b.invulnT <= 0) this.kill(b, a);
    } else if (this.wins(b, a)) {
      // Zamrożony silniejszy wąż nie gryzie, tylko blokuje drogę.
      if (b.frozenT > 0) this.push(a, b.x, b.y, min);
      else if (a.invulnT <= 0) this.kill(a, b);
    } else {
      const ang = Math.atan2(a.y - b.y, a.x - b.x);
      a.angle = a.targetAngle = ang;
      b.angle = b.targetAngle = ang + Math.PI;
      this.push(a, b.x, b.y, min + 4);
    }
  }

  private headOnBody(a: Snake, b: Snake) {
    const min = (a.r + b.r) * CFG.combat.bodyTouch;
    let hit = -1;
    let best = min;
    for (let i = 1; i < b.n; i++) {
      const dx = a.x - b.sx[i];
      if (dx > min || dx < -min) continue;
      // Ogon się zwęża, więc zasięg trafienia też.
      const taper = Math.min(1, 0.45 + ((b.n - i) / b.n) * 2);
      const d = Math.hypot(dx, a.y - b.sy[i]) / taper;
      if (d < best) {
        best = d;
        hit = i;
      }
    }
    if (hit < 0) return;
    if (b === this.boss) {
      if (a === this.player && hit > b.n * CFG.boss.vulnerableFrom && b.invulnT <= 0) this.hitBoss(hit);
      else if (a.invulnT <= 0) this.push(a, b.sx[hit], b.sy[hit], min);
      return;
    }
    if (this.wins(a, b)) {
      if (b.invulnT > 0 || b.biteCd > 0) return;
      if (hit <= 2) this.kill(b, a);
      else this.cut(b, hit, a);
    } else if (a.invulnT <= 0) this.push(a, b.sx[hit], b.sy[hit], min);
  }

  private push(a: Snake, x: number, y: number, dist: number) {
    const dx = a.x - x;
    const dy = a.y - y;
    const d = Math.hypot(dx, dy) || 1;
    if (d >= dist) return;
    // Miękko, żeby głowa ślizgała się po ciele zamiast skakać.
    const k = Math.min(dist - d, 14) / d;
    a.x += dx * k;
    a.y += dy * k;
    this.clamp(a);
  }

  /** Zwraca false, gdy ofiarę uratowała tarcza. */
  kill(victim: Snake, killer: Snake): boolean {
    if (victim.shieldT > 0) {
      victim.shieldT = 0;
      victim.invulnT = CFG.combat.shieldInvuln;
      victim.angle = victim.targetAngle = Math.atan2(victim.y - killer.y, victim.x - killer.x);
      this.events.push({ type: 'block', x: victim.x, y: victim.y, r: victim.r, player: victim === this.player });
      return false;
    }
    if (victim === this.player) {
      this.killer = killer.name;
      this.events.push({ type: 'playerDead' });
      if (this.reviveUsed) this.finish('death');
      else this.phase = 'dead';
      return true;
    }
    victim.alive = false;
    victim.respawnIn = CFG.bot.respawnDelay;
    if (killer !== this.boss) killer.level += 1 + victim.level * CFG.combat.killBonus;
    killer.kills++;
    this.dropOrbs(victim, 0, victim.level * CFG.combat.killOrbs);
    this.events.push({
      type: 'kill', x: victim.x, y: victim.y, r: victim.r, skin: victim.skin,
      byPlayer: killer === this.player, victim: victim.name,
    });
    return true;
  }

  cut(victim: Snake, at: number, by: Snake) {
    const k = Math.max(3, Math.min(at, victim.n - 2));
    if (k >= victim.n) return;
    const lost = victim.level * ((victim.n - k) / victim.n) * CFG.combat.cutLoss;
    this.dropOrbs(victim, k, lost * CFG.combat.cutOrbs);
    this.events.push({
      type: 'cut', x: victim.sx[k], y: victim.sy[k], r: victim.r, skin: victim.skin,
      byPlayer: by === this.player, ofPlayer: victim === this.player,
    });
    victim.len = k * victim.spacing;
    victim.level = Math.max(3, victim.level - lost);
    victim.biteCd = CFG.combat.biteCooldown;
  }

  private dropOrbs(s: Snake, from: number, total: number) {
    const segs = s.n - from;
    const count = Math.max(1, Math.min(segs, CFG.orb.perKillMax));
    for (let i = 0; i < count; i++) {
      const k = Math.min(s.n - 1, from + Math.floor((i / count) * segs));
      this.orbs.push({
        x: this.inside(s.sx[k] + (this.rng() - 0.5) * s.r * 0.5),
        y: this.inside(s.sy[k] + (this.rng() - 0.5) * s.r * 0.5),
        r: s.r * 0.62,
        value: total / count,
        skin: s.skin,
        life: CFG.orb.life,
      });
    }
    if (this.orbs.length > CFG.orb.max) this.orbs.splice(0, this.orbs.length - CFG.orb.max);
  }

  private inside(v: number) {
    const h = this.half - 20;
    return Math.max(-h, Math.min(h, v));
  }

  // --- jedzenie i przedmioty ------------------------------------------------

  private eat(dt: number) {
    const it = CFG.items;
    for (const s of this.snakes) {
      if (!s.alive || s.frozenT > 0) continue;
      const isP = s === this.player;
      const mul = isP ? this.itemMul : 1;
      const range = s.r * 1.9 + (s.magnetT > 0 ? it.magnetRange * mul + s.r : 0);
      const pull = (s.magnetT > 0 ? it.magnetPull : 260) + s.r * 2;
      const mouth = s.r * 0.95;

      for (const f of this.foods) {
        const dx = s.x - f.x;
        const dy = s.y - f.y;
        if (dx > range || dx < -range || dy > range || dy < -range) continue;
        const d = Math.hypot(dx, dy);
        if (d < mouth + (f.big ? CFG.food.bigRadius : CFG.food.radius)) {
          const gain = foodValue(s.level, this.elapsed) * (!f.big ? 1 : isP ? CFG.food.bigValue : CFG.food.bigValueBot);
          s.level += gain;
          if (isP) this.events.push({ type: 'eat', x: f.x, y: f.y, big: !!f.big, gain: f.big ? gain : undefined });
          this.placeFood(f);
        } else if (d < range) {
          f.x += (dx / d) * pull * dt;
          f.y += (dy / d) * pull * dt;
        }
      }
      for (const o of this.orbs) {
        if (o.life <= 0) continue;
        const reach = range + o.r;
        const dx = s.x - o.x;
        const dy = s.y - o.y;
        if (dx > reach || dx < -reach || dy > reach || dy < -reach) continue;
        const d = Math.hypot(dx, dy);
        if (d < mouth + o.r * 0.6) {
          s.level += o.value;
          o.life = 0;
          if (isP) this.events.push({ type: 'eat', x: o.x, y: o.y, big: true });
        } else if (d < reach) {
          o.x += (dx / d) * pull * dt;
          o.y += (dy / d) * pull * dt;
        }
      }
      for (const i of this.items) {
        if (Math.hypot(s.x - i.x, s.y - i.y) > s.r + it.radius) continue;
        this.applyItem(s, i.kind);
        if (isP) this.events.push({ type: 'pickup', x: i.x, y: i.y, kind: i.kind });
        Object.assign(i, this.randomPoint(120));
      }
    }
    for (const s of this.snakes) s.level = Math.min(s.level, CFG.maxLevel);
    for (const o of this.orbs) o.life -= dt;
    this.orbs = this.orbs.filter((o) => o.life > 0);
  }

  applyItem(s: Snake, kind: ItemKind) {
    const mul = s === this.player ? this.itemMul : 1;
    const it = CFG.items;
    if (kind === 'magnet') s.magnetT = Math.max(s.magnetT, it.magnetTime * mul);
    // Boty dostają krótsze przyspieszenie, inaczej gracz nie miałby jak uciec.
    if (kind === 'speed') s.speedT = Math.max(s.speedT, (s.brain ? 3 : it.speedTime) * mul);
    if (kind === 'shield') s.shieldT = Math.max(s.shieldT, it.shieldTime * mul);
  }

  levelBoostAmount() {
    return Math.round(Math.min(CFG.levelBoost.max, Math.max(CFG.levelBoost.min, this.player.level * CFG.levelBoost.rel)));
  }

  applyBooster(kind: BoosterKind) {
    const p = this.player;
    if (kind === 'level') p.level += this.levelBoostAmount();
    else this.applyItem(p, kind);
    this.events.push({ type: 'pickup', x: p.x, y: p.y, kind });
  }

  private updateOffer(dt: number) {
    if (this.offer) {
      this.offer.left -= dt;
      if (this.offer.left <= 0) this.offer = null;
      return;
    }
    this.offerIn -= dt;
    if (this.offerIn <= 0) {
      const kinds: BoosterKind[] = ['level', 'speed', 'magnet'];
      this.offer = { kind: kinds[Math.floor(this.rng() * 3)], left: CFG.offer.duration };
      this.offerIn = CFG.offer.every - CFG.offer.duration;
    }
  }

  takeOffer() {
    if (!this.offer || this.phase !== 'running') return;
    this.applyBooster(this.offer.kind);
    this.offer = null;
  }

  // --- moce -------------------------------------------------------------------

  startPower() {
    this.volleysLeft = this.power === 'ice' ? CFG.power.iceVolleys : CFG.power.fireShots;
    this.nextVolley = 0.3;
    if (this.phase === 'power') this.phase = 'running';
  }

  private updateShots(dt: number) {
    const c = CFG.power;
    const p = this.player;
    if (this.volleysLeft > 0 && (this.nextVolley -= dt) <= 0) {
      this.volleysLeft--;
      if (this.power === 'ice') {
        this.nextVolley = c.iceGap;
        const off = this.rng() * Math.PI;
        for (let i = 0; i < c.iceShots; i++) this.shoot(off + (i / c.iceShots) * Math.PI * 2, c.iceSpeed, c.iceLife);
        this.events.push({ type: 'volley', x: p.x, y: p.y, kind: 'ice' });
      } else {
        this.nextVolley = c.fireGap;
        this.shoot(this.aim(), c.fireSpeed, c.fireLife);
        if (this.volleysLeft % 3 === 0) this.events.push({ type: 'volley', x: p.x, y: p.y, kind: 'fire' });
      }
    }
    if (!this.shots.length) return;
    const targets = this.bossIn ? [...this.snakes, this.boss] : this.snakes;
    for (const s of this.shots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      for (const t of targets) {
        if (t === p || !t.alive || t.invulnT > 0 || s.life <= 0) continue;
        if (Math.hypot(s.x - t.x, s.y - t.y) > t.len + t.r + 40) continue;
        for (let i = 0; i < t.n; i++) {
          if (Math.hypot(s.x - t.sx[i], s.y - t.sy[i]) > t.r + 20) continue;
          this.shotHit(s, t);
          break;
        }
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  private shoot(angle: number, speed: number, life: number) {
    const p = this.player;
    this.shots.push({ x: p.x, y: p.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, kind: this.power });
  }

  /** Ogień celuje w najbliższego przeciwnika, a bez celu leci przed siebie. */
  private aim() {
    const p = this.player;
    let best = CFG.power.fireSpeed * CFG.power.fireLife;
    let angle = p.angle;
    for (const s of this.snakes) {
      if (s === p || !s.alive || s.invulnT > 0) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < best) {
        best = d;
        angle = Math.atan2(s.y - p.y, s.x - p.x);
      }
    }
    return angle + (this.rng() - 0.5) * 0.25;
  }

  private shotHit(s: Shot, t: Snake) {
    s.life = 0;
    this.events.push({ type: 'hit', x: s.x, y: s.y, kind: s.kind });
    if (s.kind === 'ice') {
      t.frozenT = t === this.boss ? 1 : CFG.power.freeze;
    } else if (t !== this.boss) {
      const lost = t.level * CFG.power.fireLoss;
      t.level = Math.max(3, t.level - lost);
      this.orbs.push({ x: this.inside(s.x), y: this.inside(s.y), r: t.r * 0.55, value: lost * 0.8, skin: t.skin, life: CFG.orb.life });
    }
  }

  // --- boss --------------------------------------------------------------------

  private moveBoss(dt: number) {
    const b = this.boss;
    const c = CFG.boss;
    if (!b.alive) return;
    b.tickTimers(dt);
    if (b.frozenT > 0) return;
    if (!this.bossIn) {
      const o = this.half + c.orbitOffset;
      const corners = [[o, -o], [o, o], [-o, o], [-o, -o]];
      const [cx, cy] = corners[this.bossCorner];
      if (Math.hypot(cx - b.x, cy - b.y) < 220) this.bossCorner = (this.bossCorner + 1) % 4;
      b.targetAngle = Math.atan2(cy - b.y, cx - b.x);
      b.move(dt, c.orbitSpeed, 2.4);
      return;
    }
    const p = this.player;
    this.bossDash = Math.max(0, this.bossDash - dt);
    this.bossDashIn -= dt;
    if (this.bossDashIn <= 0) {
      this.bossDash = c.dashTime;
      this.bossDashIn = c.dashEvery;
    }
    b.targetAngle = Math.atan2(p.y - b.y, p.x - b.x);
    // Po trafieniu na chwilę zwalnia, w szarży pędzi, ale słabiej skręca.
    const stunned = b.invulnT > c.hitInvuln - 1;
    const speed = c.speed * (stunned ? 0.45 : this.bossDash > 0 ? c.dashMul : 1);
    b.move(dt, speed, this.bossDash > 0 ? c.turn * 0.5 : c.turn);
  }

  private enterBoss() {
    this.bossIn = true;
    this.timeLeft += CFG.boss.bonusTime;
    this.events.push({ type: 'bossEnter' });
  }

  private hitBoss(seg: number) {
    const b = this.boss;
    this.bossHp--;
    b.invulnT = CFG.boss.hitInvuln;
    if (this.bossHp > 0) {
      this.events.push({ type: 'bossHit', x: b.sx[seg], y: b.sy[seg], hp: this.bossHp });
      b.len *= 0.86;
      return;
    }
    b.alive = false;
    this.bossIn = false;
    this.player.kills++;
    this.events.push({ type: 'bossDead', x: b.x, y: b.y });
    this.finish('boss');
  }

  // --- przebieg rundy ------------------------------------------------------------

  revive() {
    if (this.phase !== 'dead') return;
    const p = this.player;
    this.reviveUsed = true;
    p.invulnT = CFG.revive.invuln;
    p.speedT = Math.max(p.speedT, CFG.revive.speed);
    p.frozenT = 0;
    this.phase = 'running';
    this.events.push({ type: 'revive', x: p.x, y: p.y });
  }

  finish(reason: EndReason) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.endReason = reason;
  }

  standings(): Standing[] {
    return this.snakes
      .filter((s) => s.alive)
      .map((s) => ({ name: s.name, level: Math.floor(s.level), skin: s.skin, isPlayer: s === this.player }))
      .sort((a, b) => b.level - a.level || Number(b.isPlayer) - Number(a.isPlayer));
  }

  leader(): Snake {
    let best = this.player;
    for (const s of this.snakes) if (s.alive && Math.floor(s.level) > Math.floor(best.level)) best = s;
    return best;
  }

  coinsFor(rank: number, level: number, kills: number) {
    const c = CFG.coins;
    return Math.round(level * c.perLevel + kills * c.perKill + (c.ranks[rank - 1] ?? 20));
  }
}
