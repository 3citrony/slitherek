/**
 * Raport balansu: komputer gra za gracza w wielu rundach.
 * Uruchomienie: npm run balance -- [pierwsze ziarno] [liczba rund] [poziom startowy]
 */
import { World } from '../src/sim/world';

const arg = (i: number, d: number) => Number(process.argv[i] ?? d);
const from = arg(2, 1);
const count = arg(3, 6);
const startLevel = arg(4, 8);
const DT = 1 / 40;

for (let seed = from; seed < from + count; seed++) {
  const w = new World({ seed, name: 'Auto', skin: 0, autopilot: true, startLevel, booster: 'speed' });
  const marks: string[] = [];
  let next = 30;
  const t0 = performance.now();
  while (w.phase !== 'over') {
    w.step(DT);
    if (w.offer && w.elapsed % 1 < DT) w.takeOffer();
    if (w.phase === 'dead') w.revive();
    w.events.length = 0;
    if (w.elapsed >= next) {
      marks.push(`${next}s:${Math.floor(w.player.level)}/${Math.floor(w.leader().level)}`);
      next += 30;
    }
  }
  const s = w.standings();
  const rank = s.findIndex((x) => x.isPlayer) + 1;
  const ms = (performance.now() - t0) / (w.elapsed / DT);
  console.log(
    `#${seed} ${w.endReason} po ${w.elapsed.toFixed(0)}s poziom ${Math.floor(w.player.level)} miejsce ${rank} zab. ${w.player.kills}` +
      ` boss ${w.bossHp} | ${marks.join(' ')} | mediana ${s[Math.floor(s.length / 2)].level} | ${ms.toFixed(2)} ms/krok`,
  );
}
