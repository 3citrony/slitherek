/**
 * Gatunki węży z własną głową, tułowiem i ogonem.
 * Każda część jest malowana wokół (0,0), przodem w stronę +x; połowa szerokości ciała to 56.
 * Rysunek musi zmieścić się w kwadracie o boku 190.
 */
type Ctx = CanvasRenderingContext2D;
type Curve = [cx: number, cy: number, x: number, y: number];

export interface Creature {
  name: string;
  /** Kolor szczątków i iskier. */
  base: string;
  head(g: Ctx, open: boolean): void;
  body(g: Ctx): void;
  /** Co który segment ma inny wygląd (płetwa, lampka, drugi kolor). */
  alt?(g: Ctx): void;
  altEvery?: number;
  /** Ozdoba za głową: skrzydła, kaptur, łapki. */
  neck?(g: Ctx): void;
  neckScale?: number;
  tail(g: Ctx): void;
  tailScale?: number;
}

const TAU = Math.PI * 2;

// --- narzędzia -----------------------------------------------------------------

function paint(g: Ctx, fill: string | CanvasGradient, stroke?: string, width = 5) {
  g.fillStyle = fill;
  g.fill();
  if (!stroke) return;
  g.lineJoin = 'round';
  g.lineWidth = width;
  g.strokeStyle = stroke;
  g.stroke();
}

function poly(g: Ctx, pts: number[][]) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

function oval(g: Ctx, x: number, y: number, rx: number, ry = rx, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
}

/** Kształt symetryczny względem osi węża, opisany jedną połową. */
function sym(g: Ctx, sx: number, sy: number, half: Curve[]) {
  g.beginPath();
  g.moveTo(sx, sy);
  for (const c of half) g.quadraticCurveTo(...c);
  const end = half[half.length - 1];
  g.lineTo(end[2], -end[3]);
  for (let i = half.length - 1; i >= 0; i--) {
    const [px, py] = i ? [half[i - 1][2], half[i - 1][3]] : [sx, sy];
    g.quadraticCurveTo(half[i][0], -half[i][1], px, -py);
  }
  g.closePath();
}

/** Rysuje to samo po obu stronach osi. */
function both(g: Ctx, draw: () => void) {
  for (const m of [1, -1]) {
    g.save();
    g.scale(1, m);
    draw();
    g.restore();
  }
}

/** Zaokrąglenie: ciemne boki, jasny grzbiet. */
function round(g: Ctx, half: number, dark: string, base: string, light: string) {
  const f = g.createLinearGradient(0, -half, 0, half);
  f.addColorStop(0, dark);
  f.addColorStop(0.24, base);
  f.addColorStop(0.45, light);
  f.addColorStop(0.64, base);
  f.addColorStop(1, dark);
  return f;
}

function ball(g: Ctx, r: number, dark: string, base: string, light: string) {
  const f = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  f.addColorStop(0, light);
  f.addColorStop(0.45, base);
  f.addColorStop(1, dark);
  return f;
}

/** Cień z tyłu płytki, żeby segmenty nakładały się jak łuski. */
function lap(g: Ctx, len = 58) {
  const f = g.createLinearGradient(-len, 0, len, 0);
  f.addColorStop(0, 'rgba(0,0,0,.42)');
  f.addColorStop(0.5, 'rgba(0,0,0,0)');
  f.addColorStop(1, 'rgba(255,255,255,.16)');
  g.fillStyle = f;
  g.fillRect(-95, -95, 190, 190);
}

function inside(g: Ctx, draw: () => void) {
  g.save();
  g.clip();
  draw();
  g.restore();
}

function eyes(g: Ctx, x: number, y: number, rx: number, ry: number, rot: number, color: string, ink: string, pupil: 'slit' | 'round') {
  both(g, () => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    oval(g, 0, 0, rx, ry);
    paint(g, color, ink, 4);
    if (pupil === 'slit') oval(g, rx * 0.2, 0, rx * 0.26, ry * 0.85);
    else oval(g, rx * 0.25, 0, rx * 0.55, ry * 0.55);
    paint(g, '#120a1c');
    oval(g, rx * 0.45, -ry * 0.3, rx * 0.2);
    paint(g, '#fff');
    g.restore();
  });
}

/** Otwarta paszcza; zęby tylko na bokach szczęk. */
function maw(g: Ctx, x: number, rx: number, ry: number, ink: string, tooth = 12, count = 5) {
  oval(g, x, 0, rx, ry);
  paint(g, '#5d0a20', ink, 5);
  oval(g, x + rx * 0.1, 0, rx * 0.62, ry * 0.36);
  paint(g, '#ff6f86');
  if (!tooth) return;
  both(g, () => {
    for (let i = 0; i < count; i++) {
      const a = 0.5 + (i / (count - 1)) * 1.45;
      const px = x + Math.cos(a) * rx;
      const py = Math.sin(a) * ry;
      const nx = -Math.cos(a);
      const ny = -Math.sin(a);
      poly(g, [[px - ny * 6, py + nx * 6], [px + ny * 6, py - nx * 6], [px + nx * tooth, py + ny * tooth]]);
      paint(g, '#fff');
    }
  });
}

const nostrils = (g: Ctx, x: number, y: number, ink: string) =>
  both(g, () => {
    oval(g, x, y, 5, 3.4, 0.5);
    paint(g, ink);
  });

const plainTail = (dark: string, base: string, light: string) => (g: Ctx) => {
  sym(g, 50, 46, [[0, 42, -88, 0]]);
  paint(g, round(g, 48, dark, base, light), dark);
};

// --- gatunki ---------------------------------------------------------------------

