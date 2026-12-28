import { isSmall, knownBefore, lessonOf, letter, LETTERS, lower, MASTERED, TRIPS } from '../sim/alphabet';
import { LCFG, type LetterWorld } from '../sim/letters';
import type { Marker } from '../render/renderer';
import type { Save } from '../storage';
import { P, Recorder, SCRIPT, type Voice } from '../voice';
import { esc, ICON, type UI } from './ui';

const both = (l: string) => `${l} ${lower(l)}`;
const tripName = (t: number) => `${(t % TRIPS) + 1}. ${lessonOf(t).letters.map((l) => (isSmall(t) ? lower(l) : l)).join(' ')}`;

/** Ekrany i panele trybu literek. */
export class LettersUI {
  private h: Record<string, HTMLElement> = {};
  private last = '';
  private lastQuiz = '';
  private bannerT = 0;

  constructor(private ui: UI, private voice: Voice) {}

  // --- wyprawa ----------------------------------------------------------------

  showHud(save: Save, on: { pause(): void; repeat(): void; change(): void }) {
    this.ui.clear();
    const el = this.ui.mountHud('letters', `
      <div class="top">
        <button class="icon" data-h="pause" aria-label="Pauza">${ICON.pause}</button>
        <div class="bar"><i data-h="fill"></i></div>
        <button class="icon" data-h="mute"></button>
      </div>
      <div class="quiz" data-h="quiz" hidden></div>
      <button class="ask" data-h="ask" aria-label="Powtórz polecenie"></button>
      <div class="banner" data-h="banner" hidden></div>
      <div class="mark goal" data-h="goal" hidden><i></i></div>`);
    this.h = {};
    this.last = this.lastQuiz = '';
    el.querySelectorAll<HTMLElement>('[data-h]').forEach((e) => (this.h[e.dataset.h!] = e));
    this.h.pause.onclick = on.pause;
    this.h.ask.onclick = on.repeat;
    this.ui.muteButton(this.h.mute, save, on.change);
  }

  update(w: LetterWorld) {
    if (!this.h.ask?.isConnected) return;
    this.h.fill.style.width = `${w.progress * 100}%`;
    this.quiz(w);
    const t = w.task;
    if (!t) return;
    const g = (s: string) => esc(w.glyph(s));
    let html: string;
    if (t.stage === 'word') {
      // Po trafieniu litera od razu wskakuje w kratkę.
      const done = t.pos! + (w.bubbles.some((b) => b.letter === t.letter) ? 0 : 1);
      html = `<em>${t.word!.emoji}</em><span class="slots">${[...t.word!.text]
        .map((c, i) => `<b class="${i < done ? 'full' : i === done ? 'now' : ''}">${g(c)}</b>`).join('')}</span>`;
    } else if (t.stage === 'feed') {
      // Pytanie samym głosem. Literę widać dopiero po podpowiedzi albo gdy głosu nie ma.
      const show = w.hint || w.slipped || !this.voice.audible(t.letter);
      html = `<em>🐉</em><b class="glyph">${show ? g(t.letter) : ICON.sound}</b>`;
    } else html = `<b class="glyph">${g(t.letter)}</b><em>${letter(t.letter).emoji}</em>`;
    if (t.stage !== 'word') html += ICON.repeat;
    if (html !== this.last) this.h.ask.innerHTML = this.last = html;
  }

