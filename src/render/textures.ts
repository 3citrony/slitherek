import { Rectangle, Texture } from 'pixi.js';
import { CREATURES } from './creatures';

/** Cała grafika gry powstaje tutaj, z kodu. Połowa szerokości ciała w teksturze to U pikseli. */
export const U = 56;
const CELL = 192;
const C = CELL / 2;

type Pattern = 'bands' | 'diamonds' | 'scales' | 'stripe' | 'spots';
type Spikes = 'none' | 'thorns' | 'fins';
interface Skin { name: string; light: string; base: string; dark: string; accent: string; pattern: Pattern; spikes: Spikes; eye: string }

/** Klasyczne skórki: wspólny kształt, różne kolory i wzory. Gatunki z własnym kształtem są w creatures.ts. */
const CLASSIC: Skin[] = [
  { name: 'Mięta', light: '#8dffd6', base: '#22c79a', dark: '#0b6b5c', accent: '#fff4a8', pattern: 'diamonds', spikes: 'fins', eye: '#fff07a' },
  { name: 'Koral', light: '#ffb199', base: '#ff5b4d', dark: '#8f1b3a', accent: '#ffe0b8', pattern: 'bands', spikes: 'thorns', eye: '#ffe14d' },
  { name: 'Fiolet', light: '#d6b3ff', base: '#8f52f2', dark: '#3c1a86', accent: '#7dfcff', pattern: 'scales', spikes: 'thorns', eye: '#8dffea' },
  { name: 'Słońce', light: '#fff0a0', base: '#ffb81f', dark: '#a34f06', accent: '#6b2a07', pattern: 'spots', spikes: 'none', eye: '#ffffff' },
  { name: 'Ocean', light: '#a6e6ff', base: '#2c8cff', dark: '#103a96', accent: '#ffffff', pattern: 'stripe', spikes: 'fins', eye: '#ffd95c' },
  { name: 'Noc', light: '#7683ad', base: '#343c62', dark: '#14172e', accent: '#ff4fa3', pattern: 'bands', spikes: 'fins', eye: '#ff7ac0' },
  { name: 'Limonka', light: '#e4ff8f', base: '#9ddb1d', dark: '#456b06', accent: '#345504', pattern: 'scales', spikes: 'none', eye: '#ffffff' },
  { name: 'Róż', light: '#ffc6e6', base: '#ff5cad', dark: '#8d1a63', accent: '#ffffff', pattern: 'spots', spikes: 'none', eye: '#fff3a6' },
  { name: 'Srebro', light: '#ffffff', base: '#b9c6d8', dark: '#55627a', accent: '#6fd0ff', pattern: 'scales', spikes: 'thorns', eye: '#66d9ff' },
  { name: 'Turkus', light: '#bdfcff', base: '#1fc3d6', dark: '#0a5a75', accent: '#ff9d5c', pattern: 'bands', spikes: 'none', eye: '#ffe9a3' },
  { name: 'Miedź', light: '#ffce9e', base: '#d1753a', dark: '#6b2c14', accent: '#3de0c2', pattern: 'diamonds', spikes: 'thorns', eye: '#a6ffe9' },
  { name: 'Mech', light: '#c2e6a1', base: '#5a9a4a', dark: '#22482a', accent: '#f4d35e', pattern: 'stripe', spikes: 'fins', eye: '#ffe680' },
];
const BOSS: Skin = { name: 'Strażnik', light: '#ff6a4a', base: '#7d1024', dark: '#22040f', accent: '#ff8a2a', pattern: 'diamonds', spikes: 'thorns', eye: '#ffcf33' };

/** Wszystkie skórki w kolejności zapisywanej u graczy. */
export const SKINS: { name: string; base: string }[] = [...CLASSIC, ...CREATURES];
/** W menu najpierw gatunki, potem klasyczne. */
export const SKIN_ORDER = SKINS.map((_, i) => (i + CLASSIC.length) % SKINS.length);

export const skinColor = (i: number) => parseInt((i < 0 ? BOSS : SKINS[i]).base.slice(1), 16);