const EMBER = { d: '#2c0716', b: '#96193f', l: '#e65a7c', ink: '#1d0510', plate: '#2f2140', o: '#ff8c1a', y: '#ffe04a' };
const ember: Creature = {
  name: 'Smok żaru', base: EMBER.b,
  body(g) {
    oval(g, 0, 0, 56, 54);
    paint(g, round(g, 54, EMBER.d, EMBER.b, EMBER.l), EMBER.ink);
    both(g, () => {
      g.beginPath();
      g.moveTo(40, 12);
      g.quadraticCurveTo(44, 36, 28, 48);
      g.lineTo(-50, 62);
      g.quadraticCurveTo(-38, 38, -46, 10);
      g.closePath();
      paint(g, EMBER.plate, EMBER.ink, 4);
      inside(g, () => {
        // Pasy biegną wzdłuż ciała, jak pancerz.
        g.lineWidth = 7;
        for (const [y, c] of [[21, EMBER.o], [34, EMBER.y], [47, EMBER.o]] as const) {
          g.strokeStyle = c;
          g.beginPath();
          g.moveTo(44, y - 3);
          g.lineTo(-52, y + 6);
          g.stroke();
        }
      });
    });
  },
  neck(g) {
    both(g, () => {
      g.beginPath();
      g.moveTo(24, 22);
      g.quadraticCurveTo(26, 66, -4, 92);
      g.quadraticCurveTo(-14, 78, -28, 88);
      g.quadraticCurveTo(-32, 72, -50, 74);
      g.quadraticCurveTo(-44, 44, -26, 20);
      g.closePath();
      paint(g, EMBER.plate, EMBER.ink, 4);
      inside(g, () => {
        g.lineWidth = 7;
        [[-2, 90, EMBER.o], [-14, 86, EMBER.y], [-29, 84, EMBER.o], [-46, 72, EMBER.y]].forEach(([x, y, c]) => {
          g.strokeStyle = c as string;
          g.beginPath();
          g.moveTo(0, 14);
          g.lineTo(x as number, y as number);
          g.stroke();
        });
      });
    });
  },
  neckScale: 1.9,
  tail(g) {
    sym(g, 60, 30, [[0, 24, -30, 12], [-26, 60, -10, 62], [-54, 40, -88, 0]]);
    paint(g, round(g, 60, EMBER.d, EMBER.b, EMBER.o), EMBER.ink);
  },
  tailScale: 1.7,
  head(g, open) {
    both(g, () => {
      // Długie uszy odrzucone do tyłu.
      g.beginPath();
      g.moveTo(8, 34);
      g.quadraticCurveTo(-40, 92, -92, 84);
      g.quadraticCurveTo(-62, 58, -44, 24);
      g.closePath();
      paint(g, EMBER.plate, EMBER.ink, 4);
      g.beginPath();
      g.moveTo(-10, 40);
      g.quadraticCurveTo(-44, 74, -78, 77);
      g.quadraticCurveTo(-54, 54, -36, 32);
      g.closePath();
      paint(g, EMBER.o);
    });
    sym(g, -56, 26, [[-34, 58, 6, 52], [34, 46, 52, 30], [72, 30, 86, 16], [92, 8, 92, 0]]);
    paint(g, round(g, 56, EMBER.d, EMBER.b, EMBER.l), EMBER.ink);
    if (open) maw(g, 58, 32, 30, EMBER.ink, 13, 6);
    else nostrils(g, 80, 9, EMBER.ink);
    both(g, () => {
      g.beginPath();
      g.moveTo(40, 26);
      g.quadraticCurveTo(12, 20, -14, 40);
      g.lineTo(-6, 50);
      g.quadraticCurveTo(16, 38, 40, 26);
      paint(g, EMBER.d);
    });
    eyes(g, 14, 34, 13, 8, 0.45, EMBER.y, EMBER.ink, 'slit');
    poly(g, [[18, 0], [-4, 15], [-32, 0], [-4, -15]]);
    paint(g, '#ff9d6b', EMBER.ink, 4);
    poly(g, [[10, 0], [-6, 8], [-24, 0]]);
    paint(g, '#ffd0a8');
  },
};

const LIZ = { d: '#0c4a30', b: '#1f9d5f', l: '#6fe39c', ink: '#072a1c', s: '#ff9f4d', sl: '#ffd29a' };
function moss(g: Ctx, seed: number) {
  g.fillStyle = 'rgba(8,70,42,.55)';
  for (let i = 0; i < 9; i++) {
    const x = ((i * 47 + seed) % 110) - 55;
    const y = ((i * 71 + seed * 3) % 104) - 52;
    poly(g, [[x - 13, y - 3], [x - 2, y - 11], [x + 12, y - 5], [x + 9, y + 8], [x - 7, y + 9]]);
    g.fill();
  }
}
const lizard: Creature = {
  name: 'Jaszczur', base: LIZ.b,
  body(g) {
    oval(g, 0, 0, 58, 55);
    paint(g, round(g, 55, LIZ.d, LIZ.b, LIZ.l), LIZ.ink);
    inside(g, () => {
      moss(g, 11);
      lap(g);
    });
    both(g, () => {
      // Dwa rzędy kolców na grzbiecie i jeden na boku.
      poly(g, [[26, 17], [-46, 36], [-14, 13]]);
      paint(g, LIZ.s, LIZ.ink, 3.5);
      poly(g, [[18, 18], [-30, 29], [-12, 17]]);
      paint(g, LIZ.sl);
      poly(g, [[12, 48], [-40, 74], [-22, 44]]);
      paint(g, LIZ.s, LIZ.ink, 3.5);
    });
  },
  tail(g) {
    both(g, () => {
      for (const x of [26, -8, -40]) {
        poly(g, [[x + 14, 28 + x * 0.28], [x - 28, 56 + x * 0.3], [x - 14, 20 + x * 0.28]]);
        paint(g, LIZ.s, LIZ.ink, 3.5);
      }
    });
    plainTail(LIZ.d, LIZ.b, LIZ.l)(g);
  },
  tailScale: 1.3,
  head(g, open) {
    both(g, () => {
      // Pazurzaste kolce przy policzkach.
      for (const [x, y, tx, ty] of [[-2, 50, -58, 90], [-26, 44, -86, 70], [-44, 26, -94, 40]]) {
        g.beginPath();
        g.moveTo(x + 14, y);
        g.quadraticCurveTo(x - 20, ty + 4, tx, ty);
        g.quadraticCurveTo(x - 30, y + 6, x - 12, y - 12);
        g.closePath();
        paint(g, LIZ.s, LIZ.ink, 4);
      }
    });
    poly(g, [[-54, -26], [-26, -56], [14, -56], [46, -38], [80, -32], [90, -12], [90, 12], [80, 32], [46, 38], [14, 56], [-26, 56], [-54, 26]]);
    paint(g, round(g, 58, LIZ.d, LIZ.b, LIZ.l), LIZ.ink);
    inside(g, () => moss(g, 29));
    if (open) maw(g, 58, 32, 30, LIZ.ink, 14, 6);
    else {
      nostrils(g, 80, 14, LIZ.ink);
      both(g, () => {
        for (const x of [52, 66]) {
          poly(g, [[x, 35], [x + 11, 33], [x + 6, 45]]);
          paint(g, '#fff', LIZ.ink, 2);
        }
      });
    }
    both(g, () => {
      poly(g, [[34, 18], [30, 42], [-14, 46], [-24, 26]]);
      paint(g, '#157a48', LIZ.ink, 4);
    });
    eyes(g, 12, 34, 14, 9, 0.12, '#ffe04a', LIZ.ink, 'slit');
    both(g, () => {
      poly(g, [[-4, 8], [-52, 20], [-30, 3]]);
      paint(g, LIZ.s, LIZ.ink, 3);
    });
  },
};

