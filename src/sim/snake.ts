import { CFG, lengthFor, radiusFor } from './config';

export type Personality = 'collector' | 'hunter' | 'opportunist';

export interface BotBrain {
  kind: Personality;
  talent: number;
  thinkIn: number;
  huntId: number;
  huntTime: number;
  burstCd: number;
  wander: number;
}

export const angleDiff = (from: number, to: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Snake {
  alive = true;
  kills = 0;
  targetAngle: number;
  r: number;
  len: number;
  speedT = 0;
  magnetT = 0;
  shieldT = 0;
  invulnT = 0;
  frozenT = 0;
  biteCd = 0;
  respawnIn = 0;
  /** Mnożnik stały (ulepszenia gracza). */
  speedMul = 1;
  brain: BotBrain | null = null;

  /** Pozycje segmentów; indeks 0 to głowa. */
  sx: number[] = [];
  sy: number[] = [];
  n = 0;

  /** Ślad głowy w równych odstępach; najnowszy punkt na końcu. */
  private tx: number[] = [];
  private ty: number[] = [];

  constructor(
    public id: number,
    public name: string,
    public skin: number,
    public level: number,
    public x: number,
    public y: number,
    public angle: number,
  ) {
    this.targetAngle = angle;
    this.r = radiusFor(level);
    this.len = lengthFor(level);
    this.layTrail();
  }

  get spacing() {
    return this.r * CFG.body.spacing;
  }

  /** Układa ciało w linii prostej za głową. */
  layTrail() {
    const step = CFG.body.trailStep;
    const count = Math.ceil(this.len / step) + 4;
    this.tx = [];
    this.ty = [];
    for (let i = count; i >= 0; i--) {
      this.tx.push(this.x - Math.cos(this.angle) * i * step);
      this.ty.push(this.y - Math.sin(this.angle) * i * step);
    }
    this.updateSegments();
  }

  tickTimers(dt: number) {
    this.speedT = Math.max(0, this.speedT - dt);
    this.magnetT = Math.max(0, this.magnetT - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.frozenT = Math.max(0, this.frozenT - dt);
    this.biteCd = Math.max(0, this.biteCd - dt);
  }

  speed() {
    const m = CFG.move;
    return (m.base + this.r * m.perRadius) * this.speedMul * (this.speedT > 0 ? m.boost : 1);
  }

  turnRate() {
    const m = CFG.move;
    const k = Math.min(1, this.r / m.turnBigRadius);
    return m.turnSmall + (m.turnBig - m.turnSmall) * k;
  }

  grow(dt: number) {
    this.r += (radiusFor(this.level) - this.r) * Math.min(1, dt * 6);
    const target = lengthFor(this.level);
    if (this.len > target) this.len = Math.max(target, this.len - 900 * dt);
    else this.len = Math.min(target, this.len + (CFG.body.regrowBase + target * CFG.body.regrowRel) * dt);
  }

  move(dt: number, speed = this.speed(), turn = this.turnRate()) {
    const d = angleDiff(this.angle, this.targetAngle);
    const max = turn * dt;
    this.angle += Math.max(-max, Math.min(max, d));
    this.x += Math.cos(this.angle) * speed * dt;
    this.y += Math.sin(this.angle) * speed * dt;
  }

  /** Dopisuje ślad po przesunięciu głowy i przelicza segmenty. */
  updateSegments() {
    const step = CFG.body.trailStep;
    const { tx, ty } = this;
    let lx = tx[tx.length - 1];
    let ly = ty[ty.length - 1];
    let d = Math.hypot(this.x - lx, this.y - ly);
    while (d >= step) {
      lx += ((this.x - lx) / d) * step;
      ly += ((this.y - ly) / d) * step;
      tx.push(lx);
      ty.push(ly);
      d = Math.hypot(this.x - lx, this.y - ly);
    }
    const spacing = this.spacing;
    this.n = Math.max(4, Math.floor(this.len / spacing));
    const last = tx.length - 1;
    this.sx[0] = this.x;
    this.sy[0] = this.y;
    for (let i = 1; i < this.n; i++) {
      const dist = i * spacing;
      if (dist <= d) {
        const k = d > 0 ? dist / d : 0;
        this.sx[i] = this.x + (lx - this.x) * k;
        this.sy[i] = this.y + (ly - this.y) * k;
        continue;
      }
      const f = Math.max(0, last - (dist - d) / step);
      const a = Math.floor(f);
      const b = Math.min(last, a + 1);
      const k = f - a;
      this.sx[i] = tx[a] + (tx[b] - tx[a]) * k;
      this.sy[i] = ty[a] + (ty[b] - ty[a]) * k;
    }
    const need = Math.ceil(Math.max(this.len, lengthFor(this.level)) / step) + 60;
    if (tx.length > need + 400) {
      tx.splice(0, tx.length - need);
      ty.splice(0, ty.length - need);
    }
  }
}