export interface SkinTextures {
  body: Texture;
  tip: Texture;
  tipScale: number;
  head: Texture;
  open: Texture;
  /** Wygląd co `altEvery`-tego segmentu. */
  alt: Texture | null;
  altEvery: number;
  neck: Texture | null;
  neckScale: number;
}
export type MiscName =
  | 'glow' | 'food' | 'orb' | 'ring' | 'ice' | 'fire' | 'crown' | 'ghost' | 'shadow' | 'dot'
  | 'magnet' | 'speed' | 'shield' | 'level' | 'skull';

export interface Textures {
  skins: SkinTextures[];
  boss: SkinTextures;
  misc: Record<MiscName, Texture>;
  /** Obrazki do interfejsu HTML. */
  icon: Record<MiscName, string>;
  headIcon: string[];
  /** Cały wąż na przezroczystym tle, do podglądu w menu. */
  preview(skin: number, width: number, height: number): string;
  floor: Texture;
}

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function poly(g: Ctx, pts: number[][]) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

function across(g: Ctx, s: Skin, half: number) {
  const f = g.createLinearGradient(0, -half, 0, half);
  f.addColorStop(0, s.dark);
  f.addColorStop(0.22, s.base);
  f.addColorStop(0.45, s.light);
  f.addColorStop(0.62, s.base);
  f.addColorStop(1, s.dark);
  return f;
}

function spikes(g: Ctx, s: Skin) {
  if (s.spikes === 'none') return;
  g.lineWidth = 4;
  g.strokeStyle = s.dark;
  g.fillStyle = s.accent;
  for (const m of [-1, 1]) {
    if (s.spikes === 'thorns') poly(g, [[22, m * 42], [-34, m * 84], [-20, m * 42]]);
    else {
      g.beginPath();
      g.moveTo(26, m * 44);
      g.quadraticCurveTo(0, m * 82, -40, m * 72);
      g.quadraticCurveTo(-18, m * 58, -22, m * 42);
      g.closePath();
    }
    g.fill();
    g.stroke();
  }
}