const SH = { d: '#2b3846', b: '#586b7f', l: '#8ea3b8', ink: '#141c26', w: '#dfe8f0' };
function sharkBody(g: Ctx) {
  oval(g, 0, 0, 60, 54);
  const f = g.createLinearGradient(0, -54, 0, 54);
  [[0, SH.w], [0.1, SH.w], [0.17, SH.d], [0.45, SH.l], [0.7, SH.b], [0.83, SH.d], [0.9, SH.w], [1, SH.w]].forEach(([o, c]) => f.addColorStop(o as number, c as string));
  paint(g, f, SH.ink, 4);
}
const shark: Creature = {
  name: 'Rekin', base: SH.b,
  body: sharkBody,
  alt(g) {
    sharkBody(g);
    // Płetwa grzbietowa z cieniem.
    sym(g, 22, 0, [[-20, 22, -88, 34], [-66, 10, -70, 0]]);
    paint(g, 'rgba(0,0,0,.35)');
    sym(g, 26, 0, [[-20, 15, -92, 17], [-72, 6, -74, 0]]);
    paint(g, SH.d, SH.ink, 4);
    poly(g, [[14, 0], [-70, 0], [-84, -11]]);
    paint(g, SH.l);
  },
  altEvery: 7,
  neck(g) {
    both(g, () => {
      g.beginPath();
      g.moveTo(34, 20);
      g.quadraticCurveTo(12, 70, -52, 92);
      g.quadraticCurveTo(-34, 58, -26, 20);
      g.closePath();
      paint(g, SH.b, SH.ink, 4);
      g.beginPath();
      g.moveTo(-30, 76);
      g.lineTo(-52, 92);
      g.quadraticCurveTo(-42, 72, -34, 52);
      paint(g, SH.d);
    });
  },
  neckScale: 1.9,
  tail(g) {
    sym(g, 80, 16, [[30, 14, 0, 10], [-30, 40, -86, 84], [-58, 34, -46, 0]]);
    paint(g, round(g, 84, SH.d, SH.b, SH.l), SH.ink);
  },
  tailScale: 2.6,
  head(g, open) {
    sym(g, -58, 40, [[-20, 58, 18, 46], [66, 32, 94, 0]]);
    const f = g.createLinearGradient(0, -54, 0, 54);
    [[0, SH.w], [0.14, SH.d], [0.45, SH.l], [0.7, SH.b], [0.86, SH.d], [1, SH.w]].forEach(([o, c]) => f.addColorStop(o as number, c as string));
    paint(g, f, SH.ink);
    if (open) maw(g, 48, 30, 26, SH.ink, 15, 7);
    else nostrils(g, 70, 10, SH.ink);
    both(g, () => {
      g.strokeStyle = SH.ink;
      g.lineWidth = 4;
      g.lineCap = 'round';
      for (const x of [-22, -34, -46]) {
        g.beginPath();
        g.moveTo(x, 24);
        g.quadraticCurveTo(x - 8, 36, x - 2, 47);
        g.stroke();
      }
    });
    both(g, () => {
      oval(g, 20, 37, 9, 7, -0.3);
      paint(g, '#0b0f15', SH.w, 3);
      oval(g, 23, 35, 2.4);
      paint(g, '#fff');
      g.beginPath();
      g.moveTo(34, 24);
      g.lineTo(8, 30);
      g.lineWidth = 5;
      g.strokeStyle = SH.ink;
      g.stroke();
    });
  },
};

