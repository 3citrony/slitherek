/** Dźwięki syntezowane w przeglądarce, bez plików. */
export class Sound {
  muted = false;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private lastEat = 0;
  private combo = 0;

  /** Przeglądarki pozwalają włączyć dźwięk dopiero po geście użytkownika. */
  unlock(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.35;
      this.out.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, to: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, vol: number) {
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(f).connect(g).connect(this.out);
    s.start();
  }

  eat(big: boolean) {
    const now = performance.now();
    if (now - this.lastEat < 45) return;
    // Szybkie zjadanie podnosi ton.
    this.combo = now - this.lastEat < 450 ? Math.min(this.combo + 1, 14) : 0;
    this.lastEat = now;
    const f = (big ? 300 : 460) * Math.pow(2, this.combo / 12);
    this.tone(f, f * 1.5, 0.09, big ? 'triangle' : 'sine', 0.16);
  }
  kill() {
    this.noise(0.18, 900, 0.7);
    [392, 523, 659].forEach((f, i) => this.tone(f, f * 1.02, 0.16, 'triangle', 0.3, i * 0.06));
  }
  cut() {
    this.noise(0.12, 1600, 0.5);
    this.tone(260, 120, 0.12, 'square', 0.1);
  }
  hurt() {
    this.tone(300, 90, 0.25, 'sawtooth', 0.2);
  }
  pickup() {
    [523, 784, 1047].forEach((f, i) => this.tone(f, f, 0.12, 'sine', 0.25, i * 0.05));
  }
  block() {
    this.tone(1200, 500, 0.3, 'triangle', 0.35);
  }
  ice() {
    this.noise(0.4, 3800, 0.4);
    this.tone(1500, 400, 0.4, 'sine', 0.2);
  }
  fire() {
    this.noise(0.22, 420, 0.8);
  }
  /** Miękkie odbicie od złej litery: bez kary w brzmieniu. */
  boing() {
    this.tone(240, 360, 0.16, 'sine', 0.25);
  }
  tick() {
    this.tone(880, 880, 0.06, 'square', 0.09);
  }
  click() {
    this.tone(600, 800, 0.06, 'sine', 0.2);
  }
  dead() {
    [440, 349, 262, 175].forEach((f, i) => this.tone(f, f * 0.94, 0.26, 'triangle', 0.32, i * 0.13));
  }
  boss() {
    this.tone(70, 45, 1.3, 'sawtooth', 0.5);
    this.tone(105, 60, 1.3, 'square', 0.18);
  }
  bossHit() {
    this.noise(0.3, 250, 1);
    this.tone(180, 60, 0.35, 'sawtooth', 0.35);
  }
  win() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.3, 'triangle', 0.3, i * 0.11));
  }
}
