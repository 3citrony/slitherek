import type { UpgradeId } from './sim/config';
import { CFG } from './sim/config';
import { SKIN_COUNT } from './sim/names';
import { LETTERS, type LetterProgress } from './sim/alphabet';

export interface Save {
  name: string;
  skin: number;
  coins: number;
  best: number;
  bossWins: number;
  muted: boolean;
  upgrades: Record<UpgradeId, number>;
  letters: LetterProgress;
  /** Bilet na jedną rundę areny, zdobywany w trybie literek. */
  ticket: boolean;
}

const KEY = 'slitherek.v1';
const fresh = (): Save => ({
  name: '', skin: 0, coins: 0, best: 0, bossWins: 0, muted: false,
  upgrades: { startLevel: 0, speed: 0, items: 0 },
  letters: { trip: 0, good: {}, miss: {} }, ticket: false,
});

const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Zapis może być uszkodzony albo niedostępny (tryb prywatny), wtedy gra rusza od zera. */
export function load(): Save {
  const s = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!d || typeof d !== 'object') return s;
    s.name = typeof d.name === 'string' ? d.name.slice(0, 14) : '';
    s.skin = int(d.skin, SKIN_COUNT - 1);
    s.coins = int(d.coins, 1e9);
    s.best = int(d.best, CFG.maxLevel);
    s.bossWins = int(d.bossWins, 1e6);
    s.muted = d.muted === true;
    for (const k of Object.keys(s.upgrades) as UpgradeId[]) s.upgrades[k] = int(d.upgrades?.[k], CFG.upgrades.max);
    s.ticket = d.ticket === true;
    s.letters.trip = int(d.letters?.trip, 1e6);
    s.letters.reviewed = d.letters?.reviewed === true;
    for (const { id } of LETTERS) {
      s.letters.good[id] = int(d.letters?.good?.[id], 1e6);
      s.letters.miss[id] = int(d.letters?.miss?.[id], 3);
    }
  } catch {
    /* zostaje świeży zapis */
  }
  return s;
}

export function store(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* brak miejsca lub tryb prywatny: gramy dalej bez zapisu */
  }
}