const ICE = { d: '#5b86c4', b: '#a9d3f5', l: '#f4fcff', ink: '#274a7d', h: '#39b5ff' };
const facets = (g: Ctx, list: [string, number[][]][]) => {
  for (const [c, p] of list) {
    poly(g, p);
    paint(g, c, 'rgba(255,255,255,.55)', 1.5);
  }
};
const glacier: Creature = {
  name: 'Smok lodowy', base: ICE.b,
  body(g) {
    both(g, () => {
      poly(g, [[22, 38], [-6, 88], [-24, 40]]);
      paint(g, ICE.h, ICE.ink, 4);
      poly(g, [[14, 42], [-5, 80], [-6, 42]]);
      paint(g, '#c9efff');
    });
    poly(g, [[54, -22], [54, 22], [24, 54], [-26, 54], [-54, 24], [-54, -24], [-26, -54], [24, -54]]);
    paint(g, ICE.b, ICE.ink);
    inside(g, () => {
      facets(g, [
        [ICE.l, [[0, -12], [54, -22], [24, -54], [-26, -54]]],
        ['#cfe9ff', [[0, -12], [54, -22], [54, 22], [10, 16]]],
        ['#8fbfee', [[10, 16], [54, 22], [24, 54], [-26, 54]]],
        [ICE.d, [[-26, 54], [-54, 24], [-30, 10], [10, 16]]],
        ['#b9dcfa', [[-30, 10], [-54, 24], [-54, -24], [-26, -54], [0, -12], [10, 16]]],
      ]);
    });
    poly(g, [[34, 0], [-4, -13], [-44, 0], [-4, 13]]);
    paint(g, ICE.h, ICE.ink, 3);
    poly(g, [[34, 0], [-4, -13], [-44, 0]]);
    paint(g, '#d8f5ff');
  },
  tail(g) {
    for (const a of [0.55, -0.55, 0]) {
      g.save();
      g.rotate(a);
      poly(g, [[30, -14], [30, 14], [-40, 16], [-88, 0], [-40, -16]]);
      paint(g, a ? ICE.h : ICE.l, ICE.ink, 4);
      poly(g, [[30, 0], [-88, 0], [-40, 16], [30, 14]]);
      paint(g, 'rgba(60,120,200,.35)');
      g.restore();
    }
  },
  tailScale: 2,
  head(g, open) {
    both(g, () => {
      // Para długich rogów i krótsza przy szczęce.
      g.beginPath();
      g.moveTo(4, 30);
      g.quadraticCurveTo(-20, 88, -92, 72);
      g.quadraticCurveTo(-48, 62, -36, 22);
      g.closePath();
      paint(g, ICE.h, ICE.ink, 4);
      g.beginPath();
      g.moveTo(26, 44);
      g.quadraticCurveTo(12, 78, -30, 92);
      g.quadraticCurveTo(-6, 66, -2, 44);
      g.closePath();
      paint(g, '#c9efff', ICE.ink, 4);
    });
    poly(g, [[-56, -22], [-34, -48], [10, -54], [44, -40], [84, -20], [92, 0], [84, 20], [44, 40], [10, 54], [-34, 48], [-56, 22]]);
    paint(g, ICE.b, ICE.ink);
    inside(g, () => {
      facets(g, [
        [ICE.l, [[-10, 0], [44, -40], [10, -54], [-34, -48]]],
        ['#d9efff', [[-10, 0], [44, -40], [84, -20], [92, 0]]],
        ['#a0cdf5', [[-10, 0], [92, 0], [84, 20], [44, 40]]],
        ['#7fb0e6', [[-10, 0], [44, 40], [10, 54], [-34, 48]]],
        ['#c2e1fb', [[-10, 0], [-34, 48], [-56, 22], [-56, -22], [-34, -48]]],
      ]);
    });
    if (open) maw(g, 60, 28, 25, ICE.ink, 14, 6);
    else nostrils(g, 80, 8, ICE.ink);
    eyes(g, 20, 31, 14, 8, 0.4, '#1f7dff', ICE.ink, 'slit');
    poly(g, [[4, 0], [-22, 12], [-46, 0], [-22, -12]]);
    paint(g, ICE.h, ICE.ink, 3);
  },
};

const GOLD = { d: '#8a4300', b: '#f2a313', l: '#fff0a1', ink: '#5a2a00', f: '#ff5a1f' };
function flame(g: Ctx, x: number, y: number, tx: number, ty: number, w: number, c: string) {
  const a = Math.atan2(ty - y, tx - x) + Math.PI / 2;
  const ox = Math.cos(a) * w;
  const oy = Math.sin(a) * w;
  g.beginPath();
  g.moveTo(x + ox, y + oy);
  g.quadraticCurveTo((x + tx) / 2 + ox * 1.5, (y + ty) / 2 + oy * 1.5, tx, ty);
  g.quadraticCurveTo((x + tx) / 2 - ox * 0.4, (y + ty) / 2 - oy * 0.4, x - ox, y - oy);
  g.closePath();
  paint(g, c, GOLD.ink, 3.5);
}
const golden: Creature = {
  name: 'Złoty smok', base: GOLD.b,
  body(g) {
    both(g, () => flame(g, 0, 42, -52, 80, 15, GOLD.f));
    oval(g, 0, 0, 58, 53);
    paint(g, round(g, 53, GOLD.d, GOLD.b, GOLD.l), GOLD.ink);
    inside(g, () => {
      g.strokeStyle = 'rgba(138,67,0,.6)';
      g.lineWidth = 4;
      for (const y of [-40, -22, 22, 40])
        for (const x of [-26, 8]) {
          g.beginPath();
          g.arc(x + (Math.abs(y) > 30 ? 12 : 0), y, 14, -1.4, 1.4);
          g.stroke();
        }
      lap(g);
    });
    flame(g, 34, 0, -62, 0, 15, GOLD.f);
    flame(g, 22, 0, -34, 0, 7, '#ffd23c');
  },
  neck(g) {
    both(g, () => {
      for (const [tx, ty] of [[-30, 90], [-62, 72], [-84, 44], [-92, 14]]) flame(g, 4, ty * 0.4, tx, ty, 14, ty % 4 ? GOLD.f : '#ffb52e');
    });
  },
  neckScale: 1.5,
  tail(g) {
    for (const [tx, ty] of [[-60, 60], [-60, -60], [-84, 32], [-84, -32], [-92, 0]]) flame(g, 30, 0, tx, ty, 14, ty ? GOLD.f : '#ffd23c');
  },
  tailScale: 2.2,
  head(g, open) {
    both(g, () => {
      for (const [x, y, tx, ty] of [[4, 40, -44, 92], [-18, 40, -78, 74], [-36, 24, -94, 44]]) flame(g, x, y, tx, ty, 14, GOLD.f);
      // Długie wąsy.
      g.beginPath();
      g.moveTo(70, 22);
      g.bezierCurveTo(88, 60, 50, 70, 56, 92);
      g.lineWidth = 9;
      g.strokeStyle = GOLD.ink;
      g.lineCap = 'round';
      g.stroke();
      g.lineWidth = 4;
      g.strokeStyle = '#ffd23c';
      g.stroke();
    });
    sym(g, -54, 26, [[-30, 56, 6, 50], [40, 44, 50, 28], [84, 36, 90, 12], [92, 6, 92, 0]]);
    paint(g, round(g, 54, GOLD.d, GOLD.b, GOLD.l), GOLD.ink);
    if (open) maw(g, 62, 28, 27, GOLD.ink, 13, 6);
    else
      both(g, () => {
        oval(g, 78, 14, 11, 9);
        paint(g, '#ffd560', GOLD.ink, 3);
        oval(g, 82, 14, 4, 3);
        paint(g, GOLD.ink);
      });
    eyes(g, 18, 31, 14, 10, 0.3, '#ffffff', GOLD.ink, 'round');
    both(g, () => flame(g, 34, 20, -14, 46, 6, GOLD.f));
    flame(g, 26, 0, -50, 0, 12, GOLD.f);
  },
};

