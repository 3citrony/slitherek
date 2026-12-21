import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-ext-500.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-ext-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/baloo-2/latin-ext-800.css';
import './ui/style.css';
import { CFG } from './sim/config';
import { World, type BoosterKind, type GameEvent } from './sim/world';
import { FONT, Renderer } from './render/renderer';
import { UI } from './ui/ui';
import { Input } from './input';
import { Guard } from './guard';
import { Sound } from './audio';
import { load, store } from './storage';

const $ = (id: string) => document.getElementById(id)!;
const save = load();
const sound = new Sound();
sound.muted = save.muted;
const renderer = new Renderer();
const seed = () => Math.floor(Math.random() * 2 ** 31);

let world: World;
let playing = false;
let paused = false;
let endIn = 0;
let lastTick = 0;

const persist = () => {
  sound.muted = save.muted;
  store(save);
};

async function boot() {
  // Etykiety na płótnie potrzebują gotowego kroju, zanim powstanie atlas liter.
  await Promise.all([document.fonts.load(`800 40px "${FONT}"`, 'Aż'), document.fonts.load(`700 16px "${FONT}"`, 'Aż')]).catch(() => {});
  await renderer.init($('game'));
  const ui = new UI(renderer, $('ui'));
  const input = new Input($('game'), $('stick'));
  const pause = () => {
    // Losowanie mocy i odrodzenie mają własne panele i odliczanie.
    if (!playing || paused || world.phase !== 'running') return;
    paused = true;
    input.release();
    const go = () => {
      paused = false;
      sound.click();
      ui.clear();
    };
    ui.pause({
      resume: () => {
        guard.enter();
        go();
      },
      quit: () => {
        go();
        world.finish('quit');
      },
    });
  };
  const guard = new Guard(pause);
  window.addEventListener('pointerdown', () => sound.unlock());
  window.addEventListener('keydown', (e) => {
    sound.unlock();
    if (e.code === 'KeyE' && playing) world.takeOffer();
  });

  const demo = () => {
    world = new World({ seed: seed(), name: 'Slitherek', skin: save.skin, autopilot: true, startLevel: 300 });
    renderer.names = false;
    renderer.reset(world);
  };

  const menu = () => {
    playing = false;
    demo();
    ui.menu(save, {
      play: () => {
        sound.click();
        guard.enter();
        prepare();
      },
      change: () => {
        world.player.skin = save.skin;
        persist();
      },
      click: () => sound.click(),
    });
  };

  const prepare = () => {
    ui.removeHud();
    ui.prepare({ start, back: menu, click: () => sound.click() });
  };

  const start = (booster: BoosterKind) => {
    guard.enter();
    paused = false;
    const up = save.upgrades;
    const u = CFG.upgrades;
    world = new World({
      seed: seed(),
      name: save.name || 'Ty',
      skin: save.skin,
      startLevel: CFG.startLevel + up.startLevel * u.startLevel.step,
      speedMul: 1 + up.speed * u.speed.step,
      itemMul: 1 + up.items * u.items.step,
      booster,
    });
    input.angle = null;
    endIn = 0;
    lastTick = 0;
    playing = true;
    renderer.names = true;
    renderer.reset(world);
    ui.showHud(save, {
      quit: () => world.finish('quit'),
      offer: () => world.takeOffer(),
      change: persist,
    });
    ui.banner('Start!', 'Zjadaj zielone, uciekaj przed czerwonymi');
    sound.pickup();
  };

  const results = () => {
    playing = false;
    input.release();
    const rows = world.standings();
    const rank = rows.findIndex((r) => r.isPlayer) + 1;
    const level = Math.floor(world.player.level);
    const won = world.endReason === 'boss';
    const coins = world.coinsFor(rank, level, world.player.kills) + (won ? CFG.coins.boss : 0);
    const record = level > save.best;
    save.coins += coins;
    save.best = Math.max(save.best, level);
    if (won) save.bossWins++;
    persist();
    if (won || rank === 1) sound.win();
    ui.results(
      {
        title: won ? 'Strażnik pokonany!' : world.endReason === 'time' ? 'Koniec czasu' : 'Koniec rundy',
        rank, level, kills: world.player.kills, coins, record, rows,
      },
      { again: prepare, menu },
    );
  };

  const onEvents = (events: GameEvent[]) => {
    for (const e of events) {
      if (e.type === 'eat') sound.eat(e.big);
      else if (e.type === 'kill' && e.byPlayer) sound.kill();
      else if (e.type === 'cut' && e.byPlayer) sound.cut();
      else if (e.type === 'cut' && e.ofPlayer) sound.hurt();
      else if (e.type === 'pickup' || e.type === 'revive') sound.pickup();
      else if (e.type === 'block' && e.player) sound.block();
      else if (e.type === 'volley') e.kind === 'ice' ? sound.ice() : sound.fire();
      else if (e.type === 'playerDead') {
        sound.dead();
        input.release();
        if (world.phase === 'dead')
          ui.death(world.killer, world.player.level, {
            revive: () => {
              guard.enter();
              ui.clear();
              world.revive();
            },
            giveUp: () => {
              ui.clear();
              world.finish('death');
            },
            tick: () => sound.tick(),
          });
      } else if (e.type === 'bossEnter') {
        sound.boss();
        ui.banner('Strażnik wchodzi!', `Ugryź go ${CFG.boss.hp} razy w ogon. +${CFG.boss.bonusTime} sekund`, 3600);
      } else if (e.type === 'bossHit') sound.bossHit();
      else if (e.type === 'bossDead') {
        sound.bossHit();
        ui.banner('Zwycięstwo!', 'Strażnik pokonany');
      }
    }
  };

  let powerShown = false;
  let hudIn = 0;
  const frame = (dt: number) => {
    if (paused) return renderer.draw(world, 0);
    if (playing) {
      if (input.angle !== null) world.setPlayerDirection(input.angle);
      const phase = world.phase;
      // Małe kroki utrzymują pewne kolizje także przy spadku liczby klatek.
      const steps = Math.max(1, Math.ceil(dt / (1 / 50)));
      for (let i = 0; i < steps; i++) world.step(dt / steps);
      if (world.events.length) {
        const ev = world.events.splice(0);
        renderer.handle(ev, world);
        onEvents(ev);
      }
      if (world.phase === 'power' && !powerShown) {
        powerShown = true;
        input.release();
        ui.power(world.power, {
          use: () => {
            guard.enter();
            ui.clear();
            world.startPower();
          },
          tick: () => sound.tick(),
          ready: () => sound.pickup(),
        });
      }
      if (world.phase !== 'power') powerShown = false;

      const until = Math.ceil(world.timeLeft - CFG.power.at);
      const counting = (!world.powerUsed && until <= CFG.power.countdown) || world.timeLeft < 6;
      const sec = Math.ceil(world.timeLeft);
      if (counting && sec !== lastTick && phase === 'running') {
        lastTick = sec;
        sound.tick();
      }
      if ((hudIn -= dt) <= 0) {
        hudIn = 0.1;
        ui.update(world);
      }
      if (world.phase === 'over') {
        endIn += dt;
        if (endIn > (world.endReason === 'boss' ? 2 : world.endReason === 'quit' ? 0 : 0.8)) results();
      }
    } else if (world.phase === 'over' || world.phase === 'dead') {
      // Tło menu: po porażce automatu zaczynamy nową rundę pokazową.
      if (document.querySelector('.menu, .prepare')) demo();
    } else {
      world.step(Math.min(dt, 0.02));
      world.events.length = 0;
    }
    renderer.draw(world, dt);
    ui.marks(renderer.leaderMark, renderer.bossMark);
  };

  menu();
  renderer.app.ticker.add((t) => frame(Math.min(t.deltaMS / 1000, 0.1)));

  if (import.meta.env.DEV) {
    // Podgląd dla testów w przeglądarce, niedostępny w wersji produkcyjnej.
    Object.assign(window, { __game: { get world() { return world; }, renderer, frame } });
  }
}

void boot();
