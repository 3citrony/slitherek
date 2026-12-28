import { example, LESSONS, LETTERS, lower } from './sim/alphabet';
import type { Sound } from './audio';

/** Kawałek wypowiedzi: nagranie o danym id, a gdy nie da się go odtworzyć, tekst dla syntezatora. */
export interface Part { id: string; text: string }

const PROMPTS: Record<string, string> = {
  this: 'To jest',
  find: 'Znajdź',
  seek: 'Szukamy',
  clear: 'Wyłap wszystkie literki!',
  build: 'Ułóż słowo',
  feed: 'Strażnik jest głodny! Nakarm go literami.',
  give: 'Daj mu',
  good1: 'Brawo!',
  good2: 'Super!',
  good3: 'Świetnie!',
  ticket: 'Brawo! Masz złoty bilet na arenę!',
  lesson: 'Poćwiczmy razem!',
  locked: 'Najpierw wyprawa po literki, potem arena!',
};
const byId = new Map(LETTERS.map((l) => [l.id, l]));
export const P = {
  prompt: (id: string): Part => ({ id: `p:${id}`, text: PROMPTS[id] }),
  sound: (l: string): Part => ({ id: `l:${l}`, text: byId.get(l)!.say }),
  example: (l: string): Part => ({ id: `e:${l}`, text: example(byId.get(l)!) }),
  word: (w: string): Part => ({ id: `w:${w}`, text: lower(w) }),
};

/** Wszystko, co można nagrać, w kolejności ważności. */
export const SCRIPT: { title: string; note: string; items: { part: Part; label: string }[] }[] = [
  {
    title: 'Nazwy liter', note: 'Najważniejsze. Powiedz nazwę litery, na przykład „em”.',
    items: LETTERS.map((l) => ({ part: P.sound(l.id), label: `${l.id} (${example(l)})` })),
  },
  { title: 'Zwroty', note: '', items: Object.keys(PROMPTS).map((k) => ({ part: P.prompt(k), label: PROMPTS[k] })) },
  { title: 'Przykłady', note: 'Można pominąć: całe wyrazy wbudowany głos czyta dobrze.', items: LETTERS.map((l) => ({ part: P.example(l.id), label: example(l) })) },
  {
    title: 'Słowa do układania', note: 'Też można pominąć.',
    items: LESSONS.flatMap((l) => l.words).map((w) => ({ part: P.word(w.text), label: lower(w.text) })),
  },
];

/** Plik wbudowanego głosu w public/voice. Polskie litery zapisane kodem, bo nazwy muszą być w ASCII. */
export const voiceFile = (id: string) =>
  `${[...id].map((c) => (/[a-z0-9]/i.test(c) ? c : c === ':' ? '-' : `_${c.charCodeAt(0).toString(16)}`)).join('')}.mp3`;

/** Podbij po podmianie plików, żeby telefon nie odtwarzał starych z pamięci podręcznej. */
const VOICE = 4;