const WYV = { d: '#3b1070', b: '#8a3be0', l: '#d59cff', ink: '#220642', m: '#7df0c4', ml: '#d8fff0' };
const wyvern: Creature = {
  name: 'Wiwerna', base: WYV.b,
  body(g) {
    both(g, () => {
      g.beginPath();
      g.moveTo(24, 40);
      g.quadraticCurveTo(10, 78, -44, 90);
      g.quadraticCurveTo(-22, 64, -24, 40);
      g.closePath();
      paint(g, WYV.m, WYV.ink, 4);
    });
    oval(g, 0, 0, 58, 53);
    paint(g, round(g, 53, WYV.d, WYV.b, WYV.l), WYV.ink);
    inside(g, () => {
      g.fillStyle = 'rgba(45,8,90,.5)';
      for (const [x, y, r] of [[-20, -30, 9], [14, -34, 6], [-4, 32, 10], [26, 26, 6], [-34, 12, 6]]) {
        oval(g, x, y, r);
        g.fill();
      }
      lap(g);
    });
    both(g, () => {
      poly(g, [[30, 4], [-36, 18], [-20, 2]]);
      paint(g, WYV.m, WYV.ink, 3);
    });
  },
  tail(g) {
    // Maczuga z kolcami.
    sym(g, 88, 14, [[40, 14, 0, 12]]);
    paint(g, WYV.b, WYV.ink);
    for (let i = 0; i < 8; i++) {
      g.save();
      g.translate(-40, 0);
      g.rotate((i / 8) * TAU + 0.39);
      poly(g, [[24, -11], [50, 0], [24, 11]]);
      paint(g, WYV.m, WYV.ink, 4);
      g.restore();
    }
    oval(g, -40, 0, 31);
    g.save();
    g.translate(-40, 0);
    paint(g, ball(g, 31, WYV.d, WYV.b, WYV.l), WYV.ink);
    g.restore();
  },
  tailScale: 2.3,
  head(g, open) {
    // Kryza za głową.
    sym(g, 4, 50, [[6, 88, -24, 84], [-26, 72, -46, 76], [-46, 58, -70, 54], [-62, 38, -86, 28], [-70, 14, -78, 0]]);
    paint(g, WYV.m, WYV.ink);
    sym(g, 4, 40, [[0, 66, -24, 64], [-54, 50, -62, 0]]);
    paint(g, WYV.d);
    sym(g, -50, 22, [[-28, 52, 8, 48], [44, 42, 66, 24], [88, 18, 88, 0]]);
    paint(g, round(g, 52, WYV.d, WYV.b, WYV.l), WYV.ink);
    if (open) maw(g, 58, 29, 27, WYV.ink, 13, 6);
    both(g, () => {
      g.beginPath();
      g.moveTo(26, 30);
      g.quadraticCurveTo(40, 56, 78, 52);
      g.quadraticCurveTo(44, 72, 4, 42);
      g.closePath();
      paint(g, WYV.ml, WYV.ink, 4);
    });
    eyes(g, 14, 26, 13, 8, 0.4, '#ffe04a', WYV.ink, 'slit');
    if (!open) {
      poly(g, [[86, 0], [50, 10], [44, 0], [50, -10]]);
      paint(g, WYV.ml, WYV.ink, 4);
    }
  },
};

const EARTH = { d: '#0a2f7a', b: '#1f7be0', l: '#8fd6ff', ink: '#071c4a', g: '#43c759', gl: '#9be86a' };
const lands = [
  [[[-40, -30], [-10, -46], [10, -28], [-4, -8], [-26, -4]], [[14, 6], [40, 0], [46, 22], [22, 40], [8, 24]], [[-36, 22], [-18, 18], [-12, 40], [-30, 44]]],
  [[[-10, -50], [28, -44], [44, -20], [22, -8], [0, -22]], [[-48, -4], [-20, -10], [-6, 14], [-24, 36], [-46, 20]], [[16, 26], [36, 22], [30, 44], [12, 44]]],
];
function globe(g: Ctx, n: number, r = 55) {
  oval(g, 0, 0, r);
  paint(g, ball(g, r, EARTH.d, EARTH.b, EARTH.l), EARTH.ink);
  inside(g, () => {
    for (const p of lands[n]) {
      poly(g, p);
      paint(g, EARTH.g, EARTH.gl, 4);
    }
    g.lineCap = 'round';
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.beginPath();
    g.moveTo(-34, n ? 40 : -14);
    g.quadraticCurveTo(-8, n ? 30 : 4, 20, n ? 42 : -8);
    g.stroke();
    // Zacieniona, nocna strona kuli.
    const f = g.createRadialGradient(-18, -20, r * 0.5, 0, 0, r);
    f.addColorStop(0, 'rgba(0,10,50,0)');
    f.addColorStop(1, 'rgba(0,10,50,.6)');
    g.fillStyle = f;
    g.fillRect(-60, -60, 120, 120);
  });
}
const planet: Creature = {
  name: 'Planeta', base: EARTH.b,
  body: (g) => globe(g, 0),
  alt: (g) => globe(g, 1),
  altEvery: 2,
  tail(g) {
    // Księżyc na końcu ogona.
    oval(g, 0, 0, 46);
    paint(g, ball(g, 46, '#6d7488', '#c3c9d6', '#ffffff'), '#30364a');
    for (const [x, y, r] of [[-14, -10, 9], [14, 12, 11], [-10, 20, 6], [16, -16, 5]]) {
      oval(g, x, y, r);
      paint(g, 'rgba(80,88,112,.5)');
    }
  },
  tailScale: 1.7,
  head(g, open) {
    // Pierścień: cały pod kulą, a tylna połowa także na niej.
    const ring = (from: number, to: number) => {
      g.save();
      g.rotate(Math.PI / 2 + 0.18);
      g.lineCap = 'butt';
      for (const [w, c] of [[17, EARTH.ink], [10, '#ffcf6b'], [3, '#fff3c9']] as const) {
        g.beginPath();
        g.ellipse(0, 12, 84, 24, 0, from, to);
        g.lineWidth = w;
        g.strokeStyle = c;
        g.stroke();
      }
      g.restore();
    };
    ring(0, TAU);
    globe(g, 1, 58);
    ring(0, Math.PI);
    if (open) maw(g, 44, 22, 24, EARTH.ink, 0);
    eyes(g, 26, 25, 18, 16, 0, '#ffffff', EARTH.ink, 'round');
    if (!open) {
      g.beginPath();
      g.arc(42, 0, 13, -1, 1);
      g.lineWidth = 5;
      g.strokeStyle = EARTH.ink;
      g.stroke();
    }
  },
};

