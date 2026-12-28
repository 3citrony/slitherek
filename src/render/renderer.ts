import { Application, BitmapText, Container, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js';
import type { GameEvent, World } from '../sim/world';
import type { Snake } from '../sim/snake';
import { LCFG, LetterWorld } from '../sim/letters';
import { makeTextures, paintSnake, skinColor, U, type SkinTextures, type Textures } from './textures';

export const FONT = 'Baloo 2';

/** Sprite'y używane ponownie co klatkę, w kolejności rysowania. */
class Pool {
  private i = 0;
  private list: Sprite[] = [];
  constructor(readonly layer: Container) {}
  begin() {
    this.i = 0;
  }
  next(tex: Texture, x: number, y: number, scale: number, rotation = 0, tint = 0xffffff, alpha = 1) {
    let s = this.list[this.i++];
    if (!s) {
      s = new Sprite(tex);
      s.anchor.set(0.5);
      this.list.push(s);
      this.layer.addChild(s);
    }
    s.texture = tex;
    s.position.set(x, y);
    s.scale.set(scale);
    s.rotation = rotation;
    s.tint = tint;
    s.alpha = alpha;
    s.visible = true;
    return s;
  }
  end() {
    for (let k = this.i; k < this.list.length && this.list[k].visible; k++) this.list[k].visible = false;
  }
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: number; tex: Texture; grow: number }
interface Popup { x: number; y: number; life: number; text: string; color: number; size: number; ghost: boolean }

export interface Marker { x: number; y: number; angle: number; visible: boolean }

export class Renderer {
  readonly app = new Application();
  tex!: Textures;
  zoom = 0.6;
  /** Podpisy i korona; wyłączone w tle menu, gdzie zasłaniałyby formularz. */
  names = true;
  leaderMark: Marker = { x: 0, y: 0, angle: 0, visible: false };
  bossMark: Marker = { x: 0, y: 0, angle: 0, visible: false };

  private floor!: TilingSprite;
  private world = new Container();
  private border = new Graphics();
  private food!: Pool;
  private orbs!: Pool;
  private shadows!: Pool;
  private bodies!: Pool;
  private fx!: Pool;
  private labelLayer = new Container();
  private labels: BitmapText[] = [];
  private labelI = 0;
  private iconPool!: Pool;
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private shake = 0;
  private time = 0;
  private camX = 0;
  private camY = 0;
  private trailT = 0;
  private glyphs = new Map<string, Texture>();
  private bubbleTex!: Texture;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  async init(host: HTMLElement) {
    await this.app.init({
      resizeTo: window,
      background: 0x0b0d18,
      antialias: false,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });
    host.appendChild(this.app.canvas);
    this.tex = makeTextures();
    this.bubbleTex = drawBubble();
    this.floor = new TilingSprite({ texture: this.tex.floor, width: 100, height: 100 });
    this.app.stage.addChild(this.floor, this.world, this.labelLayer);
    const layer = () => this.world.addChild(new Container());
    this.food = new Pool(layer());
    this.orbs = new Pool(layer());
    this.world.addChild(this.border);
    this.shadows = new Pool(layer());
    this.bodies = new Pool(layer());
    this.fx = new Pool(layer());
    this.iconPool = new Pool(this.labelLayer.addChild(new Container()));
  }

  /** Czyści ślady poprzedniej rundy i ustawia kamerę od razu na graczu. */
  reset(w: World) {
    this.particles.length = 0;
    this.popups.length = 0;
    this.camX = w.player.x;
    this.camY = w.player.y;
    this.zoom = this.targetZoom(w);
    const h = w.half;
    this.border.clear();
    this.border.rect(-h - 1500, -h - 1500, 2 * h + 3000, 1500).rect(-h - 1500, h, 2 * h + 3000, 1500);
    this.border.rect(-h - 1500, -h, 1500, 2 * h).rect(h, -h, 1500, 2 * h);
    this.border.fill({ color: 0x3a0716, alpha: 0.55 });
    this.border.rect(-h, -h, 2 * h, 2 * h).stroke({ color: 0xff3b4e, width: 16, alpha: 0.85 });
  }

  private targetZoom(w: World) {
    const p = w.player;
    const { width, height } = this.app.screen;
    // Litery są daleko od siebie, więc widok jest szeroki; na szerokim ekranie trzeba oddalić, żeby zmieściła się wysokość.
    if (w instanceof LetterWorld) return Math.sqrt(width * height) / (width > height ? 1100 : 900);
    const view = (620 + 13 * p.r) * (p.speedT > 0 ? 1.12 : 1);
    return Math.sqrt(width * height) / view;
  }

  handle(events: GameEvent[], w: World) {
    for (const e of events) {
      switch (e.type) {
        case 'eat':
          if (e.gain) {
            this.burst(e.x, e.y, 14, 0x9ff5ff, 11, 240);
            this.popups.push({ x: e.x, y: e.y, life: 0.9, ghost: false, text: `+${Math.round(e.gain)}`, color: 0x9ff5ff, size: 26 });
          } else this.burst(e.x, e.y, e.big ? 5 : 3, 0x9ff5ff, e.big ? 9 : 6, 130);
          break;
        case 'kill':
          this.burst(e.x, e.y, 22, skinColor(e.skin), e.r * 0.4, 380);
          this.popups.push({
            x: e.x, y: e.y, life: 1.3, ghost: true,
            text: e.byPlayer ? ['Mniam!', 'Pycha!', 'Chrup!', 'Smacznego!'][w.player.kills % 4] : '',
            color: 0x7dffb0, size: 30,
          });
          if (e.byPlayer) this.shake = Math.max(this.shake, 7);
          break;
        case 'cut':
          this.burst(e.x, e.y, 10, skinColor(e.skin), e.r * 0.3, 260);
          if (e.ofPlayer) {
            this.shake = Math.max(this.shake, 9);
            this.popups.push({ x: e.x, y: e.y, life: 1, ghost: false, text: 'Au! Ogon!', color: 0xff8a8a, size: 26 });
          }
          break;
        case 'pickup':
          this.wave(e.x, e.y, 0xfff2a0, w.player.r * 3);
          this.burst(e.x, e.y, 12, 0xfff2a0, 9, 260);
          break;
        case 'block':
          this.wave(e.x, e.y, 0x66e0ff, e.r * 5);
          if (e.player) this.popups.push({ x: e.x, y: e.y, life: 1, ghost: false, text: 'Tarcza!', color: 0x8ae8ff, size: 28 });
          break;
        case 'volley':
          if (e.kind === 'ice') this.wave(e.x, e.y, 0x9fe4ff, 900);
          this.shake = Math.max(this.shake, e.kind === 'ice' ? 8 : 3);
          break;
        case 'hit':
          this.burst(e.x, e.y, 7, e.kind === 'ice' ? 0xc8f1ff : 0xff9a3d, 13, 240);
          break;
        case 'revive':
          this.wave(e.x, e.y, 0xffffff, 700);
          break;
        case 'playerDead':
          this.shake = 16;
          this.burst(w.player.x, w.player.y, 30, 0xff5b6e, 18, 420);
          break;
        case 'bossEnter':
          this.shake = 18;
          break;
        case 'bossHit':
          this.shake = 14;
          this.burst(e.x, e.y, 26, 0xff8a2a, 22, 480);
          this.popups.push({ x: e.x, y: e.y, life: 1.2, ghost: false, text: 'Trafiony!', color: 0xffc44d, size: 34 });
          break;
        case 'bossDead':
          this.shake = 24;
          for (let i = 0; i < w.boss.n; i += 2) this.burst(w.boss.sx[i], w.boss.sy[i], 8, 0xff8a2a, 26, 420);
          break;
      }
    }
  }

  private burst(x: number, y: number, n: number, color: number, size: number, speed: number) {
    for (let i = 0; i < n && this.particles.length < 500; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const max = 0.35 + Math.random() * 0.4;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size: size * (0.5 + Math.random()), color, tex: this.tex.misc.dot, grow: 0 });
    }
  }

  private wave(x: number, y: number, color: number, to: number) {
    this.particles.push({ x, y, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 10, color, tex: this.tex.misc.ring, grow: to / 0.6 });
  }

  draw(w: World, dt: number) {
    this.time += dt;
    const p = w.player;
    const { width, height } = this.app.screen;
    const m = this.tex.misc;

    this.zoom += (this.targetZoom(w) - this.zoom) * Math.min(1, dt * 2.5);
    const k = Math.min(1, dt * 14);
    this.camX += (p.x - this.camX) * k;
    this.camY += (p.y - this.camY) * k;
    this.shake = Math.max(0, this.shake - dt * 34);
    const sh = this.calm ? 0 : this.shake;
    const cx = this.camX + ((Math.random() - 0.5) * sh) / this.zoom;
    const cy = this.camY + ((Math.random() - 0.5) * sh) / this.zoom;
    const z = this.zoom;
    this.world.scale.set(z);
    this.world.position.set(width / 2 - cx * z, height / 2 - cy * z);
    this.floor.width = width;
    this.floor.height = height;
    this.floor.tileScale.set(z);
    this.floor.tilePosition.set(this.world.x, this.world.y);

    const hw = width / 2 / z;
    const hh = height / 2 / z;
    const inView = (x: number, y: number, r: number) =>
      x > cx - hw - r && x < cx + hw + r && y > cy - hh - r && y < cy + hh + r;
    const S = 1 / U;

    this.food.begin();
    const fs = 0.29 * Math.max(1, 0.5 / z);
    // Od końca: duże gwiazdki są na początku listy, więc trafiają na wierzch.
    for (let i = w.foods.length - 1; i >= 0; i--) {
      const f = w.foods[i];
      if (!inView(f.x, f.y, 90)) continue;
      const t = this.time * 3 + f.phase;
      this.food.next(m.food, f.x, f.y, (f.big ? fs * 2.9 : fs) * (1 + Math.sin(t) * 0.12), Math.sin(t * 0.4) * 0.5);
    }
    this.food.end();

    this.orbs.begin();
    for (const o of w.orbs) {
      if (!inView(o.x, o.y, o.r)) continue;
      const fade = Math.min(1, o.life / 2);
      this.orbs.next(m.orb, o.x, o.y, (o.r / 78) * (0.7 + 0.3 * fade), 0, skinColor(o.skin), fade);
    }
    for (const i of w.items) {
      if (!inView(i.x, i.y, 60)) continue;
      const s = 0.42 * Math.max(1, 0.55 / z) * (1 + Math.sin(this.time * 4 + i.x) * 0.06);
      this.orbs.next(m.glow, i.x, i.y, s * 1.5, 0, 0xffffff, 0.35);
      this.orbs.next(m[i.kind], i.x, i.y, s);
    }
    this.orbs.end();

    this.shadows.begin();
    this.bodies.begin();
    this.fx.begin();
    this.iconPool.begin();
    this.labelI = 0;
    const leader = w.leader();
    const order = w.snakes.filter((s) => s.alive).sort((a, b) => a.level - b.level);
    if (w.boss.alive) order.push(w.boss);
    // W tle menu nie ma węża gracza: jest tam jego podgląd.
    for (const s of order) if (this.names || s !== w.player) this.snake(w, s, inView, S);
    this.bodies.end();
    this.shadows.end();

    for (const s of w.shots) {
      this.fx.next(m.glow, s.x, s.y, 0.7, 0, s.kind === 'ice' ? 0x66c8ff : 0xff7a1a, 0.7);
      this.fx.next(m[s.kind], s.x, s.y, 0.42, s.kind === 'ice' ? this.time * 6 : Math.atan2(s.vy, s.vx) - Math.PI / 2);
    }

    if (p.speedT > 0 && w.phase === 'running' && (this.trailT -= dt) <= 0) {
      this.trailT = 0.025;
      const i = p.n - 1;
      this.particles.push({
        x: p.sx[i], y: p.sy[i], vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40,
        life: 0.55, max: 0.55, size: p.r * 0.8, color: 0x7fd6ff, tex: m.glow, grow: 0,
      });
    }
    for (const q of this.particles) {
      q.life -= dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vx *= 1 - 2.5 * dt;
      q.vy *= 1 - 2.5 * dt;
      q.size += q.grow * dt;
      const t = Math.max(0, q.life / q.max);
      this.fx.next(q.tex, q.x, q.y, (q.size / 60) * (q.grow ? 1 : 0.4 + 0.6 * t), 0, q.color, t);
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (w instanceof LetterWorld) this.letters(w);
    this.fx.end();

    this.labelLayer.visible = this.names;
    const toScreen = (x: number, y: number) => [this.world.x + x * z, this.world.y + y * z] as const;
    // W literkach poziomy i imiona tylko by rozpraszały.
    for (const s of w instanceof LetterWorld ? [] : order) {
      if (!inView(s.x, s.y, s.r * 3)) continue;
      const [x, y] = toScreen(s.x, s.y);
      const size = Math.max(12, Math.min(26, 9 + s.r * z * 0.42));
      const color = s === p ? 0xffffff : s === w.boss ? 0xffb13d : Math.floor(s.level) < Math.floor(p.level) ? 0xa8ffb8 : Math.floor(s.level) > Math.floor(p.level) ? 0xff9a96 : 0xffe89a;
      const top = y - s.r * z * 1.35 - size;
      this.label(`Poz. ${Math.floor(s.level)}\n${s.name}`, x, top, size, color);
      if (s === leader) this.iconPool.next(m.crown, x, top - size * 1.6, size / 100);
      if (s.frozenT > 0) this.iconPool.next(m.ice, x, y, (s.r * z) / 50, 0, 0xffffff, 0.9);
    }
    for (const q of this.popups) {
      q.life -= dt;
      const [x, y] = toScreen(q.x, q.y);
      const up = (1.3 - q.life) * 60;
      const a = Math.min(1, q.life * 2);
      if (q.ghost) this.iconPool.next(m.ghost, x + Math.sin(q.life * 8) * 6, y - up - 34, 0.24, 0, 0xffffff, a * 0.9);
      if (q.text) this.label(q.text, x, y - up, q.size, q.color, a);
    }
    this.popups = this.popups.filter((q) => q.life > 0);
    for (let i = this.labelI; i < this.labels.length; i++) this.labels[i].visible = false;
    this.iconPool.end();

    if (w instanceof LetterWorld) {
      this.mark(this.leaderMark, w.pointer, w);
    } else this.mark(this.leaderMark, leader === p ? null : leader, w);
    this.mark(this.bossMark, w.bossIn ? w.boss : null, w);
  }

  private snake(w: World, s: Snake, inView: (x: number, y: number, r: number) => boolean, S: number) {
    const m = this.tex.misc;
    const skin: SkinTextures = s === w.boss ? this.tex.boss : this.tex.skins[s.skin];
    const scale = s.r * S;
    let tint = 0xffffff;
    if (s.frozenT > 0) tint = 0x8fd4ff;
    else if (s === w.boss && w.bossDash > 0) tint = 0xffb0a0;
    const blink = s.invulnT > 0 && s.level > 0 ? 0.7 + 0.3 * Math.sin(this.time * 18) : 1;

    const visible = inView(s.x, s.y, s.r * 3);
    paintSnake(
      skin, s.n, (i) => [s.sx[i], s.sy[i]], s.r,
      (t, x, y, sx, sy, rot, i) => {
        if (!inView(x, y, s.r * 3)) return;
        if (i === 0) {
          this.shadows.next(m.shadow, x + s.r * 0.2, y + s.r * 0.4, s.r / 54);
          if (s.speedT > 0 && s.frozenT <= 0) this.bodies.next(m.glow, x, y, s.r / 26, 0, 0x8fdcff, 0.75);
        } else if (i % 2) this.shadows.next(m.shadow, x + s.r * 0.2, y + s.r * 0.35, (s.r / 62) * Math.min(1, sy / scale));
        this.bodies.next(t, x, y, 1, rot, tint, blink).scale.set(sx, sy);
      },
      s.angle, visible && this.mouthOpen(w, s),
    );
    if (!visible) return;
    if (s.shieldT > 0) {
      const a = s.shieldT < 3 ? 0.45 + 0.45 * Math.sin(this.time * 14) : 0.9;
      this.fx.next(m.ring, s.x, s.y, s.r / 42, 0, 0x66e0ff, a);
    }
    if (s.magnetT > 0 && s === w.player) {
      const t = (this.time * 1.4) % 1;
      this.fx.next(m.ring, s.x, s.y, ((330 + s.r) / 84) * (1 - t), 0, 0xa9a4ff, t * 0.4);
    }
  }

  /** Bańki z literami, litery na ciele węża i te lecące do Strażnika. */
  private letters(w: LetterWorld) {
    const put = (l: string, x: number, y: number, r: number, tint: number, alpha = 1) => {
      this.fx.next(this.bubbleTex, x, y, r / 120, 0, tint, alpha);
      this.fx.next(this.glyph(w.glyph(l)), x, y, r / 120, 0, 0xffffff, alpha);
    };
    const p = w.player;
    // Przy karmieniu zebrane litery bledną, żeby nie myliły się z tymi do złapania.
    for (let i = w.beads.length - 1; i >= 0; i--) {
      const k = 3 + i * 2;
      if (k < p.n) put(w.beads[i].letter, p.sx[k], p.sy[k], p.r * 0.78, w.beads[i].tint, w.task?.stage === 'feed' ? 0.4 : 0.9);
    }
    for (const b of w.bubbles) {
      const grow = Math.min(1, b.age / 0.3);
      const r = LCFG.bubble * (0.3 + 0.7 * grow) * (1 + Math.sin(this.time * 2.4 + b.tint) * 0.03);
      if (w.hint && b.letter === w.task?.letter) {
        const t = 0.5 + 0.5 * Math.sin(this.time * 5);
        this.fx.next(this.tex.misc.glow, b.x, b.y, (r / 94) * (2 + t * 0.5), 0, 0xffe066, 0.9);
        this.fx.next(this.tex.misc.ring, b.x, b.y, (r / 84) * (1.08 + t * 0.2), 0, 0xffe066, 1);
      }
      put(b.letter, b.x, b.y, r, b.tint, 0.3 + 0.7 * grow);
    }
    for (const { bubble: b, t } of w.fading) put(b.letter, b.x, b.y, LCFG.bubble * (1 - t * 0.6), b.tint, 1 - t);
    for (const f of w.flying) put(f.letter, f.x, f.y, LCFG.bubble * (1 - f.t * 0.5), f.tint);
  }

  private glyph(l: string) {
    let t = this.glyphs.get(l);
    if (!t) this.glyphs.set(l, (t = drawGlyph(l)));
    return t;
  }

  /** Paszcza otwiera się, gdy tuż przed głową jest coś do zjedzenia. */
  private mouthOpen(w: World, s: Snake) {
    if (s.frozenT > 0) return false;
    if (s === w.boss) return w.bossDash > 0 || Math.sin(this.time * 5) > 0.3;
    const reach = s.r * 2.6;
    const ax = s.x + Math.cos(s.angle) * s.r * 1.6;
    const ay = s.y + Math.sin(s.angle) * s.r * 1.6;
    if (w instanceof LetterWorld)
      return w.bubbles.some((b) => b.letter === w.task?.letter && Math.hypot(b.x - ax, b.y - ay) < reach + LCFG.bubble * 0.6);
    for (const o of w.orbs) if (Math.abs(o.x - ax) < reach && Math.abs(o.y - ay) < reach) return true;
    for (const t of w.snakes) {
      if (t === s || !t.alive || t.level >= s.level) continue;
      if (Math.hypot(t.x - ax, t.y - ay) < reach + t.r * 2) return true;
    }
    return false;
  }

  private label(text: string, x: number, y: number, size: number, tint: number, alpha = 1) {
    let l = this.labels[this.labelI++];
    if (!l) {
      l = new BitmapText({
        text,
        style: { fontFamily: FONT, fontSize: 40, fontWeight: '800', fill: 0xffffff, stroke: { color: 0x0a0c16, width: 9 }, align: 'center', lineHeight: 38 },
      });
      l.anchor.set(0.5, 0.5);
      this.labels.push(l);
      this.labelLayer.addChild(l);
    }
    if (l.text !== text) l.text = text;
    l.visible = true;
    l.position.set(x, y);
    l.scale.set(size / 40);
    l.tint = tint;
    l.alpha = alpha;
  }

  /** Czy punkt widać na ekranie. W literkach bańka schowana pod paskiem i poleceniem się nie liczy. */
  sees(s: { x: number; y: number }, w: World) {
    const { width, height } = this.app.screen;
    const x = this.world.x + s.x * this.zoom;
    const y = this.world.y + s.y * this.zoom;
    const covered = w instanceof LetterWorld && y < LETTERS_TOP - 30 && Math.abs(x - width / 2) < 250;
    return x > 0 && x < width && y > 0 && y < height && !covered;
  }

  private mark(out: Marker, s: { x: number; y: number } | null, w: World) {
    out.visible = false;
    if (!s || w.phase !== 'running') return;
    if (this.sees(s, w)) return;
    const { width, height } = this.app.screen;
    const x = this.world.x + s.x * this.zoom;
    const y = this.world.y + s.y * this.zoom;
    const top = w instanceof LetterWorld ? LETTERS_TOP : 200;
    const a = Math.atan2(y - height / 2, x - width / 2);
    // Strzałka trzyma się elipsy w środku ekranu, z dala od paneli.
    out.visible = true;
    out.angle = a;
    out.x = width / 2 + Math.cos(a) * width * 0.4;
    out.y = Math.max(top, height / 2 + Math.sin(a) * height * 0.3);
  }
}