  /** Gwiazdki: w wyzwaniu za litery z rzędu (obok serduszka, czyli próby), w lekcji pod każdą złapaną literą. */
  private quiz(w: LetterWorld) {
    const e = this.h.quiz;
    const stage = w.task?.stage;
    const on = w.challenge || stage === 'clear' || stage === 'feed';
    e.hidden = !on;
    if (!on) return;
    const list = w.tasks.flatMap((t, i) => (w.challenge || t.stage === stage ? [{ letter: t.letter, i }] : []));
    // Zaliczone: wcześniejsze zadania i to bieżące, gdy litera jest już złapana.
    const got = (i: number) => i < w.at || (i === w.at && w.caught);
    // Przy czyszczeniu planszy litery widać od początku, alfabetycznie. Strażnik pyta głosem, więc tam dopiero po złapaniu.
    if (stage === 'clear') list.sort((a, b) => a.letter.localeCompare(b.letter, 'pl') || a.i - b.i);
    const stars = list.map(({ letter: l, i }) =>
      `<i class="${got(i) ? 'on' : ''}"><b>${stage === 'clear' || got(i) ? esc(w.glyph(l)) : '&nbsp;'}</b>⭐</i>`).join('');
    const hearts = Array.from({ length: LCFG.tries }, (_, i) => `<i class="${i < w.tries ? 'on' : ''}">❤️</i>`).join('');
    const html = `<span>${stars}</span>${w.challenge ? `<span>${hearts}</span>` : ''}`;
    if (html !== this.lastQuiz) e.innerHTML = this.lastQuiz = html;
  }

  mark(m: Marker) {
    const e = this.h.goal;
    if (!e) return;
    e.hidden = !m.visible;
    if (m.visible) e.style.transform = `translate(${m.x}px, ${m.y}px) rotate(${m.angle}rad)`;
  }

  banner(text: string, ms = 1900) {
    const b = this.h.banner;
    if (!b) return;
    b.innerHTML = `<b>${text}</b>`;
    b.hidden = true;
    void b.offsetWidth; // restart animacji
    b.hidden = false;
    clearTimeout(this.bannerT);
    this.bannerT = window.setTimeout(() => (b.hidden = true), ms);
  }

  ticket(w: LetterWorld, on: { arena(): void; again(): void; menu(): void }) {
    this.ui.removeHud();
    const el = this.ui.screen('won', `
      <div class="ticket"><span>${w.letters.map((l) => `<b>${w.glyph(l)}</b>`).join('')}</span><strong>Złoty bilet</strong><em>1 gra na arenie</em></div>
      <h2>Brawo!</h2>
      <button class="big" data-arena>Gram na arenie</button>
      <button class="link" data-again>Następne literki</button>
      <button class="link" data-menu>Menu</button>`);
    el.querySelector<HTMLElement>('[data-arena]')!.onclick = on.arena;
    el.querySelector<HTMLElement>('[data-again]')!.onclick = on.again;
    el.querySelector<HTMLElement>('[data-menu]')!.onclick = on.menu;
  }

  // --- album ------------------------------------------------------------------

  album(save: Save, back: () => void) {
    const known = new Set(knownBefore(save.letters.trip));
    const el = this.ui.screen('album', `
      <h2>Moje literki</h2>
      <div class="cards">${LETTERS.map((l) => known.has(l.id)
        ? `<button data-l="${l.id}" class="${(save.letters.good[l.id] ?? 0) >= MASTERED ? 'gold' : ''}"><b>${both(l.id)}</b><em>${l.emoji}</em><span>${l.word}</span></button>`
        : '<i aria-hidden="true">?</i>').join('')}</div>
      <button class="big" data-back>Wróć</button>`);
    el.querySelectorAll<HTMLElement>('[data-l]').forEach((b) => {
      b.onclick = () => this.voice.say([P.sound(b.dataset.l!), P.example(b.dataset.l!)]);
    });
    el.querySelector<HTMLElement>('[data-back]')!.onclick = back;
  }

  // --- panel rodzica ------------------------------------------------------------