const COB = { d: '#3a2410', b: '#c98a3a', l: '#ffe3a6', ink: '#1f1206', k: '#33200f' };
const cobra: Creature = {
  name: 'Kobra', base: COB.b,
  body(g) {
    oval(g, 0, 0, 58, 48);
    paint(g, round(g, 48, COB.d, COB.b, COB.l), COB.ink);
    inside(g, () => {
      g.fillStyle = 'rgba(51,32,15,.35)';
      for (const y of [-32, -16, 0, 16, 32]) {
        poly(g, [[14, y], [0, y - 7], [-14, y], [0, y + 7]]);
        g.fill();
      }
      lap(g);
    });
  },
  alt(g) {
    oval(g, 0, 0, 58, 48);
    paint(g, round(g, 48, '#120a04', COB.k, '#7a5327'), COB.ink);
    inside(g, () => lap(g));
  },
  altEvery: 3,
  neck(g) {
    // Rozłożony kaptur ze wzorem oczu.
    sym(g, 84, 26, [[58, 78, 4, 88], [-46, 84, -90, 34]]);
    paint(g, round(g, 90, COB.d, COB.b, COB.l), COB.ink);
    both(g, () => {
      oval(g, -2, 46, 23, 19, 0.3);
      paint(g, COB.k);
      oval(g, -2, 46, 14, 11, 0.3);
      paint(g, COB.l);
      oval(g, 0, 46, 6);
      paint(g, COB.k);
      g.beginPath();
      g.moveTo(-64, 14);
      g.quadraticCurveTo(-44, 64, 4, 74);
      g.lineWidth = 5;
      g.strokeStyle = 'rgba(51,32,15,.6)';
      g.stroke();
    });
  },
  neckScale: 1.45,
  tail(g) {
    // Grzechotka.
    for (let i = 0; i < 4; i++) {
      const x = -58 + i * 30;
      const r = 17 + i * 5;
      oval(g, x, 0, 20, r);
      paint(g, round(g, r, COB.d, i % 2 ? COB.b : '#e8b566', COB.l), COB.ink, 4);
    }
  },
  tailScale: 1.7,
  head(g, open) {
    if (!open) {
      g.lineCap = 'round';
      g.lineWidth = 6;
      g.strokeStyle = '#e8304a';
      g.beginPath();
      g.moveTo(60, 0);
      g.lineTo(80, 0);
      g.lineTo(93, -9);
      g.moveTo(80, 0);
      g.lineTo(93, 9);
      g.stroke();
    }
    sym(g, -56, 22, [[-24, 50, 8, 42], [40, 36, 58, 18], [68, 10, 68, 0]]);
    paint(g, round(g, 46, COB.d, COB.b, COB.l), COB.ink);
    if (open) {
      maw(g, 48, 32, 28, COB.ink, 0);
      both(g, () => {
        poly(g, [[70, 10], [66, 22], [44, 12]]);
        paint(g, '#fff', COB.ink, 2);
      });
    } else nostrils(g, 58, 7, COB.ink);
    both(g, () => {
      g.beginPath();
      g.moveTo(44, 14);
      g.quadraticCurveTo(12, 14, -44, 26);
      g.lineWidth = 7;
      g.strokeStyle = COB.k;
      g.stroke();
    });
    eyes(g, 14, 29, 12, 8, 0.25, '#ff5638', COB.ink, 'slit');
  },
};

