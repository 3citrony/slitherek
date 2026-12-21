/** Tak daleko od krawędzi ekranu zatrzymuje się podstawa joysticka (w pikselach). */
const EDGE = 90;
/** Przesuwa podstawę, ale nie bliżej krawędzi niż EDGE; jeśli gracz zaczął bliżej, zostaje tam, gdzie była. */
const follow = (from: number, by: number, size: number) =>
  Math.max(Math.min(from, EDGE), Math.min(Math.max(from, size - EDGE), from + by));

/** Joystick pod palcem, kursor myszy albo klawiatura. Ostatnio użyte urządzenie wygrywa. */
export class Input {
  angle: number | null = null;
  private keys = new Set<string>();
  private touchId: number | null = null;
  private ox = 0;
  private oy = 0;
  private stick: HTMLElement;
  private knob: HTMLElement;

  constructor(surface: HTMLElement, stick: HTMLElement) {
    this.stick = stick;
    this.knob = stick.firstElementChild as HTMLElement;

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return this.mouse(e);
      if (this.touchId !== null) return;
      this.touchId = e.pointerId;
      this.ox = e.clientX;
      this.oy = e.clientY;
      this.place(0, 0);
      this.stick.hidden = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') return this.mouse(e);
      if (e.pointerId !== this.touchId) return;
      let dx = e.clientX - this.ox;
      let dy = e.clientY - this.oy;
      const d = Math.hypot(dx, dy);
      if (d > 8) this.angle = Math.atan2(dy, dx);
      const max = 46;
      if (d > max) {
        // Podstawa idzie za palcem, żeby łatwo zawrócić, ale nie ciągnie go na skraj ekranu,
        // gdzie Android ma swoje gesty.
        const k = (d - max) / d;
        this.ox = follow(this.ox, dx * k, window.innerWidth);
        this.oy = follow(this.oy, dy * k, window.innerHeight);
        dx -= dx * k;
        dy -= dy * k;
      }
      this.place(dx, dy);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.touchId) return;
      this.release();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      this.fromKeys();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.fromKeys();
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  release() {
    this.touchId = null;
    this.stick.hidden = true;
  }

  private mouse(e: PointerEvent) {
    if (this.keys.size) return;
    const dx = e.clientX - window.innerWidth / 2;
    const dy = e.clientY - window.innerHeight / 2;
    if (Math.hypot(dx, dy) > 12) this.angle = Math.atan2(dy, dx);
  }

  private place(dx: number, dy: number) {
    this.stick.style.transform = `translate(${this.ox}px, ${this.oy}px)`;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private fromKeys() {
    const on = (...c: string[]) => Number(c.some((k) => this.keys.has(k)));
    const dx = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    const dy = on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp');
    if (dx || dy) this.angle = Math.atan2(dy, dx);
  }
}