const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('slitherek-glos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

/**
 * Głos gry: nagrania rodzica, potem głos wbudowany w grę. Syntezator urządzenia jest tylko na wypadek,
 * gdyby plik się nie pobrał: w zainstalowanej grze na Androidzie potrafi milczeć albo nie podać listy głosów.
 */
export class Voice {
  muted = false;
  private clips = new Map<string, Blob>();
  /** Pobrane pliki wbudowanego głosu. */
  private built = new Map<string, ArrayBuffer>();
  private ready = new Map<string, { buf: AudioBuffer; from: number; dur: number }>();
  private db: IDBDatabase | null = null;
  private queued: Part[] | null = null;
  private busy = false;
  private turn = 0;
  private src: AudioBufferSourceNode | null = null;
  private speaker: SpeechSynthesisVoice | null = null;
  /** null: przeglądarka jeszcze nie podała listy głosów. */
  private hasPolish: boolean | null = null;

  constructor(private sound: Sound) {
    const find = () => {
      const all = speechSynthesis.getVoices();
      if (!all.length) return;
      const pl = all.filter((v) => /^(pl|pol)\b/i.test(v.lang.replace('_', '-')));
      this.speaker = pl.find((v) => v.localService) ?? pl[0] ?? null;
      this.hasPolish = pl.length > 0;
    };
    if ('speechSynthesis' in window) {
      find();
      speechSynthesis.addEventListener?.('voiceschanged', find);
    } else this.hasPolish = false;
  }

  /** Pobiera wbudowany głos z góry, żeby polecenia nie czekały na sieć. */
  async fetchBuilt() {
    await Promise.all(SCRIPT.flatMap((g) => g.items).map(({ part }) => this.fetchOne(part.id).catch(() => {})));
  }
  private async fetchOne(id: string) {
    const old = this.built.get(id);
    if (old) return old;
    const r = await fetch(`./voice/${voiceFile(id)}?v=${VOICE}`);
    if (!r.ok) throw new Error(`głos ${id}: ${r.status}`);
    const b = await r.arrayBuffer();
    this.built.set(id, b);
    return b;
  }

  async load() {
    try {
      this.db = await open();
      const s = this.db.transaction('clips').objectStore('clips');
      const get = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => {
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
      const [keys, vals] = await Promise.all([get(s.getAllKeys()), get(s.getAll())]);
      keys.forEach((k, i) => this.clips.set(String(k), vals[i] as Blob));
    } catch {
      /* tryb prywatny: zostaje syntezator */
    }
  }

  has(id: string) {
    return this.clips.has(id);
  }
  get speaking() {
    return this.busy;
  }
  get recorded() {
    return this.clips.size;
  }
  /** Czy dziecko usłyszy tę literę; jeśli nie, literę trzeba pokazać. */
  audible(l: string) {
    return !this.muted && (this.has(P.sound(l).id) || this.built.has(P.sound(l).id) || this.hasPolish === true);
  }

  /** Zapisuje nagranie; false, gdy telefon nie pozwolił na zapis. */
  save(id: string, blob: Blob | null): Promise<boolean> {
    this.ready.delete(id);
    return new Promise((ok) => {
      if (!this.db) return ok(false);
      const t = this.db.transaction('clips', 'readwrite');
      const s = t.objectStore('clips');
      if (blob) s.put(blob, id);
      else s.delete(id);
      t.oncomplete = () => {
        if (blob) this.clips.set(id, blob);
        else this.clips.delete(id);
        ok(true);
      };
      t.onerror = t.onabort = () => ok(false);
    });
  }

  stop() {
    this.turn++;
    this.busy = false;
    this.queued = null;
    this.src?.stop();
    this.src = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  /** `after`: poczekaj na koniec bieżącej wypowiedzi. Czeka tylko najnowsza. */
  say(parts: Part[], after = false) {
    if (this.muted) return;
    if (after && this.busy) {
      this.queued = parts;
      return;
    }
    this.stop();
    void this.run(parts, this.turn);
  }

  private async run(parts: Part[], turn: number) {
    this.busy = true;
    for (const p of parts) {
      if (turn !== this.turn) return;
      await this.play(p.id, turn).catch(() => this.speak(p.text, turn));
    }
    if (turn !== this.turn) return;
    this.busy = false;
    const q = this.queued;
    this.queued = null;
    if (q) void this.run(q, turn);
  }

  private speak(text: string, turn: number) {
    return new Promise<void>((ok) => {
      // Nieznana lista głosów to nie to samo co brak polskiego: wtedy też próbujemy.
      if (this.hasPolish === false || turn !== this.turn) return ok();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pl-PL';
      if (this.speaker) u.voice = this.speaker;
      u.rate = 0.85;
      u.pitch = 1.1;
      // Chrome potrafi nie zgłosić końca wypowiedzi.
      const t = setTimeout(ok, 1500 + text.length * 130);
      u.onend = u.onerror = () => {
        clearTimeout(t);
        ok();
      };
      speechSynthesis.speak(u);
    });
  }

  private async source(id: string) {
    const mine = this.clips.get(id);
    // Dekodowanie zabiera bufor, stąd kopia.
    return mine ? mine.arrayBuffer() : (await this.fetchOne(id)).slice(0);
  }

  private async play(id: string, turn: number) {
    const ctx = this.sound.unlock();
    let c = this.ready.get(id);
    if (!c) {
      const buf = await ctx.decodeAudioData(await this.source(id));
      c = { buf, ...trim(buf) };
      this.ready.set(id, c);
    }
    if (turn !== this.turn) return;
    const { buf, from, dur } = c;
    await new Promise<void>((ok) => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.connect(ctx.destination);
      const t = setTimeout(ok, dur * 1000 + 500);
      s.onended = () => {
        clearTimeout(t);
        ok();
      };
      s.start(0, from, dur);
      this.src = s;
    });
  }
}

/** Pomija ciszę na początku i końcu nagrania. */
function trim(buf: AudioBuffer) {
  const d = buf.getChannelData(0);
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  const min = Math.max(0.01, peak * 0.08);
  let a = 0;
  let b = d.length - 1;
  while (a < b && Math.abs(d[a]) < min) a++;
  while (b > a && Math.abs(d[b]) < min) b--;
  const pad = 0.06 * buf.sampleRate;
  a = Math.max(0, a - pad);
  b = Math.min(d.length, b + pad * 2);
  return a >= b ? { from: 0, dur: buf.duration } : { from: a / buf.sampleRate, dur: (b - a) / buf.sampleRate };
}

/** Jedno nagranie z mikrofonu. */
export class Recorder {
  private rec: MediaRecorder | null = null;
  private starting = false;
  get active() {
    return this.starting || this.rec !== null;
  }

  /** Zwraca nagranie po wywołaniu stop(); odrzuca, gdy nie ma zgody na mikrofon. */
  async start(onStart: () => void): Promise<Blob> {
    this.starting = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } finally {
      this.starting = false;
    }
    const rec = (this.rec = new MediaRecorder(stream));
    const data: Blob[] = [];
    rec.ondataavailable = (e) => data.push(e.data);
    const limit = setTimeout(() => this.stop(), 6000);
    return new Promise((ok) => {
      rec.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach((t) => t.stop());
        this.rec = null;
        ok(new Blob(data, { type: rec.mimeType }));
      };
      rec.start();
      onStart();
    });
  }
  stop() {
    if (this.rec?.state === 'recording') this.rec.stop();
  }
}