const AXO = { d: '#c9437e', b: '#ff9cc4', l: '#ffe6f1', ink: '#7a1f4a', g: '#e6326f' };
const axolotl: Creature = {
  name: 'Aksolotl', base: AXO.b,
  body(g) {
    oval(g, 0, 0, 58, 50);
    paint(g, round(g, 50, AXO.d, AXO.b, AXO.l), AXO.ink, 4);
    g.fillStyle = 'rgba(201,67,126,.55)';
    for (const [x, y, r] of [[-20, 28, 5], [6, 34, 4], [18, -28, 5], [-8, -34, 4]]) {
      oval(g, x, y, r);
      g.fill();
    }
    // Falbana wzdłuż grzbietu.
    sym(g, 56, 0, [[36, 14, 14, 4], [-8, 16, -28, 5], [-44, 10, -56, 0]]);
    paint(g, 'rgba(255,255,255,.75)', AXO.g, 3);
  },
  neck(g) {
    both(g, () => {
      g.beginPath();
      g.moveTo(10, 24);
      g.quadraticCurveTo(22, 52, 14, 66);
      g.lineWidth = 22;
      g.lineCap = 'round';
      g.strokeStyle = AXO.ink;
      g.stroke();
      g.lineWidth = 15;
      g.strokeStyle = AXO.b;
      g.stroke();
      for (const [x, y] of [[4, 80], [18, 84], [31, 77]]) {
        oval(g, x, y, 7);
        paint(g, AXO.b, AXO.ink, 3);
      }
      oval(g, 16, 68, 10);
      paint(g, AXO.b);
    });
  },
  neckScale: 1.4,
  tail(g) {
    sym(g, 80, 14, [[40, 52, -10, 46], [-60, 40, -92, 0]]);
    paint(g, 'rgba(255,190,218,.95)', AXO.ink, 4);
    sym(g, 80, 14, [[10, 14, -64, 0]]);
    paint(g, AXO.d);
  },
  tailScale: 2.1,
  head(g, open) {
    both(g, () => {
      // Trzy pierzaste skrzela z każdej strony.
      for (const [x, y, tx, ty] of [[-6, 46, -20, 90], [-24, 42, -60, 80], [-38, 30, -86, 54]]) {
        g.lineCap = 'round';
        for (const [w, c] of [[17, AXO.ink], [11, AXO.g]] as const) {
          g.lineWidth = w;
          g.strokeStyle = c;
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x - 4, (y + ty) / 2 + 6, tx, ty);
          g.stroke();
        }
        g.lineWidth = 4;
        g.strokeStyle = '#ff8fb5';
        for (const k of [0.45, 0.7, 0.95]) {
          const px = x + (tx - x) * k;
          const py = y + (ty - y) * k;
          g.beginPath();
          g.moveTo(px - 8, py - 8);
          g.lineTo(px, py);
          g.lineTo(px + 9, py - 1);
          g.stroke();
        }
      }
    });
    sym(g, -50, 24, [[-36, 60, 10, 60], [66, 58, 72, 0]]);
    paint(g, round(g, 60, AXO.d, AXO.b, AXO.l), AXO.ink);
    if (open) maw(g, 46, 24, 32, AXO.ink, 0);
    else {
      g.beginPath();
      g.moveTo(44, -30);
      g.quadraticCurveTo(68, 0, 44, 30);
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.strokeStyle = AXO.ink;
      g.stroke();
    }
    both(g, () => {
      oval(g, 24, 42, 9);
      paint(g, '#2a0b1c');
      oval(g, 27, 39, 3.2);
      paint(g, '#fff');
      oval(g, 8, 28, 9, 6);
      paint(g, 'rgba(255,90,140,.45)');
    });
  },
};

const BOT = { d: '#3b4557', b: '#8c9bb0', l: '#e9f0f8', ink: '#1a212e', o: '#ff9b21', c: '#3df2ff' };
function plate(g: Ctx) {
  g.beginPath();
  g.roundRect(-34, -30, 20, 60, 6);
  paint(g, '#232b3a', BOT.ink);
  g.beginPath();
  g.roundRect(-24, -52, 62, 104, 14);
  paint(g, round(g, 52, BOT.d, BOT.b, BOT.l), BOT.ink);
}
const robot: Creature = {
  name: 'Robot', base: BOT.b,
  body(g) {
    plate(g);
    both(g, () => {
      for (const x of [-12, 26]) {
        oval(g, x, 40, 5);
        paint(g, '#5a6880', BOT.ink, 2);
      }
    });
    g.beginPath();
    g.roundRect(-14, -15, 42, 30, 5);
    paint(g, BOT.o, BOT.ink, 3);
    inside(g, () => {
      for (const x of [-16, 2, 20]) {
        poly(g, [[x, 16], [x + 9, 16], [x + 23, -16], [x + 14, -16]]);
        paint(g, BOT.ink);
      }
    });
  },
  alt(g) {
    plate(g);
    oval(g, 7, 0, 23);
    paint(g, '#232b3a', BOT.ink, 4);
    oval(g, 7, 0, 15);
    paint(g, ball(g, 18, '#0a8fb0', BOT.c, '#ffffff'));
  },
  altEvery: 3,
  neck(g) {
    both(g, () => {
      g.beginPath();
      g.roundRect(-34, 44, 62, 34, 9);
      paint(g, round(g, 80, BOT.d, BOT.b, BOT.l), BOT.ink);
      g.beginPath();
      g.roundRect(-52, 50, 20, 22, 4);
      paint(g, BOT.o, BOT.ink, 4);
    });
  },
  neckScale: 1.4,
  tail(g) {
    // Wtyczka.
    g.beginPath();
    g.roundRect(-92, -26, 46, 11, 4);
    g.roundRect(-92, 15, 46, 11, 4);
    paint(g, '#ffd86b', BOT.ink, 4);
    g.beginPath();
    g.roundRect(-50, -40, 62, 80, 12);
    paint(g, BOT.o, BOT.ink);
    g.beginPath();
    g.roundRect(10, -15, 80, 30, 6);
    paint(g, '#232b3a', BOT.ink);
  },
  tailScale: 1.8,
  head(g, open) {
    both(g, () => {
      g.lineWidth = 6;
      g.strokeStyle = BOT.ink;
      g.beginPath();
      g.moveTo(-30, 44);
      g.lineTo(-60, 78);
      g.stroke();
      oval(g, -62, 80, 10);
      paint(g, open ? '#ff3b4e' : BOT.o, BOT.ink, 4);
      g.beginPath();
      g.roundRect(-20, 46, 34, 18, 6);
      paint(g, BOT.d, BOT.ink, 4);
    });
    if (open) {
      // Szczęki chwytaka.
      both(g, () => {
        poly(g, [[40, 50], [84, 44], [92, 26], [70, 30], [44, 22]]);
        paint(g, BOT.o, BOT.ink);
      });
      g.beginPath();
      g.roundRect(30, -28, 34, 56, 8);
      paint(g, '#5d0a20', BOT.ink);
    }
    g.beginPath();
    g.roundRect(-52, -52, open ? 92 : 128, 104, 22);
    paint(g, round(g, 52, BOT.d, BOT.b, BOT.l), BOT.ink);
    g.beginPath();
    g.roundRect(open ? -4 : 16, -40, 30, 80, 14);
    paint(g, '#121826', BOT.ink, 4);
    both(g, () => {
      g.beginPath();
      g.roundRect(open ? 3 : 23, 10, 16, 21, 6);
      paint(g, open ? '#ff5b6e' : BOT.c);
    });
    if (!open)
      for (const y of [-18, 0, 18]) {
        g.beginPath();
        g.roundRect(56, y - 4, 13, 8, 3);
        paint(g, BOT.ink);
      }
    g.beginPath();
    g.roundRect(-40, -14, 26, 28, 5);
    paint(g, BOT.o, BOT.ink, 3);
  },
};

