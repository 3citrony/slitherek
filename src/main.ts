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
import { LettersUI } from './ui/letters';
import { closeApp, Guard, installed } from './guard';
import { LetterWorld, learn, noteMistakes, type LetterNews, type Task } from './sim/letters';
import { P, Voice } from './voice';
import { Sound } from './audio';
import { load, store } from './storage';

const $ = (id: string) => document.getElementById(id)!;
const save = load();
const sound = new Sound();
sound.muted = save.muted;
const voice = new Voice(sound);
voice.muted = save.muted;
const renderer = new Renderer();
const seed = () => Math.floor(Math.random() * 2 ** 31);

let world: World;
let playing = false;
let paused = false;
let endIn = 0;
let lastTick = 0;
/** Runda na bilet: przepada dopiero po chwili gry, żeby przypadkowe wyjście go nie zabrało. */
let onTicket = false;
const TICKET_AFTER = 30;

const persist = () => {
  sound.muted = voice.muted = save.muted;
  if (save.muted) voice.stop();
  store(save);
};

async function boot() {
  // Etykiety na płótnie potrzebują gotowego kroju, zanim powstanie atlas liter.
  await Promise.all([document.fonts.load(`800 40px "${FONT}"`, 'Aż'), document.fonts.load(`700 16px "${FONT}"`, 'Aż')]).catch(() => {});
  void voice.load();
  void voice.fetchBuilt();
  await renderer.init($('game'));
  const ui = new UI(renderer, $('ui'));
  const lui = new LettersUI(ui, voice);
  const input = new Input($('game'), $('stick'));
  const pause = () => {
    // Losowanie mocy i odrodzenie mają własne panele i odliczanie.
    if (!playing || paused || world.phase !== 'running') return;
    paused = true;
    input.release();
    voice.stop();
    showPause();
  };
  const showPause = () => {
    const letters = world instanceof LetterWorld;
    const go = () => {
      paused = false;
      sound.click();
      ui.clear();
    };
    ui.pause({
      quitLabel: letters ? 'Wróć do menu' : 'Zakończ rundę',
      exit: installed ? () => exit(showPause) : null,
      resume: () => {
        guard.enter();
        go();
        if (world instanceof LetterWorld && world.task) ask(world.task, false);
      },
      quit: () => {
        go();
        if (letters) menu();
        else world.finish('quit');
      },
    });
  };
  const guard = new Guard(pause);
  window.addEventListener('pointerdown', () => sound.unlock());
  window.addEventListener('keydown', (e) => {
    sound.unlock();
    if (e.code === 'KeyE' && playing) world.takeOffer();
  });

  /** Wyjście z zainstalowanej gry; `back` wraca tam, skąd padło pytanie. */
  const exit = (back: () => void) => {
    sound.click();
    ui.confirmExit(!playing ? 'Postępy są zapisane.' : world instanceof LetterWorld ? 'Ta wyprawa zacznie się potem od początku.' : 'Ta runda się nie zapisze.', {
      no: back,
      yes: async () => {
        voice.stop();
        await closeApp();
        guard.leave();
        ui.farewell(menu);
      },
    });
  };

  const demo = () => {
    world = new World({ seed: seed(), name: 'Slitherek', skin: save.skin, autopilot: true, startLevel: 300 });
    renderer.names = false;
    renderer.reset(world);
  };

  const menu = () => {
    playing = false;
    paused = false;
    onTicket = false;
    voice.stop();
    guard.leave();
    demo();
    ui.menu(save, {
      letters: () => {
        sound.click();
        startLetters();
      },
      arena: () => {
        sound.click();
        if (!save.ticket) return voice.say([P.prompt('locked')]);
        guard.enter();
        prepare(true);
      },
      album: () => {
        sound.click();
        lui.album(save, menu);
      },
      parent: () => {
        sound.click();
        lui.parent(save, { change: persist, arena: () => prepare(false), back: menu });
      },
      exit: installed ? () => exit(menu) : null,
      change: () => {
        world.player.skin = save.skin;
        persist();
      },
      click: () => sound.click(),
    });
  };

  const startLetters = () => {
    guard.enter();
    paused = false;
    onTicket = false;
    endIn = 0;
    const w = (world = new LetterWorld({ seed: seed(), name: save.name || 'Ty', skin: save.skin, progress: save.letters, challenge: true }));
    input.angle = null;
    playing = true;
    renderer.names = true;
    renderer.reset(w);
    lui.showHud(save, { pause, repeat: () => w.task && ask(w.task, false), change: persist });
    lui.update(w);
  };

  /** Wypowiada polecenie. `first`: pierwsze w tej części wyprawy, więc z zapowiedzią. */
  const ask = (t: Task, first: boolean, after = false) => {
    const l = t.letter;
    if (t.stage === 'meet') voice.say([P.prompt('this'), P.sound(l), P.example(l)], after);
    else if (t.stage === 'clear') voice.say([...(first ? [P.prompt('clear')] : []), P.prompt('find'), P.sound(l), P.example(l)], after);
    else if (t.stage === 'word') voice.say([...(t.pos ? [] : [P.prompt('build'), P.word(t.word!.text)]), P.prompt('find'), P.sound(l)], after);
    else voice.say([...(first ? [P.prompt('feed')] : []), P.prompt('give'), P.sound(l)], after);
  };

  const onNews = (n: LetterNews) => {
    const w = world as LetterWorld;
    if (n.type === 'wrong' || n.type === 'slip' || n.type === 'lesson') {
      noteMistakes(save.letters, w);
      persist();
    }
    if (n.type === 'task') {
      ask(n.task, n.first, true);
      if (n.first) lui.banner(w.challenge ? (w.review ? 'Powtórka!' : 'Wyzwanie!') : { meet: 'Poznaj literki', clear: 'Wyłap wszystkie!', word: 'Ułóż słowo', feed: 'Nakarm Strażnika' }[n.task.stage]);
    } else if (n.type === 'right') {
      sound.eat(true);
      const praise = Math.random() < 0.4 ? [P.prompt(`good${1 + Math.floor(Math.random() * 3)}`)] : [];
      voice.say([P.sound(n.letter), ...praise], true);
    } else if (n.type === 'wrong') {
      sound.boing();
      voice.say([P.prompt('this'), P.sound(n.letter), P.prompt('seek'), P.sound(n.target)]);
    } else if (n.type === 'slip') {
      sound.boing();
      lui.banner('Jeszcze raz!');
      voice.say([P.prompt('this'), P.sound(n.letter), P.prompt('seek'), P.sound(n.target), P.example(n.target)]);
    } else if (n.type === 'lesson') {
      sound.boing();
      lui.banner('Poćwiczmy razem!', 2600);
      voice.say([P.prompt('this'), P.sound(n.letter), P.prompt('lesson')]);
    } else if (n.type === 'clean') {
      sound.kill();
      lui.banner('✨ Czysto! ✨', 2300);
    } else if (n.type === 'word') {
      sound.kill();
      lui.banner(`${n.word.emoji} ${w.glyph(n.word.text)}`, 2500);
      voice.say([P.word(n.word.text), P.prompt('good1')], true);
    } else if (n.type === 'hint') ask(n.task, false, true);
  };

  const lettersDone = (w: LetterWorld) => {
    playing = false;
    input.release();
    learn(save.letters, w);
    save.ticket = true;
    persist();
    sound.win();
    voice.say([P.prompt('ticket')]);
    lui.ticket(w, {
      arena: () => {
        voice.stop();
        guard.enter();
        prepare(true);
      },
      again: startLetters,
      menu,
    });
  };

  const prepare = (ticket: boolean) => {
    onTicket = ticket;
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

  const spendTicket = () => {
    if (!onTicket) return;
    onTicket = false;
    save.ticket = false;
    persist();
  };

  const results = () => {
    playing = false;
    if (world.endReason !== 'quit') spendTicket();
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
      save.ticket
        ? { again: () => prepare(true), menu, againLabel: 'Zagraj ponownie' }
        : { again: startLetters, menu, againLabel: 'Zdobądź nowy bilet' },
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
    if (playing && world instanceof LetterWorld) {
      const w = world;
      w.talking = voice.speaking;
      if (input.angle !== null) w.setPlayerDirection(input.angle);
      const steps = Math.max(1, Math.ceil(dt / (1 / 50)));
      for (let i = 0; i < steps; i++) w.step(dt / steps);
      renderer.handle(w.events.splice(0), w);
      w.news.splice(0).forEach(onNews);
      lui.update(w);
      if (w.phase === 'over') return lettersDone(w);
      renderer.draw(w, dt);
      lui.mark(renderer.leaderMark);
      return;
    }
    if (playing) {
      if (world.elapsed > TICKET_AFTER) spendTicket();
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
    Object.assign(window, { __game: { get world() { return world; }, renderer, frame, save, voice } });
  }
}

void boot();