/** Wysokość paska, gwiazdek i polecenia w trybie literek. */
const LETTERS_TOP = 260;

function canvas(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.translate(size / 2, size / 2);
  return [c, g] as const;
}

/** Biała bańka o promieniu 120, barwiona przy rysowaniu. */
function drawBubble() {
  const [c, g] = canvas(256);
  const f = g.createRadialGradient(-30, -40, 10, 0, 0, 122);
  f.addColorStop(0, '#ffffff');
  f.addColorStop(0.75, '#dcdcdc');
  f.addColorStop(1, '#b4b4b4');
  g.fillStyle = f;
  g.beginPath();
  g.arc(0, 0, 118, 0, 7);
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.fillStyle = '#ffffffc0';
  g.beginPath();
  g.ellipse(-52, -72, 30, 15, -0.6, 0, 7);
  g.fill();
  return Texture.from(c);
}

function drawGlyph(l: string) {
  const [c, g] = canvas(256);
  g.font = `800 168px "${FONT}"`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // Wyśrodkowanie według kształtu, żeby ogonki i kreski nie przesuwały litery z bańki.
  const m = g.measureText(l);
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const k = Math.min(1, 176 / h);
  g.scale(k, k);
  const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.lineJoin = 'round';
  g.lineWidth = 22;
  g.strokeStyle = '#141830';
  g.strokeText(l, 0, y);
  g.fillStyle = '#ffffff';
  g.fillText(l, 0, y);
  return Texture.from(c);
}