const BONE = { d: '#8d7f6b', b: '#e5dac3', l: '#fffdf2', ink: '#2c2430', e: '#7dff5a' };
const skeleton: Creature = {
  name: 'Kościotrup', base: BONE.b,
  body(g) {
    both(g, () => {
      // Żebra: widać przez nie podłoże.
      g.beginPath();
      g.moveTo(4, 8);
      g.quadraticCurveTo(14, 48, -30, 62);
      g.lineCap = 'round';
      g.lineWidth = 17;
      g.strokeStyle = BONE.ink;
      g.stroke();
      g.lineWidth = 10;
      g.strokeStyle = BONE.b;
      g.stroke();
    });
    sym(g, 30, 9, [[20, 24, 4, 22], [-12, 24, -20, 10]]);
    paint(g, round(g, 24, BONE.d, BONE.b, BONE.l), BONE.ink, 4);
    poly(g, [[20, 0], [-4, 7], [-20, 0], [-4, -7]]);
    paint(g, BONE.d);
  },
  tail(g) {
    for (const [x, r] of [[56, 20], [22, 17], [-8, 14]]) {
      oval(g, x, 0, 17, r);
      paint(g, round(g, r, BONE.d, BONE.b, BONE.l), BONE.ink, 4);
    }
    sym(g, -20, 12, [[-50, 10, -90, 0]]);
    paint(g, BONE.b, BONE.ink, 4);
  },
  tailScale: 1.8,
  head(g, open) {
    sym(g, -54, 18, [[-50, 56, -8, 56], [26, 54, 34, 34], [56, 36, 78, 26], [88, 14, 86, 0]]);
    paint(g, round(g, 58, BONE.d, BONE.b, BONE.l), BONE.ink);
    if (open) maw(g, 62, 25, 24, BONE.ink, 14, 6);
    else {
      both(g, () => {
        for (const x of [48, 60, 72]) {
          g.beginPath();
          g.moveTo(x, 34);
          g.lineTo(x + 2, 19);
          g.lineWidth = 4;
          g.strokeStyle = BONE.ink;
          g.stroke();
        }
        oval(g, 58, 7, 8, 4, 0.3);
        paint(g, BONE.ink);
      });
    }
    both(g, () => {
      oval(g, 10, 30, 20, 15, 0.35);
      paint(g, BONE.ink);
      oval(g, 13, 29, 8);
      paint(g, BONE.e);
      oval(g, 14, 28, 3.5);
      paint(g, '#fff');
    });
    g.beginPath();
    g.moveTo(-48, 4);
    g.lineTo(-34, -8);
    g.lineTo(-24, 6);
    g.lineTo(-10, -4);
    g.lineWidth = 4;
    g.strokeStyle = BONE.d;
    g.stroke();
  },
};

const CAT = { ink: '#23400a', r: '#d92f2f' };
function bug(g: Ctx, d: string, b: string, l: string) {
  both(g, () => {
    oval(g, 0, 56, 11, 15);
    paint(g, '#7a3c1c', CAT.ink, 4);
  });
  oval(g, 0, 0, 52);
  paint(g, ball(g, 52, d, b, l), CAT.ink);
  both(g, () => {
    oval(g, -4, 24, 10);
    paint(g, 'rgba(255,255,255,.55)');
    oval(g, -4, 24, 5);
    paint(g, d);
  });
}
const caterpillar: Creature = {
  name: 'Gąsienica', base: '#8edb2c',
  body: (g) => bug(g, '#3c8210', '#8edb2c', '#e9ffb0'),
  alt: (g) => bug(g, '#b06a00', '#ffc928', '#fff6bd'),
  altEvery: 2,
  tail(g) {
    both(g, () => {
      g.beginPath();
      g.moveTo(-26, 12);
      g.quadraticCurveTo(-50, 14, -74, 36);
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.strokeStyle = CAT.ink;
      g.stroke();
    });
    oval(g, 0, 0, 46);
    paint(g, ball(g, 46, '#8e1414', CAT.r, '#ff9a85'), CAT.ink);
  },
  tailScale: 1.6,
  head(g, open) {
    both(g, () => {
      g.beginPath();
      g.moveTo(-10, 34);
      g.quadraticCurveTo(-24, 84, 18, 84);
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.strokeStyle = CAT.ink;
      g.stroke();
      oval(g, 22, 82, 10);
      paint(g, '#ffc928', CAT.ink, 4);
    });
    oval(g, 4, 0, 60, 58);
    paint(g, ball(g, 62, '#8e1414', CAT.r, '#ff9a85'), CAT.ink);
    if (open) maw(g, 46, 20, 24, CAT.ink, 0);
    else {
      g.beginPath();
      g.arc(38, 0, 17, -1, 1);
      g.lineWidth = 5;
      g.strokeStyle = CAT.ink;
      g.stroke();
    }
    eyes(g, 20, 26, 20, 18, 0, '#ffffff', CAT.ink, 'round');
  },
};

/** Kolejność jest zapisywana u graczy: nowe gatunki dodawaj na końcu. */
export const CREATURES: Creature[] = [ember, lizard, shark, glacier, golden, wyvern, planet, cobra, axolotl, robot, skeleton, caterpillar];