function pattern(g: Ctx, s: Skin) {
  g.fillStyle = s.accent;
  g.strokeStyle = s.accent;
  if (s.pattern === 'bands') {
    g.globalAlpha = 0.85;
    g.beginPath();
    g.ellipse(-16, 0, 9, 50, 0, 0, 7);
    g.fill();
  } else if (s.pattern === 'diamonds') {
    g.globalAlpha = 0.9;
    poly(g, [[30, 0], [0, -20], [-30, 0], [0, 20]]);
    g.fill();
    g.fillStyle = s.dark;
    poly(g, [[14, 0], [0, -9], [-14, 0], [0, 9]]);
    g.fill();
  } else if (s.pattern === 'stripe') {
    g.globalAlpha = 0.8;
    g.fillRect(-60, -9, 120, 18);
  } else if (s.pattern === 'spots') {
    g.globalAlpha = 0.85;
    for (const [x, y, r] of [[0, 0, 13], [-6, -31, 8], [-6, 31, 8]]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  } else {
    g.globalAlpha = 0.5;
    g.lineWidth = 4;
    g.strokeStyle = s.dark;
    for (const y of [-30, -10, 10, 30]) {
      g.beginPath();
      g.arc(-14, y, 13, -1.3, 1.3);
      g.stroke();
      g.beginPath();
      g.arc(14, y + 10, 13, -1.3, 1.3);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}

function drawBody(g: Ctx, s: Skin) {
  spikes(g, s);
  g.beginPath();
  g.ellipse(0, 0, 58, U, 0, 0, 7);
  g.fillStyle = across(g, s, U);
  g.fill();
  g.save();
  g.clip();
  pattern(g, s);
  // Połysk i cień pod następną płytką dają wrażenie głębi.
  const gl = g.createLinearGradient(-58, 0, 58, 0);
  gl.addColorStop(0, 'rgba(0,0,0,.35)');
  gl.addColorStop(0.45, 'rgba(0,0,0,0)');
  gl.addColorStop(1, 'rgba(255,255,255,.18)');
  g.fillStyle = gl;
  g.fillRect(-60, -60, 120, 120);
  g.restore();
  g.lineWidth = 5;
  g.strokeStyle = s.dark;
  g.stroke();
}

function drawTip(g: Ctx, s: Skin) {
  g.beginPath();
  g.moveTo(50, -46);
  g.quadraticCurveTo(0, -40, -86, 0);
  g.quadraticCurveTo(0, 40, 50, 46);
  g.closePath();
  g.fillStyle = across(g, s, 48);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = s.dark;
  g.stroke();
}

function drawHead(g: Ctx, s: Skin, open: boolean) {
  // Rogi albo płetwy za oczami.
  g.lineWidth = 4;
  g.strokeStyle = s.dark;
  g.fillStyle = s.accent;
  for (const m of [-1, 1]) {
    poly(g, s.spikes === 'none' ? [[-6, m * 40], [-52, m * 62], [-44, m * 34]] : [[4, m * 42], [-82, m * 82], [-46, m * 32]]);
    g.fill();
    g.stroke();
  }
  if (open) {
    g.fillStyle = '#5a0b1e';
    g.beginPath();
    g.ellipse(46, 0, 36, 40, 0, 0, 7);
    g.fill();
    g.fillStyle = '#ff6f86';
    g.beginPath();
    g.ellipse(48, 0, 24, 14, 0, 0, 7);
    g.fill();
  }
  g.beginPath();
  if (open) {
    g.moveTo(-58, -30);
    g.quadraticCurveTo(-30, -62, 20, -54);
    g.quadraticCurveTo(66, -52, 88, -28);
    g.quadraticCurveTo(56, -26, 38, 0);
    g.quadraticCurveTo(56, 26, 88, 28);
    g.quadraticCurveTo(66, 52, 20, 54);
    g.quadraticCurveTo(-30, 62, -58, 30);
  } else {
    g.moveTo(-58, -30);
    g.quadraticCurveTo(-30, -62, 18, -52);
    g.quadraticCurveTo(76, -38, 84, 0);
    g.quadraticCurveTo(76, 38, 18, 52);
    g.quadraticCurveTo(-30, 62, -58, 30);
  }
  g.closePath();
  g.fillStyle = across(g, s, 58);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = s.dark;
  g.stroke();
  if (open) {
    g.fillStyle = '#fff';
    for (const m of [-1, 1])
      for (const [x, y] of [[74, 27], [60, 23], [49, 15]]) {
        poly(g, [[x - 6, m * (y + 1)], [x + 6, m * (y + 2)], [x, m * (y - 12)]]);
        g.fill();
      }
  } else {
    g.fillStyle = s.dark;
    for (const m of [-1, 1]) {
      g.beginPath();
      g.ellipse(68, m * 11, 5, 3.5, m * 0.5, 0, 7);
      g.fill();
    }
  }
  g.fillStyle = s.accent;
  g.globalAlpha = 0.8;
  poly(g, [[8, 0], [-18, -13], [-44, 0], [-18, 13]]);
  g.fill();
  g.globalAlpha = 1;
  for (const m of [-1, 1]) {
    g.save();
    g.translate(22, m * 33);
    g.rotate(m * 0.35);
    g.fillStyle = s.eye;
    g.strokeStyle = s.dark;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(0, 0, 16, 12, 0, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = '#120a1c';
    g.beginPath();
    g.ellipse(4, 0, 4, 10, 0, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(7, -4, 2.6, 0, 7);
    g.fill();
    g.restore();
  }
}

function radial(g: Ctx, r: number, stops: [number, string][]) {
  const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [o, c] of stops) f.addColorStop(o, c);
  g.fillStyle = f;
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
}

function badge(g: Ctx, a: string, b: string) {
  g.beginPath();
  g.arc(0, 0, 80, 0, 7);
  const f = g.createLinearGradient(0, -80, 0, 80);
  f.addColorStop(0, a);
  f.addColorStop(1, b);
  g.fillStyle = f;
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = '#fff';
  g.stroke();
}

function star(g: Ctx, n: number, r1: number, r2: number) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
}

const MISC: Record<MiscName, (g: Ctx) => void> = {
  glow: (g) => radial(g, 94, [[0, 'rgba(255,255,255,.9)'], [0.4, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]),
  dot: (g) => radial(g, 60, [[0, '#fff'], [0.7, '#fff'], [1, 'rgba(255,255,255,0)']]),
  shadow: (g) => radial(g, 80, [[0, 'rgba(0,0,0,.6)'], [0.6, 'rgba(0,0,0,.45)'], [1, 'rgba(0,0,0,0)']]),
  food: (g) => {
    radial(g, 92, [[0, 'rgba(120,255,240,.55)'], [0.5, 'rgba(60,190,255,.2)'], [1, 'rgba(60,190,255,0)']]);
    star(g, 4, 62, 20);
    g.fillStyle = '#6ff7ff';
    g.fill();
    star(g, 4, 38, 13);
    g.fillStyle = '#fff';
    g.fill();
  },
  orb: (g) => {
    const f = g.createRadialGradient(-22, -26, 6, 0, 0, 82);
    f.addColorStop(0, '#fff');
    f.addColorStop(0.35, '#e8e8e8');
    f.addColorStop(1, '#8a8a8a');
    g.fillStyle = f;
    g.beginPath();
    g.arc(0, 0, 78, 0, 7);
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#4a4a4a';
    g.stroke();
  },
  ring: (g) => {
    g.lineWidth = 9;
    g.strokeStyle = '#fff';
    g.beginPath();
    g.arc(0, 0, 84, 0, 7);
    g.stroke();
    radial(g, 82, [[0, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,.05)'], [1, 'rgba(255,255,255,.35)']]);
  },
  ice: (g) => {
    radial(g, 94, [[0, 'rgba(120,210,255,.8)'], [1, 'rgba(80,160,255,0)']]);
    g.strokeStyle = '#eafaff';
    g.lineWidth = 10;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(62, 0);
      g.moveTo(38, 0);
      g.lineTo(52, -16);
      g.moveTo(38, 0);
      g.lineTo(52, 16);
      g.stroke();
      g.restore();
    }
  },
  fire: (g) => {
    radial(g, 94, [[0, 'rgba(255,190,60,.9)'], [0.5, 'rgba(255,90,20,.5)'], [1, 'rgba(255,40,0,0)']]);
    g.fillStyle = '#ff7a1a';
    g.beginPath();
    g.moveTo(0, -72);
    g.bezierCurveTo(20, -34, 56, -14, 46, 26);
    g.bezierCurveTo(38, 66, -38, 66, -46, 26);
    g.bezierCurveTo(-52, 0, -26, -8, -22, -36);
    g.bezierCurveTo(-10, -30, -4, -44, 0, -72);
    g.fill();
    g.fillStyle = '#ffe27a';
    g.beginPath();
    g.moveTo(4, -20);
    g.bezierCurveTo(10, 4, 28, 10, 22, 32);
    g.bezierCurveTo(16, 54, -20, 54, -22, 30);
    g.bezierCurveTo(-22, 12, -2, 8, 4, -20);
    g.fill();
  },
  crown: (g) => {
    poly(g, [[-70, 44], [-78, -36], [-36, 0], [0, -62], [36, 0], [78, -36], [70, 44]]);
    g.fillStyle = '#ffd23c';
    g.fill();
    g.lineWidth = 9;
    g.lineJoin = 'round';
    g.strokeStyle = '#8a5200';
    g.stroke();
    g.fillStyle = '#ff5b7a';
    g.beginPath();
    g.arc(0, 14, 11, 0, 7);
    g.fill();
  },
  ghost: (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, -16, 50, Math.PI, 0);
    g.lineTo(50, 60);
    g.quadraticCurveTo(34, 40, 18, 60);
    g.quadraticCurveTo(0, 40, -18, 60);
    g.quadraticCurveTo(-34, 40, -50, 60);
    g.closePath();
    g.fill();
    g.strokeStyle = '#2a2140';
    g.lineWidth = 8;
    g.lineCap = 'round';
    for (const x of [-20, 20]) {
      g.beginPath();
      g.moveTo(x - 8, -24);
      g.lineTo(x + 8, -8);
      g.moveTo(x + 8, -24);
      g.lineTo(x - 8, -8);
      g.stroke();
    }
  },
  magnet: (g) => {
    badge(g, '#6d7bff', '#3a2fb8');
    g.lineWidth = 25;
    g.strokeStyle = '#ff4f5e';
    g.beginPath();
    g.moveTo(-28, -34);
    g.lineTo(-28, 6);
    g.arc(0, 6, 28, Math.PI, 0, true);
    g.lineTo(28, -34);
    g.stroke();
    g.fillStyle = '#fff';
    g.fillRect(-41, -48, 26, 18);
    g.fillRect(15, -48, 26, 18);
  },
  speed: (g) => {
    badge(g, '#b8f04a', '#3a9d1f');
    g.fillStyle = '#fff';
    poly(g, [[14, -58], [-36, 10], [-4, 10], [-14, 58], [36, -12], [4, -12]]);
    g.fill();
  },
  shield: (g) => {
    badge(g, '#5fe0ff', '#1670c9');
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -52);
    g.quadraticCurveTo(24, -36, 44, -36);
    g.quadraticCurveTo(48, 28, 0, 54);
    g.quadraticCurveTo(-48, 28, -44, -36);
    g.quadraticCurveTo(-24, -36, 0, -52);
    g.fill();
  },
  level: (g) => {
    badge(g, '#ffb35c', '#e04a2f');
    g.fillStyle = '#fff';
    for (const y of [-6, 32]) {
      poly(g, [[0, y - 42], [42, y], [42, y + 16], [0, y - 22], [-42, y + 16], [-42, y]]);
      g.fill();
    }
  },
  skull: (g) => {
    radial(g, 94, [[0, 'rgba(255,120,40,1)'], [0.6, 'rgba(255,60,30,.7)'], [1, 'rgba(255,30,0,0)']]);
    g.scale(0.72, 0.72);
    g.rotate(-Math.PI / 2);
    drawHead(g, BOSS, false);
  },
};

export function makeTextures(): Textures {
  const classic = [...CLASSIC, BOSS];
  const names = Object.keys(MISC) as MiscName[];
  const cols = 12;
  const parts = CREATURES.reduce((n, c) => n + 4 + (c.alt ? 1 : 0) + (c.neck ? 1 : 0), 0);
  const rows = Math.ceil((classic.length * 4 + parts + names.length) / cols);
  const [atlas, g] = canvas(cols * CELL, rows * CELL);
  const source = Texture.from(atlas).source;
  source.autoGenerateMipmaps = true;

  let i = 0;
  const cell = (draw: (g: Ctx) => void): [Texture, () => string] => {
    const x = (i % cols) * CELL;
    const y = Math.floor(i / cols) * CELL;
    i++;
    g.save();
    g.beginPath();
    g.rect(x + 1, y + 1, CELL - 2, CELL - 2);
    g.clip();
    g.translate(x + C, y + C);
    draw(g);
    g.restore();
    return [
      new Texture({ source, frame: new Rectangle(x, y, CELL, CELL) }),
      () => {
        const [c, cg] = canvas(96, 96);
        cg.drawImage(atlas, x, y, CELL, CELL, 0, 0, 96, 96);
        return c.toDataURL();
      },
    ];
  };

  const headIcon: string[] = [];
  const withIcon = (draw: (g: Ctx) => void) => {
    const [t, icon] = cell(draw);
    headIcon.push(icon());
    return t;
  };
  const make = (s: Skin): SkinTextures => ({
    body: cell((c) => drawBody(c, s))[0],
    tip: cell((c) => drawTip(c, s))[0],
    tipScale: 1,
    head: withIcon((c) => drawHead(c, s, false)),
    open: cell((c) => drawHead(c, s, true))[0],
    alt: null,
    altEvery: 0,
    neck: null,
    neckScale: 1,
  });
  const skins = CLASSIC.map(make);
  for (const s of CREATURES)
    skins.push({
      body: cell((c) => s.body(c))[0],
      tip: cell((c) => s.tail(c))[0],
      tipScale: s.tailScale ?? 1,
      head: withIcon((c) => s.head(c, false)),
      open: cell((c) => s.head(c, true))[0],
      alt: s.alt ? cell((c) => s.alt!(c))[0] : null,
      altEvery: s.altEvery ?? 0,
      neck: s.neck ? cell((c) => s.neck!(c))[0] : null,
      neckScale: s.neckScale ?? 1,
    });
  const boss = make(BOSS);
  headIcon.pop();
  const misc = {} as Record<MiscName, Texture>;
  const icon = {} as Record<MiscName, string>;
  for (const n of names) {
    const [t, url] = cell(MISC[n]);
    misc[n] = t;
    icon[n] = url();
  }
  source.update();

  const [fc, fg] = canvas(256, 256);
  fg.fillStyle = '#171a2b';
  fg.fillRect(0, 0, 256, 256);
  for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192]]) {
    fg.fillStyle = 'rgba(130,150,220,.16)';
    fg.beginPath();
    fg.arc(x, y, 7, 0, 7);
    fg.fill();
  }
  fg.strokeStyle = 'rgba(130,150,220,.045)';
  fg.lineWidth = 2;
  fg.strokeRect(0, 0, 256, 256);
  const floor = Texture.from(fc);
  floor.source.autoGenerateMipmaps = true;

  const preview = (skin: number, width: number, height: number) => {
    const [c, p] = canvas(width, height);
    const r = height * 0.135;
    const n = Math.floor((width - r * 5) / (r * 0.76));
    const at = (k: number): [number, number] => [width - r * 2.3 - k * r * 0.76, height * 0.395 + Math.sin(k * 0.42 + 0.3) * height * 0.13];
    paintSnake(skins[skin], n, at, r, (t, x, y, sx, sy, rot) => {
      const f = t.frame;
      p.save();
      p.translate(x, y);
      p.rotate(rot);
      p.scale(sx, sy);
      p.drawImage(atlas, f.x, f.y, CELL, CELL, -C, -C, CELL, CELL);
      p.restore();
    });
    return c.toDataURL();
  };

  return { skins, boss, misc, icon, headIcon, preview, floor };
}