  parent(save: Save, on: { change(): void; arena(): void; back(): void }) {
    const pr = save.letters;
    const el = this.ui.screen('parent', `
      <h2>Dla rodzica</h2>
      <section>
        <h3>Postępy</h3>
        <p>Złota litera jest umiana: dziecko trafiło ją od razu w ${MASTERED} wyprawach. Czerwona ostatnio się myliła, więc gra ćwiczy ją w pierwszej kolejności. Gdy czerwonych jest kilka, następna wyprawa to powtórka bez nowych liter.</p>
        <div class="stats">${LETTERS.map((l) => {
          const good = pr.good[l.id] ?? 0;
          const miss = pr.miss[l.id] ?? 0;
          return `<span class="${miss ? 'miss' : good >= MASTERED ? 'gold' : ''}"><b>${l.id}</b>${Math.min(good, MASTERED)}/${MASTERED}</span>`;
        }).join('')}</div>
      </section>
      <section>
        <h3>Następna wyprawa</h3>
        <p>Wybierz dalszą, jeśli dziecko zna już część liter.</p>
        <select aria-label="Następna wyprawa">${Array.from({ length: TRIPS }, (_, t) => `<option value="${t}">${tripName(t)}</option>`).join('')}</select>
      </section>
      <section>
        <h3>Głos</h3>
        <p>Nagrania zostają tylko na tym urządzeniu. Czego nie nagrasz, powie głos wbudowany w grę.</p>
        <p class="warn" role="status" hidden></p>
        <div data-script></div>
      </section>
      <section>
        <h3>Arena bez biletu</h3>
        <button class="soft" data-arena>Zagraj jedną rundę</button>
      </section>
      <button class="big" data-back>Gotowe</button>`);
    const sel = el.querySelector('select')!;
    sel.value = String(pr.trip % TRIPS);
    sel.onchange = () => {
      pr.trip = Number(sel.value);
      on.change();
    };
    const rec = new Recorder();
    this.script(el, rec);
    const leave = (go: () => void) => () => {
      rec.stop();
      this.voice.stop();
      go();
    };
    el.querySelector<HTMLElement>('[data-arena]')!.onclick = leave(on.arena);
    el.querySelector<HTMLElement>('[data-back]')!.onclick = leave(on.back);
  }

  private script(el: HTMLElement, rec: Recorder) {
    const box = el.querySelector<HTMLElement>('[data-script]')!;
    const warn = el.querySelector<HTMLElement>('.warn')!;
    const say = (t: string) => {
      warn.hidden = !t;
      warn.textContent = t;
    };
    let current: HTMLElement | null = null;
    for (const g of SCRIPT) {
      const d = document.createElement('details');
      const head = document.createElement('summary');
      const count = () => (head.textContent = `${g.title}: ${g.items.filter((i) => this.voice.has(i.part.id)).length} z ${g.items.length}`);
      count();
      d.append(head);
      if (g.note) d.insertAdjacentHTML('beforeend', `<p>${g.note}</p>`);
      for (const { part, label } of g.items) {
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `<span>${label}</span><button class="icon" data-play aria-label="Odsłuchaj: ${label}">${ICON.play}</button><button class="icon" data-del aria-label="Usuń nagranie: ${label}">${ICON.trash}</button><button class="icon rec" data-rec></button>`;
        const b = (k: string) => row.querySelector<HTMLButtonElement>(`[data-${k}]`)!;
        const paint = () => {
          const has = this.voice.has(part.id);
          const on = current === row;
          row.classList.toggle('has', has);
          row.classList.toggle('on', on);
          b('del').style.visibility = has ? 'visible' : 'hidden';
          b('rec').innerHTML = on ? ICON.stop : ICON.mic;
          b('rec').setAttribute('aria-label', `${on ? 'Zakończ nagranie' : 'Nagraj'}: ${label}`);
          count();
        };
        paint();
        b('play').onclick = () => this.voice.say([part]);
        b('del').onclick = async () => {
          await this.voice.save(part.id, null);
          paint();
        };
        b('rec').onclick = async () => {
          if (current === row) return rec.stop();
          if (rec.active) return;
          this.voice.stop();
          say('');
          try {
            const blob = await rec.start(() => {
              current = row;
              paint();
            });
            current = null;
            if (!(await this.voice.save(part.id, blob))) say('Nie udało się zapisać nagrania. Sprawdź wolne miejsce i czy to nie jest tryb prywatny.');
            else if (el.isConnected) this.voice.say([part]);
          } catch {
            current = null;
            say('Brak dostępu do mikrofonu. Zezwól na niego w ustawieniach tej strony w przeglądarce.');
          }
          paint();
        };
        d.append(row);
      }
      box.append(d);
    }
  }
}
