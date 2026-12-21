import { CFG, upgradeCost, type UpgradeId } from '../sim/config';
import type { BoosterKind, World } from '../sim/world';
import type { Marker, Renderer } from '../render/renderer';
import { SKIN_ORDER, SKINS, type MiscName } from '../render/textures';
import type { Save } from '../storage';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => Math.floor(n).toLocaleString('pl-PL');
const clock = (t: number) => {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const BOOSTERS: { id: BoosterKind; icon: MiscName; name: string; info: string }[] = [
  { id: 'level', icon: 'level', name: 'Poziom', info: `+${CFG.levelBoost.min}` },
  { id: 'speed', icon: 'speed', name: 'Szybkość', info: `${CFG.items.speedTime} s` },
  { id: 'magnet', icon: 'magnet', name: 'Magnes', info: `${CFG.items.magnetTime} s` },
];
const UPGRADES: { id: UpgradeId; icon: MiscName; name: string; info: (n: number) => string }[] = [
  { id: 'startLevel', icon: 'level', name: 'Poziom startowy', info: (n) => `${CFG.startLevel + n * CFG.upgrades.startLevel.step}` },
  { id: 'speed', icon: 'speed', name: 'Szybkość', info: (n) => `+${(n * CFG.upgrades.speed.step * 100).toLocaleString('pl-PL')}%` },
  { id: 'items', icon: 'magnet', name: 'Siła przedmiotów', info: (n) => `+${Math.round(n * CFG.upgrades.items.step * 100)}%` },
];
const POWERS = {
  ice: { icon: 'ice' as MiscName, name: 'Lód: 3 salwy', info: 'Zamraża przeciwników na 3 sekundy. Zamrożonych słabszych zjesz bez pościgu.' },
  fire: { icon: 'fire' as MiscName, name: 'Ogień: 24 strzały', info: 'Celuje w najbliższych i wypala im poziomy, które możesz pozbierać.' },
};

export interface ResultInfo {
  title: string;
  rank: number;
  level: number;
  kills: number;
  coins: number;
  record: boolean;
  rows: { name: string; level: number; skin: number; isPlayer: boolean }[];
}

/** Interfejs w HTML nad płótnem gry. */
export class UI {
  private root: HTMLElement;
  private hud!: HTMLElement;
  private h: Record<string, HTMLElement> = {};
  private timers: number[] = [];
  private key: ((e: KeyboardEvent) => void) | null = null;
  private last: Record<string, string> = {};

  constructor(private r: Renderer, root: HTMLElement) {
    this.root = root;
    window.addEventListener('keydown', (e) => this.key?.(e));
  }

  private img(n: MiscName) {
    return `<img src="${this.r.tex.icon[n]}" alt="">`;
  }

  private screen(cls: string, html: string) {
    this.clear();
    const el = document.createElement('section');
    el.className = `screen ${cls}`;
    el.innerHTML = html;
    this.root.append(el);
    return el;
  }

  /** Usuwa otwarty ekran, HUD zostaje. */
  clear() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.key = null;
    this.root.querySelectorAll('.screen').forEach((e) => e.remove());
  }

  private onEnter(fn: () => void) {
    this.key = (e) => {
      if (e.repeat || (e.code !== 'Enter' && e.code !== 'Space')) return;
      if (e.target instanceof HTMLButtonElement) return;
      if (e.target instanceof HTMLInputElement && e.code === 'Space') return;
      e.preventDefault();
      fn();
    };
  }

  menu(save: Save, on: { play(): void; change(): void; click(): void }) {
    this.removeHud();
    const el = this.screen('menu', `
      <header>
        <span class="coins">${coin()}<b data-coins></b></span>
        <button class="icon" data-mute></button>
      </header>
      <h1>Slitherek</h1>
      <p class="best">${save.best ? `Najlepszy wynik: poziom ${num(save.best)}` : 'Rośnij, zjadaj słabszych, uciekaj przed silniejszymi.'}${save.bossWins ? `<br>Pokonani Strażnicy: ${num(save.bossWins)}` : ''}</p>
      <label class="name">Nick <input maxlength="14" autocomplete="off" spellcheck="false" placeholder="Ty"></label>
      <div class="look">
        <button class="icon" data-prev aria-label="Poprzednia skórka">${ICON.prev}</button>
        <figure><img data-look alt=""><figcaption data-lookname></figcaption></figure>
        <button class="icon" data-next aria-label="Następna skórka">${ICON.next}</button>
      </div>
      <div class="skins" role="radiogroup" aria-label="Skórka"></div>
      <button class="big" data-play>Graj</button>
      <div class="ups"></div>`);
    const input = el.querySelector('input')!;
    input.value = save.name;
    input.oninput = () => {
      save.name = input.value.trim();
      on.change();
    };
    const skins = el.querySelector('.skins')!;
    const pick = (i: number) => {
      save.skin = i;
      SKIN_ORDER.forEach((k, j) => skins.children[j].setAttribute('aria-checked', String(k === i)));
      const chosen = skins.children[SKIN_ORDER.indexOf(i)] as HTMLElement;
      skins.scrollLeft = chosen.offsetLeft - (skins.clientWidth - chosen.offsetWidth) / 2;
      el.querySelector<HTMLImageElement>('[data-look]')!.src = this.r.tex.preview(i, 560, 200);
      el.querySelector('[data-lookname]')!.textContent = SKINS[i].name;
    };
    const choose = (i: number) => {
      pick(i);
      on.click();
      on.change();
    };
    const turn = (d: number) => choose(SKIN_ORDER[(SKIN_ORDER.indexOf(save.skin) + d + SKIN_ORDER.length) % SKIN_ORDER.length]);
    el.querySelector<HTMLElement>('[data-prev]')!.onclick = () => turn(-1);
    el.querySelector<HTMLElement>('[data-next]')!.onclick = () => turn(1);
    for (const i of SKIN_ORDER) {
      const b = document.createElement('button');
      b.innerHTML = `<img src="${this.r.tex.headIcon[i]}" alt="${SKINS[i].name}">`;
      b.setAttribute('role', 'radio');
      b.onclick = () => choose(i);
      skins.append(b);
    }
    pick(save.skin);
    const ups = el.querySelector('.ups')!;
    const refresh = () => {
      el.querySelector('[data-coins]')!.textContent = num(save.coins);
      ups.innerHTML = '';
      for (const u of UPGRADES) {
        const n = save.upgrades[u.id];
        const max = n >= CFG.upgrades.max;
        const cost = upgradeCost(u.id, n);
        const b = document.createElement('button');
        b.disabled = max || save.coins < cost;
        b.innerHTML = `${this.img(u.icon)}<span>${u.name}</span><b>${u.info(n)}</b><em>${max ? 'Maks.' : coin() + num(cost)}</em>`;
        b.onclick = () => {
          save.coins -= cost;
          save.upgrades[u.id]++;
          on.click();
          on.change();
          refresh();
        };
        ups.append(b);
      }
    };
    refresh();
    this.muteButton(el.querySelector('[data-mute]')!, save, on.change);
    el.querySelector<HTMLElement>('[data-play]')!.onclick = on.play;
    this.onEnter(on.play);
  }

  private muteButton(b: HTMLElement, save: Save, change: () => void) {
    const paint = () => {
      b.innerHTML = save.muted ? ICON.muted : ICON.sound;
      b.setAttribute('aria-label', save.muted ? 'Włącz dźwięk' : 'Wycisz dźwięk');
    };
    paint();
    b.onclick = () => {
      save.muted = !save.muted;
      change();
      paint();
    };
  }

  prepare(on: { start(b: BoosterKind): void; back(): void; click(): void }) {
    let pick: BoosterKind = 'speed';
    const el = this.screen('prepare', `
      <div class="panel">
        ${`<div class="crest">${this.img('skull')}</div>`}
        <h2>Strażnik czeka</h2>
        <p>Dobij do poziomu <b>${num(CFG.boss.level)}</b>, a wejdzie na arenę. Gryź go w ogon i omijaj głowę.</p>
        <h3>Wybierz jeden booster</h3>
        <div class="boosters" role="radiogroup">${BOOSTERS.map((b) => `
          <button role="radio" data-b="${b.id}" aria-checked="${b.id === pick}">${this.img(b.icon)}<span>${b.name}</span><b>${b.info}</b></button>`).join('')}
        </div>
        <button class="big" data-go>Do boju</button>
        <button class="link" data-back>Wróć</button>
      </div>`);
    const items = [...el.querySelectorAll<HTMLElement>('[data-b]')];
    for (const b of items)
      b.onclick = () => {
        pick = b.dataset.b as BoosterKind;
        items.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        on.click();
      };
    el.querySelector<HTMLElement>('[data-go]')!.onclick = () => on.start(pick);
    el.querySelector<HTMLElement>('[data-back]')!.onclick = on.back;
    this.onEnter(() => on.start(pick));
  }

  pause(on: { resume(): void; quit(): void }) {
    const el = this.screen('pause', `
      <div class="panel">
        <h2>Pauza</h2>
        <p>Gra poczeka na Ciebie.</p>
        <button class="big" data-resume>Gramy dalej</button>
        <button class="link" data-quit>Zakończ rundę</button>
      </div>`);
    el.querySelector<HTMLElement>('[data-resume]')!.onclick = on.resume;
    el.querySelector<HTMLElement>('[data-quit]')!.onclick = on.quit;
    this.onEnter(on.resume);
  }

  removeHud() {
    this.root.querySelector('.hud')?.remove();
    this.h = {};
    this.last = {};
  }

  showHud(save: Save, on: { quit(): void; offer(): void; change(): void }) {
    this.clear();
    this.removeHud();
    const el = document.createElement('div');
    el.className = 'hud';
    el.innerHTML = `
      <div class="top">
        <button class="icon" data-h="quit" aria-label="Zakończ rundę">${ICON.exit}</button>
        <div class="bar"><i data-h="fill"></i><span data-h="target"></span></div>
        <button class="icon" data-h="mute"></button>
      </div>
      <div class="left"><b data-h="time"></b><span data-h="kills"></span></div>
      <ol class="board" data-h="board"></ol>
      <div class="effects" data-h="effects"></div>
      <button class="offer" data-h="offer" hidden></button>
      <div class="count" data-h="count" hidden></div>
      <div class="banner" data-h="banner" hidden></div>
      <div class="mark leader" data-h="leader" hidden>${this.img('crown')}<i></i></div>
      <div class="mark boss" data-h="boss" hidden>${this.img('skull')}<i></i></div>`;
    this.root.append(el);
    this.hud = el;
    el.querySelectorAll<HTMLElement>('[data-h]').forEach((e) => (this.h[e.dataset.h!] = e));
    this.h.quit.onclick = on.quit;
    this.h.offer.onclick = on.offer;
    this.muteButton(this.h.mute, save, on.change);
  }

  private set(k: string, html: string) {
    if (this.last[k] === html) return;
    this.last[k] = html;
    this.h[k].innerHTML = html;
  }

  update(w: World) {
    if (!this.h.time) return;
    const p = w.player;
    this.set('time', clock(w.timeLeft));
    this.h.time.classList.toggle('hurry', w.timeLeft < 15);
    this.set('kills', `${this.img('ghost')} ${p.kills}`);
    if (w.bossIn) {
      this.hud.classList.add('fight');
      this.h.fill.style.width = `${(w.bossHp / CFG.boss.hp) * 100}%`;
      this.set('target', `Strażnik: ${w.bossHp} z ${CFG.boss.hp}`);
    } else {
      this.h.fill.style.width = `${Math.min(100, (p.level / CFG.boss.level) * 100)}%`;
      this.set('target', `Strażnik: poziom ${num(CFG.boss.level)}`);
    }

    const all = w.standings();
    const mine = all.findIndex((s) => s.isPlayer);
    const row = (i: number) => `<li class="${all[i].isPlayer ? 'me' : ''}"><i>${i + 1}.</i><span>${esc(all[i].name)}</span><b>${num(all[i].level)}</b></li>`;
    const shown = [0, 1, 2].filter((i) => i < all.length);
    if (mine > 2) shown.push(mine);
    this.set('board', shown.map(row).join(''));

    const fx: [MiscName, number][] = [['speed', p.speedT], ['magnet', p.magnetT], ['shield', p.shieldT]];
    this.set('effects', fx.filter(([, t]) => t > 0).map(([n, t]) => `<span>${this.img(n)}${Math.ceil(t)} s</span>`).join(''));

    const o = w.offer;
    this.h.offer.hidden = !o;
    if (o) {
      const b = BOOSTERS.find((x) => x.id === o.kind)!;
      this.set('offer', `${this.img(b.icon)}<span>${o.kind === 'level' ? `+${w.levelBoostAmount()}` : b.name}</span><kbd>E</kbd>`);
      this.h.offer.style.setProperty('--t', String(o.left / CFG.offer.duration));
    }

    const until = w.timeLeft - CFG.power.at;
    const counting = !w.powerUsed && until <= CFG.power.countdown;
    this.h.count.hidden = !counting;
    if (counting) this.set('count', `Moc za <b>${Math.max(1, Math.ceil(until))}</b>`);
  }

  marks(leader: Marker, boss: Marker) {
    if (!this.h.leader) return;
    for (const [el, m] of [[this.h.leader, leader], [this.h.boss, boss]] as const) {
      el.hidden = !m.visible;
      if (!m.visible) continue;
      el.style.transform = `translate(${m.x}px, ${m.y}px)`;
      (el.lastElementChild as HTMLElement).style.transform = `rotate(${m.angle}rad) translateX(24px)`;
    }
  }

  banner(text: string, sub = '', ms = 2200) {
    const b = this.h.banner;
    if (!b) return;
    b.innerHTML = `<b>${text}</b><span>${sub}</span>`;
    this.last.banner = '';
    b.hidden = true;
    void b.offsetWidth; // restart animacji
    b.hidden = false;
    clearTimeout(this.bannerT);
    this.bannerT = window.setTimeout(() => (b.hidden = true), ms);
  }
  private bannerT = 0;

  power(kind: 'ice' | 'fire', on: { use(): void; tick(): void; ready(): void }) {
    const el = this.screen('power', `
      <h2>Szansa na moc</h2>
      <div class="reel" aria-live="polite"></div>
      <p></p>
      <button class="big" hidden>Użyj</button>`);
    const reel = el.querySelector<HTMLElement>('.reel')!;
    const btn = el.querySelector<HTMLButtonElement>('.big')!;
    let i = kind === 'ice' ? 0 : 1;
    let left = 11; // po nieparzystej liczbie zmian reel kończy na wylosowanej mocy
    const show = () => {
      const k = (['fire', 'ice'] as const)[i % 2];
      reel.innerHTML = `${this.img(POWERS[k].icon)}<b>${POWERS[k].name}</b>`;
    };
    show();
    const t = window.setInterval(() => {
      i++;
      left--;
      show();
      on.tick();
      if (left > 0) return;
      clearInterval(t);
      reel.classList.add('done');
      el.querySelector('p')!.textContent = POWERS[kind].info;
      btn.hidden = false;
      on.ready();
      this.onEnter(on.use);
    }, 130);
    this.timers.push(t);
    btn.onclick = on.use;
  }

  death(killer: string, level: number, on: { revive(): void; giveUp(): void; tick(): void }) {
    const total = CFG.revive.countdown;
    const len = 2 * Math.PI * 54;
    const el = this.screen('death', `
      <h2>Zjedzony!</h2>
      <p><b>${esc(killer)}</b> był silniejszy.<br>Twój poziom ${num(level)} zostaje, jeśli się odrodzisz.</p>
      <div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54"/><circle class="p" cx="60" cy="60" r="54" stroke-dasharray="${len}"/></svg><b>${total}</b></div>
      <button class="big" data-r>Odrodzenie i szybkość</button>
      <button class="link" data-x>Zakończ rundę</button>`);
    const start = performance.now();
    let shown = total;
    const t = window.setInterval(() => {
      const left = total - (performance.now() - start) / 1000;
      if (left <= 0) return on.giveUp();
      el.querySelector<SVGElement>('.p')!.style.strokeDashoffset = String(len * (1 - left / total));
      if (Math.ceil(left) !== shown) {
        shown = Math.ceil(left);
        el.querySelector('.ring b')!.textContent = String(shown);
        on.tick();
      }
    }, 50);
    this.timers.push(t);
    el.querySelector<HTMLElement>('[data-r]')!.onclick = on.revive;
    el.querySelector<HTMLElement>('[data-x]')!.onclick = on.giveUp;
    this.onEnter(on.revive);
  }

  results(r: ResultInfo, on: { again(): void; menu(): void }) {
    this.removeHud();
    // Sześć wierszy wokół gracza, zawsze ze zwycięzcą na górze.
    const from = Math.max(1, Math.min(r.rank - 4, r.rows.length - 6));
    const idx = [0, ...Array.from({ length: 6 }, (_, i) => from + i)].filter((i) => i < r.rows.length);
    const el = this.screen('results', `
      <div class="panel">
        <h2>${r.title}</h2>
        <dl>
          <div><dt>Miejsce</dt><dd>${r.rank}.</dd></div>
          <div><dt>Poziom</dt><dd>${num(r.level)}</dd></div>
          <div><dt>Zjedzeni</dt><dd>${r.kills}</dd></div>
        </dl>
        ${r.record ? '<p class="record">Nowy rekord!</p>' : ''}
        <ol>${idx.map((i) => `<li class="${r.rows[i].isPlayer ? 'me' : ''}"><i>${i + 1}.</i><img src="${this.r.tex.headIcon[r.rows[i].skin]}" alt=""><span>${esc(r.rows[i].name)}</span><b>${num(r.rows[i].level)}</b></li>`).join('')}</ol>
        <p class="earned">${coin()}+${num(r.coins)}</p>
        <button class="big" data-a>Zagraj ponownie</button>
        <button class="link" data-m>Menu i ulepszenia</button>
      </div>`);
    el.querySelector<HTMLElement>('[data-a]')!.onclick = on.again;
    el.querySelector<HTMLElement>('[data-m]')!.onclick = on.menu;
    // Krótka zwłoka, żeby klawisz wciśnięty w ferworze walki nie pominął wyników.
    this.timers.push(window.setTimeout(() => this.onEnter(on.again), 700));
  }
}

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  prev: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  exit: svg('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>'),
  sound: svg('<path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>'),
  muted: svg('<path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5"/>'),
};
const coin = () => '<i class="coin" aria-label="monety"></i>';
