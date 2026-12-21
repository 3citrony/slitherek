/** Wszystkie liczby gry w jednym miejscu. Jednostki: świat gry, sekundy, radiany. */
export const CFG = {
  arenaHalf: 3000,
  roundTime: 160,
  bots: 25,
  startLevel: 8,

  move: { base: 230, perRadius: 1.2, boost: 1.6, turnSmall: 5.2, turnBig: 2.6, turnBigRadius: 80 },
  body: { spacing: 0.8, trailStep: 8, regrowBase: 40, regrowRel: 0.06 },

  food: {
    count: 500, radius: 13,
    big: 13, // ile z nich to duże gwiazdki
    bigValue: 8, // ile zwykłych gwiazdek jest warta duża dla gracza
    bigValueBot: 3, // boty dostają mniej, inaczej na starcie uciekają graczowi
    bigRadius: 34,
    clustered: 0.12, // część zwykłych, która pojawia się w skupisku wokół dużej
    spread: 105, // promień skupiska
  },
  maxLevel: 9999,
  orb: { max: 480, life: 25, perKillMax: 28 },

  combat: {
    headTouch: 0.78, // część sumy promieni, przy której głowy się stykają
    bodyTouch: 0.8,
    killBonus: 0.04, // natychmiast dla zabójcy (część poziomu ofiary)
    killOrbs: 0.26, // w szczątkach
    cutLoss: 0.35, // poziomy tracone proporcjonalnie do odciętego ogona
    cutOrbs: 0.45,
    biteCooldown: 0.45,
    shieldInvuln: 1.5,
  },

  items: { count: 28, radius: 30, magnetTime: 15, speedTime: 10, shieldTime: 15, magnetRange: 330, magnetPull: 760 },
  levelBoost: { min: 20, rel: 0.1, max: 200 },

  offer: { first: 14, every: 24, duration: 6 },

  power: {
    at: 80, // sekundy do końca rundy
    countdown: 5,
    iceVolleys: 3,
    iceShots: 20,
    iceGap: 0.9,
    iceSpeed: 620,
    iceLife: 1.7,
    freeze: 3,
    fireShots: 24,
    fireGap: 0.12,
    fireSpeed: 900,
    fireLife: 1.4,
    fireLoss: 0.06,
  },

  revive: { countdown: 5, invuln: 3, speed: 10 },

  boss: {
    level: 4000,
    hp: 5,
    bonusTime: 30,
    orbitOffset: 330,
    orbitSpeed: 430,
    speed: 300,
    turn: 1.7,
    dashEvery: 6,
    dashTime: 1.1,
    dashMul: 1.55,
    hitInvuln: 2.2,
    vulnerableFrom: 0.4, // od tej części ciała w stronę ogona można go gryźć
  },

  /** Oczekiwany poziom lidera po t sekundach. */
  stageLevel: (t: number) => 8 + 3 * t + 0.13 * t * t,
  bot: { catchUp: 0.05, respawnDelay: 2.5, maxLevel: 3900, spawnAwayFromPlayer: 1000, maxHuntersOnPlayer: 2, playerGrace: 15 },

  upgrades: {
    startLevel: { step: 4, baseCost: 120 },
    speed: { step: 0.015, baseCost: 150 },
    items: { step: 0.06, baseCost: 150 },
    costGrowth: 1.45,
    max: 15,
  },
  coins: { perLevel: 0.2, perKill: 12, ranks: [500, 350, 250, 180, 140, 110, 90, 70, 50, 40], boss: 1000 },
};

/**
 * Jedzenie zyskuje wartość z czasem rundy, żeby mały wąż mógł nadrobić straty.
 * Od poziomu zależy słabo: wartość procentowa dawała wzrost wykładniczy.
 */
export const foodValue = (level: number, elapsed: number) => 1 + 0.02 * Math.sqrt(level) + 0.0012 * CFG.stageLevel(elapsed);
export const radiusFor = (level: number) => 11 + 2.1 * Math.pow(level, 0.42);
export const lengthFor = (level: number) => 100 + 45 * Math.sqrt(level);

export type UpgradeId = 'startLevel' | 'speed' | 'items';
export const upgradeCost = (id: UpgradeId, owned: number) =>
  Math.round((CFG.upgrades[id].baseCost * Math.pow(CFG.upgrades.costGrowth, owned)) / 10) * 10;