/** Wspólna kolejność i proporcje części węża dla gry i podglądu; `at(0)` to głowa. */
export function paintSnake(
  skin: SkinTextures,
  n: number,
  at: (i: number) => [number, number],
  r: number,
  draw: (t: Texture, x: number, y: number, sx: number, sy: number, rot: number, i: number) => void,
  headAngle?: number,
  open = false,
) {
  const scale = r / U;
  for (let i = n - 1; i >= 1; i--) {
    const [x, y] = at(i);
    const [px, py] = at(i - 1);
    const rot = Math.atan2(py - y, px - x);
    const taper = Math.min(1, 0.32 + ((n - 1 - i) / (n * 0.35)) * 0.68);
    if (i === n - 1) {
      const k = scale * taper * skin.tipScale;
      draw(skin.tip, x, y, Math.max(k, scale * 0.7), k, rot, i);
      continue;
    }
    if (i === 2 && skin.neck) draw(skin.neck, x, y, scale * skin.neckScale, scale * skin.neckScale, rot, i);
    const t = skin.alt && i % skin.altEvery === 0 ? skin.alt : skin.body;
    draw(t, x, y, scale * Math.max(taper, 0.7), scale * taper, rot, i);
  }
  const [hx, hy] = at(0);
  const [nx, ny] = at(1);
  draw(open ? skin.open : skin.head, hx, hy, scale * 1.22, scale * 1.22, headAngle ?? Math.atan2(hy - ny, hx - nx), 0);
}
